import { createMockTavern } from './mock-tavern.js';

function withTimeout(ms = 4000) {
  return AbortSignal.timeout(ms);
}

function mapProfileApiToSource(api) {
  const normalized = String(api || '').toLowerCase();
  const mapping = {
    openai: 'openai',
    custom: 'custom',
    google: 'makersuite',
    makersuite: 'makersuite',
    claude: 'claude',
    anthropic: 'claude',
    xai: 'xai',
    mistral: 'mistralai',
    mistralai: 'mistralai',
    cohere: 'cohere',
    deepseek: 'deepseek',
    groq: 'groq',
    moonshot: 'moonshot',
    zai: 'zai',
    siliconflow: 'siliconflow',
  };
  return mapping[normalized] || 'openai';
}

function compactMessage(content) {
  return String(content || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function looksChinese(text) {
  const normalized = compactMessage(text);
  const chineseChars = normalized.match(/[\u4e00-\u9fff]/g) || [];
  return chineseChars.length >= 12 || chineseChars.length >= normalized.length * 0.18;
}

function isUsableNarration(text) {
  const normalized = compactMessage(text);
  if (!looksChinese(normalized)) return false;
  if (normalized.length < 24) return false;
  return true;
}

function normalizeCharacters(data) {
  const rawList = Array.isArray(data) ? data : Object.values(data || {});
  return rawList
    .map((item) => ({
      name: item.name || item.ch_name || item.avatar || item.avatar_url || '',
      avatar: item.avatar || item.avatar_url || item.filename || '',
      description: compactMessage(item.description || ''),
      world: item.data?.extensions?.world || item.world || '',
    }))
    .filter((item) => item.name || item.avatar)
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
}

function normalizeWorlds(data) {
  const rawList =
    data?.world_names ||
    data?.worldNames ||
    data?.names ||
    data?.files ||
    (Array.isArray(data) ? data : []);
  return rawList
    .map((item) => ({
      name: typeof item === 'string' ? item : item.name || item.fileName || '',
    }))
    .filter((item) => item.name)
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
}

function normalizePresets(settingsEnvelope, settings) {
  const openAiNames =
    settingsEnvelope?.openai_setting_names ||
    settings?.openai_setting_names ||
    settings?.oai_settings?.preset_names ||
    [];
  return openAiNames
    .map((name) => ({
      name,
      api: 'openai',
      label: `OpenAI / ${name}`,
    }))
    .filter((item) => item.name);
}

function normalizeWorldEntries(data) {
  const rawEntries =
    data?.entries ||
    data?.world_info?.entries ||
    data?.worldInfo?.entries ||
    data?.content?.entries ||
    data;
  const list = Array.isArray(rawEntries) ? rawEntries : Object.values(rawEntries || {});
  return list
    .filter((entry) => entry && !entry.disable && !entry.disabled && !entry.constant_disabled)
    .map((entry) => ({
      comment: entry.comment || entry.name || '',
      keys: Array.isArray(entry.key) ? entry.key : Array.isArray(entry.keys) ? entry.keys : [],
      content: compactMessage(entry.content || ''),
    }))
    .filter((entry) => entry.content)
    .slice(0, 8);
}

function extractWorldName(settings) {
  const value = settings?.world_info_settings?.world_info || settings?.world_info || '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.find((item) => typeof item === 'string' && item) || '';
  if (value && typeof value === 'object') {
    const candidates = [
      value.selectedWorld,
      value.worldName,
      value.primary,
      ...(Array.isArray(value.globalSelect) ? value.globalSelect : []),
      ...(Array.isArray(value.characterSelect) ? value.characterSelect : []),
    ];
    return candidates.find((item) => typeof item === 'string' && item) || '';
  }
  return '';
}

export class TavernClient {
  constructor(config, { runtimeConfig, modelClient } = {}) {
    this.config = config;
    this.runtimeConfig = runtimeConfig;
    this.modelClient = modelClient;
    this.mock = createMockTavern();
    this.cookieHeader = '';
    this.csrfToken = '';
    this.authenticated = false;
    this.contextCache = null;
    this.contextCacheAt = 0;
  }

  get mode() {
    return this.config.mode || 'auto';
  }

  updateConfig(config) {
    this.config = config;
    this.cookieHeader = '';
    this.csrfToken = '';
    this.authenticated = false;
    this.contextCache = null;
    this.contextCacheAt = 0;
  }

  updateCookies(response) {
    const getSetCookie = response.headers.getSetCookie?.bind(response.headers);
    const cookieLines = getSetCookie ? getSetCookie() : [];
    if (!cookieLines.length) return;

    const jar = new Map(
      this.cookieHeader
        .split(/;\s*/)
        .filter(Boolean)
        .map((item) => {
          const [key, ...rest] = item.split('=');
          return [key, rest.join('=')];
        })
    );

    for (const line of cookieLines) {
      const [cookiePair] = line.split(';');
      const [key, ...rest] = cookiePair.split('=');
      jar.set(key, rest.join('='));
    }

    this.cookieHeader = Array.from(jar.entries())
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
  }

  async rawFetch(url, init = {}) {
    const headers = {
      ...this.config.headers,
      ...(init.headers || {}),
    };
    if (this.cookieHeader) {
      headers.Cookie = this.cookieHeader;
    }

    const response = await fetch(url, {
      ...init,
      headers,
    });
    this.updateCookies(response);
    return response;
  }

  async getCsrfToken() {
    const response = await this.rawFetch(`${this.config.baseUrl}/csrf-token`, {
      method: 'GET',
      signal: withTimeout(),
    });

    if (!response.ok) {
      throw new Error(`csrf-token failed: ${response.status}`);
    }

    const data = await response.json();
    this.csrfToken = data.token;
    return this.csrfToken;
  }

  async login() {
    if (!this.config.handle || !this.config.password) {
      throw new Error('AI_TAVERN_HANDLE or AI_TAVERN_PASSWORD is missing');
    }

    if (!this.csrfToken) {
      await this.getCsrfToken();
    }

    const response = await this.rawFetch(`${this.config.baseUrl}/api/users/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': this.csrfToken,
      },
      body: JSON.stringify({
        handle: this.config.handle,
        password: this.config.password,
      }),
      signal: withTimeout(),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`login failed: ${response.status} ${error}`);
    }

    this.authenticated = true;
    await this.getCsrfToken();
  }

  async requestJson(path, body = {}, { auth = true } = {}) {
    if (auth && !this.authenticated) {
      await this.login();
    }

    if (auth && !this.csrfToken) {
      await this.getCsrfToken();
    }

    const response = await this.rawFetch(`${this.config.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { 'X-CSRF-Token': this.csrfToken } : {}),
      },
      body: JSON.stringify(body),
      signal: withTimeout(15000),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`${path} failed: ${response.status} ${text}`);
    }

    return response.json();
  }

  async fetchSettingsEnvelope() {
    const data = await this.requestJson('/api/settings/get', {});
    return data;
  }

  async fetchSettings() {
    const data = await this.fetchSettingsEnvelope();
    return JSON.parse(data.settings);
  }

  async listAssets() {
    if (this.mode === 'mock') {
      return {
        characters: [],
        worlds: [],
        presets: [],
        active: {},
      };
    }

    const settingsEnvelope = await this.fetchSettingsEnvelope();
    const settings = JSON.parse(settingsEnvelope.settings);
    const [charactersData, worldsData] = await Promise.all([
      this.requestJson('/api/characters/all', {}),
      this.requestJson('/api/worldinfo/list', {}).catch(() => []),
    ]);

    return {
      characters: normalizeCharacters(charactersData),
      worlds: normalizeWorlds(worldsData),
      presets: normalizePresets(settingsEnvelope, settings),
      active: {
        characterAvatar: settings.active_character || '',
        worldName: extractWorldName(settings),
        presetName: settings.oai_settings?.preset_settings_openai || '',
        presetApi: 'openai',
      },
    };
  }

  async fetchWorldContext(worldName) {
    if (!worldName) {
      return {
        name: '',
        entries: [],
        summary: '',
      };
    }

    try {
      const data = await this.requestJson('/api/worldinfo/get', { name: worldName });
      const entries = normalizeWorldEntries(data);
      return {
        name: worldName,
        entries,
        summary: entries
          .map((entry) => {
            const keyText = entry.keys.length ? `关键词 ${entry.keys.join('、')}：` : '';
            return `${entry.comment ? `${entry.comment}：` : ''}${keyText}${entry.content}`;
          })
          .join('\n')
          .slice(0, 1800),
      };
    } catch {
      return {
        name: worldName,
        entries: [],
        summary: '',
      };
    }
  }

  async fetchLatestChatContext(activeCharacter) {
    const chats = await this.requestJson('/api/characters/chats', {
      avatar_url: activeCharacter,
    });

    if (!Array.isArray(chats) || !chats.length) {
      return {
        latestChatName: '',
        recentMessages: [],
      };
    }

    const latest = [...chats].sort((left, right) => {
      const leftTs = new Date(left.last_mes || 0).getTime();
      const rightTs = new Date(right.last_mes || 0).getTime();
      return rightTs - leftTs;
    })[0];

    const chatData = await this.requestJson('/api/chats/get', {
      avatar_url: activeCharacter,
      file_name: latest.file_id,
    });

    const recentMessages = Array.isArray(chatData)
      ? chatData
          .slice(1)
          .slice(-6)
          .map((message) => ({
            role: message.is_user ? 'user' : 'assistant',
            name: message.name,
            content: compactMessage(message.mes),
          }))
          .filter((message) => message.content)
      : [];

    return {
      latestChatName: latest.file_name || latest.file_id || '',
      recentMessages,
    };
  }

  async fetchCharacterContext() {
    const now = Date.now();
    if (this.contextCache && now - this.contextCacheAt < 15000) {
      return this.contextCache;
    }

    const settings = await this.fetchSettings();
    const preset = this.runtimeConfig?.getActiveRpgPreset?.();
    const selectedAssets = preset?.tavernAssets || {};
    const activeCharacter = selectedAssets.characterAvatar || settings.active_character;
    const selectedWorldName = selectedAssets.worldName || extractWorldName(settings);
    const selectedTavernPresetName =
      selectedAssets.presetName || settings.oai_settings?.preset_settings_openai || '';
    const character = activeCharacter
      ? await this.requestJson('/api/characters/get', { avatar_url: activeCharacter })
      : null;
    const chatContext = activeCharacter
      ? await this.fetchLatestChatContext(activeCharacter)
      : { latestChatName: '', recentMessages: [] };

    const selectedProfileId = settings.extension_settings?.connectionManager?.selectedProfile;
    const selectedProfile =
      settings.extension_settings?.connectionManager?.profiles?.find(
        (profile) => profile.id === selectedProfileId
      ) || null;

    const worldContext = await this.fetchWorldContext(selectedWorldName);

    this.contextCache = {
      settings,
      activeCharacter,
      character,
      selectedWorldName,
      selectedTavernPresetName,
      worldContext,
      latestChatName: chatContext.latestChatName,
      recentMessages: chatContext.recentMessages,
      runtimeProfile: selectedProfile,
      runtimeApiUrl:
        selectedProfile?.['api-url'] ||
        settings.extension_settings?.apiUrl ||
        settings.oai_settings?.custom_url ||
        settings.custom_url ||
        '',
      runtimeSource: selectedProfile
        ? mapProfileApiToSource(selectedProfile.api)
        : mapProfileApiToSource(settings.main_api),
      runtimeModel: selectedProfile?.model || this.config.model || '',
    };
    this.contextCacheAt = now;
    return this.contextCache;
  }

  async probe() {
    if (this.mode === 'mock') {
      return this.mock.probe();
    }

    try {
      const root = await this.rawFetch(this.config.baseUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: withTimeout(),
      });
      const reachable = [200, 302].includes(root.status);
      if (!reachable) {
        throw new Error(`root status ${root.status}`);
      }

      if (this.config.handle && this.config.password) {
        await this.login();
        const context = await this.fetchCharacterContext();
        return {
          reachable: true,
          provider: 'sillytavern',
          reason: `authenticated as ${this.config.handle}`,
          character: context.character?.name || context.activeCharacter || '',
          model: context.runtimeModel || '',
        };
      }

      return {
        reachable: true,
        provider: 'sillytavern',
        reason: 'root reachable, unauthenticated',
      };
    } catch (error) {
      this.authenticated = false;
      return {
        reachable: false,
        provider: 'sillytavern',
        reason: error.message,
      };
    }
  }

  parseNarration(text, fallbackOptions = []) {
    const cleaned = compactMessage(text);
    const optionsMatch = cleaned.match(/(?:选项|可选行动|行动选项)[:：]\s*(.+)$/u);
    if (!optionsMatch) {
      return {
        scene: cleaned,
        summary: cleaned.slice(0, 80),
        options: fallbackOptions,
      };
    }

    const scene = cleaned.slice(0, optionsMatch.index).trim();
    const options = optionsMatch[1]
      .split(/\s*\d+\.\s*/u)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 4);

    return {
      scene: scene || cleaned,
      summary: (scene || cleaned).slice(0, 80),
      options: options.length ? options : fallbackOptions,
    };
  }

  characterAwareMockStart(context, state) {
    return this.mock.startSession(state).then((result) => ({
      ...result,
      title: `${context?.character?.name || '酒馆'}的冒险`,
      summary:
        context?.character?.name === '王舞'
          ? '王舞晃着空酒葫芦坐在吧台前，笑眯眯地等你先开口。'
          : result.summary,
      scene:
        context?.character?.name === '王舞'
          ? '酒馆门板被夜风撞得吱呀作响，王舞半倚在吧台边，指尖敲着木桌，像是早就把这场相遇当成了一笔待收的生意。'
          : result.scene,
    }));
  }

  buildMessages(context, state, userPrompt, intent) {
    const character = context.character;
    const preset = this.runtimeConfig?.getActiveRpgPreset?.();
    const personaBlock = character
      ? [
          `当前角色：${character.name || ''}`,
          `角色简介：${compactMessage(character.description || '') || '无'}`,
          `角色首条设定：${compactMessage(character.first_mes || '') || '无'}`,
        ].join('\n')
      : '当前无角色卡上下文。';

    const recentLines = context.recentMessages.length
      ? context.recentMessages
          .map((item) => `${item.name || item.role}: ${item.content}`)
          .join('\n')
      : '当前无最近聊天记录。';

    const optionText = state.session.options.length
      ? state.session.options.map((item, index) => `${index + 1}. ${item}`).join('；')
      : '无';

    const assetBlock = [
      `绑定酒馆预设：${context.selectedTavernPresetName || '未指定'}`,
      `绑定世界书：${context.selectedWorldName || '未指定'}`,
      `世界书摘要：${context.worldContext?.summary || '无'}`,
    ].join('\n');

    const system = [
      preset?.systemPrompt ||
        '你是一个跑团主持人，但必须保持当前 AI 酒馆角色的人设风格与措辞习惯。输出必须使用简体中文，回复要适合语音播报和大屏显示，不要写说明性废话。除非是结束或状态汇报，否则都要给出 2 到 4 个简短选项。选项格式必须是：选项：1. ... 2. ... 3. ...',
      personaBlock,
      assetBlock,
    ].join('\n');

    const user = [
      `意图：${intent}`,
      `当前章节：${state.session.chapter}`,
      `当前场景：${state.session.scene}`,
      `当前摘要：${state.session.summary}`,
      `当前可选项：${optionText}`,
      `最近聊天记录：\n${recentLines}`,
      `用户输入：${userPrompt}`,
    ].join('\n');

    return [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
  }

  async requestChatCompletion(messages, options = {}) {
    const context = await this.fetchCharacterContext();
    const directModelProfile = this.runtimeConfig?.getActiveModelProfile?.();
    const streamCallbacks = options.streamCallbacks || {};
    const shouldStream = options.stream !== false && typeof streamCallbacks.onToken === 'function';

    if (directModelProfile?.provider === 'openai-compatible' && this.modelClient) {
      const requestDirect = async (nextMessages) => {
        if (!shouldStream) {
          return this.modelClient.chat(directModelProfile, nextMessages);
        }

        try {
          return await this.modelClient.chatStream(directModelProfile, nextMessages, streamCallbacks);
        } catch (error) {
          streamCallbacks.onReset?.();
          const text = await this.modelClient.chat(directModelProfile, nextMessages);
          streamCallbacks.onToken?.(text, text);
          streamCallbacks.onDone?.(text);
          return text;
        }
      };

      let text = await requestDirect(messages);
      if (!looksChinese(text)) {
        streamCallbacks.onReset?.();
        const retryMessages = [
          ...messages,
          {
            role: 'user',
            content:
              '上一条回答不符合要求。现在只允许输出简体中文，不得出现英文，不得解释规则，请重新回答，并附“选项：1. ... 2. ... 3. ...”格式。',
          },
        ];
        text = await requestDirect(retryMessages);
      }
      if (!looksChinese(text) || compactMessage(text).length < 12) {
        throw new Error(`模型返回不可用叙事：${text}`);
      }
      return text;
    }

    const model = this.config.model || context.runtimeModel;
    const source = this.config.chatSource !== 'openai' ? this.config.chatSource : context.runtimeSource;

    if (!model) {
      throw new Error('No runtime model available from AI Tavern');
    }

    const requestBody = {
      chat_completion_source: source,
      model,
      stream: false,
      temperature: 0.9,
      max_tokens: 400,
      messages,
    };

    if (source === 'custom' && context.runtimeApiUrl) {
      requestBody.custom_url = context.runtimeApiUrl;
    }

    const data = await this.requestJson('/api/backends/chat-completions/generate', requestBody);

    let text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('AI Tavern returned empty content');
    }

    if (!looksChinese(text)) {
      const retryMessages = [
        ...messages,
        {
          role: 'user',
          content:
            '上一条回答不符合要求。现在只允许输出简体中文，不得出现英文，不得解释规则，请重新回答，并附“选项：1. ... 2. ... 3. ...”格式。',
        },
      ];
      const retryData = await this.requestJson('/api/backends/chat-completions/generate', {
        ...requestBody,
        messages: retryMessages,
      });
      text = retryData?.choices?.[0]?.message?.content?.trim() || text;
    }

    if (!looksChinese(text) || compactMessage(text).length < 12) {
      throw new Error(`AI Tavern returned unusable narration: ${text}`);
    }

    return text;
  }

  async startSession(state, options = {}) {
    const probe = await this.probe();
    if (!probe.reachable || !this.authenticated) {
      return this.mock.startSession(state);
    }

    const context = await this.fetchCharacterContext();
    const preset = this.runtimeConfig?.getActiveRpgPreset?.();
    try {
      const content = await this.requestChatCompletion([
        {
          role: 'system',
          content: [
            `你当前扮演的角色是：${context.character?.name || '酒馆角色'}`,
            `角色简介：${compactMessage(context.character?.description || '') || '无'}`,
            `绑定酒馆预设：${context.selectedTavernPresetName || '未指定'}`,
            `绑定世界书：${context.selectedWorldName || '未指定'}`,
            `世界书摘要：${context.worldContext?.summary || '无'}`,
            preset?.openingPrompt ||
              '现在你要用简体中文，为跑团生成一个酒馆开场。禁止英文，禁止解释，禁止输出设定分析。先给 60 到 100 字的开场白，再给 3 个简短选项。选项格式固定为：选项：1. ... 2. ... 3. ...',
          ].join('\n'),
        },
        {
          role: 'user',
          content: '开始跑团。',
        },
      ], options);

      const parsed = {
        title: `${context.character?.name || '酒馆'}的冒险`,
        ...this.parseNarration(content, ['调查酒馆大厅', '与老板交谈', '观察可疑旅人']),
      };
      const hasExplicitOptions = /选项[:：]/u.test(content);
      if (!hasExplicitOptions || !isUsableNarration(parsed.scene)) {
        return this.characterAwareMockStart(context, state);
      }
      return parsed;
    } catch {
      return this.characterAwareMockStart(context, state);
    }
  }

  async advance(state, prompt, options = {}) {
    const probe = await this.probe();
    if (!probe.reachable || !this.authenticated) {
      return this.mock.advance(state, prompt);
    }

    try {
      const context = await this.fetchCharacterContext();
      const content = await this.requestChatCompletion(
        this.buildMessages(context, state, prompt || '推进剧情', 'advance'),
        options
      );
      const parsed = this.parseNarration(content, ['继续推进', '观察', '发问']);
      if (!isUsableNarration(parsed.scene)) {
        return this.mock.advance(state, prompt);
      }
      return parsed;
    } catch {
      return this.mock.advance(state, prompt);
    }
  }

  async resolveSelection(state, index, label, options = {}) {
    const probe = await this.probe();
    if (!probe.reachable || !this.authenticated) {
      return this.mock.resolveSelection(index, label);
    }

    try {
      const context = await this.fetchCharacterContext();
      const content = await this.requestChatCompletion(
        this.buildMessages(context, state, `玩家选择第 ${index} 项：${label}`, 'select'),
        options
      );
      const parsed = this.parseNarration(content, ['继续推进', '再次选择', '扔骰子']);
      if (!isUsableNarration(parsed.scene)) {
        return this.mock.resolveSelection(index, label);
      }
      return parsed;
    } catch {
      return this.mock.resolveSelection(index, label);
    }
  }

  async resolveFreeform(state, text, options = {}) {
    const probe = await this.probe();
    if (!probe.reachable || !this.authenticated) {
      return this.mock.resolveFreeform(text);
    }

    try {
      const context = await this.fetchCharacterContext();
      const content = await this.requestChatCompletion(
        this.buildMessages(context, state, text, 'freeform'),
        options
      );
      const parsed = this.parseNarration(content, ['继续推进', '追问', '扔骰子']);
      if (!isUsableNarration(parsed.scene)) {
        return this.mock.resolveFreeform(text);
      }
      return parsed;
    } catch {
      return this.mock.resolveFreeform(text);
    }
  }
}
