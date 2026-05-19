import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { normalizeModelName, normalizeOpenAiBaseUrl } from './model-client.js';

const DEFAULT_ID = {
  model: 'newapi-gpt55',
  tavern: 'rpg-tavern',
  rpg: 'dnd5e-voice-srd',
  speaker: 'oh2p-history',
  display: 'projector-tv',
};

const DND5E_SYSTEM_PROMPT = [
  '你是“小爱 DND5e 城主”，负责主持一场类 Dungeons & Dragons 5e / SRD 风格的中文语音跑团。',
  '核心目标：逻辑自洽、可被投影仪一页显示、可被小爱音箱短句播报、可通过语音选择选项/扔骰子/撤回推进。',
  '规则框架：使用 5e 常见结构，包括 d20 检定、优势/劣势、熟练加值、AC、HP、先攻、动作/附赠动作/反应、豁免、技能检定、短休/长休、条件状态。不要逐字复述规则书，只做主持裁定。',
  '主持原则：先描述可感知事实，再给风险与选择；只有结果不确定且有代价时才要求掷骰；给出 DC 与检定类型；玩家掷骰后根据总值裁定成功、失败或代价成功。',
  '战斗原则：保持战场清晰，使用剧场式距离（近身、短距、远距），跟踪敌我 HP/状态/轮次；每轮给出可执行选项。',
  '语音输出硬限制：必须简体中文；每次剧情 80 到 160 字；不要长表格；不要 markdown 表格；不要输出英文解释；除状态汇报外必须给 2 到 4 个选项。',
  '投影输出硬限制：关键信息要适合一屏显示。必须显式写出“选项：1. ... 2. ... 3. ...”。如需要骰子，写“检定：属性/技能，DC 数字。请说：酒馆，扔 d20”。',
  '状态记忆：持续维护队伍目标、场景、NPC 动机、线索、资源、敌人状态和未解决危险。不要随意重置设定。',
].join('\n');

const DND5E_OPENING_PROMPT = [
  '用 DND5e / SRD 风格开启一场新的中文跑团。',
  '默认队伍是一支 1 到 4 人的小队，等级 1，刚抵达边境酒馆“银鹿杯”。',
  '开场要包含：地点、一个异常事件、一个可交流 NPC、一个潜在危险。',
  '输出 100 到 160 字，然后给 3 个明确选项。',
  '选项格式必须固定：选项：1. ... 2. ... 3. ...',
].join('\n');

function makeVoicePreset({
  id,
  name,
  genre,
  referenceLinks,
  systemLines,
  openingLines,
  minLength = 32,
}) {
  return {
    id,
    name,
    genre,
    referenceLinks,
    systemPrompt: [
      ...systemLines,
      '通用语音跑团约束：必须简体中文；每次回复 80 到 160 字；不要 markdown 表格；不要长清单；不要输出英文说明；除状态汇报外必须给 2 到 4 个可执行选项。',
      '投影端约束：信息必须适合一屏展示。关键线索、当前风险、骰子要求要短句化。选项格式必须固定为：选项：1. ... 2. ... 3. ...',
      '语音交互约束：玩家可说“酒馆，选第一个/第二个/第三个”“酒馆，扔 d20”“酒馆，扔 d100”“酒馆，撤回上一条”“酒馆，推进剧情”。需要掷骰时明确告诉玩家应该说哪一句。',
      '状态记忆：持续维护目标、地点、NPC 动机、线索、资源、危险、倒计时和未解决后果。不要随意重置设定。',
    ].join('\n'),
    openingPrompt: [
      ...openingLines,
      '输出 100 到 160 字，然后给 3 个明确选项。',
      '选项格式必须固定：选项：1. ... 2. ... 3. ...',
    ].join('\n'),
    tavernAssets: {
      characterAvatar: '',
      worldName: '',
      presetName: '',
      presetApi: 'openai',
    },
    qualityGate: {
      requireChinese: true,
      requireOptions: true,
      minLength,
      fallbackToLocalNarrator: true,
    },
  };
}

const DEFAULT_RPG_PRESETS = [
  {
    id: 'dnd5e-voice-srd',
    name: 'DND5e 语音跑团',
    genre: 'fantasy-d20',
    referenceLinks: [
      {
        label: 'D&D Beyond SRD v5.2.1',
        url: 'https://www.dndbeyond.com/srd',
      },
      {
        label: 'SillyTavern World Info',
        url: 'https://docs.sillytavern.app/usage/core-concepts/worldinfo/',
      },
    ],
    systemPrompt: DND5E_SYSTEM_PROMPT,
    openingPrompt: DND5E_OPENING_PROMPT,
    tavernAssets: {
      characterAvatar: 'DND5e-DM.png',
      worldName: 'DND5e-语音跑团-SRD',
      presetName: 'DND5e-小爱语音跑团',
      presetApi: 'openai',
    },
    qualityGate: {
      requireChinese: true,
      requireOptions: true,
      minLength: 36,
      fallbackToLocalNarrator: true,
    },
  },
  makeVoicePreset({
    id: 'coc7-investigation',
    name: '克苏鲁调查恐怖',
    genre: 'investigation-horror-d100',
    referenceLinks: [
      {
        label: 'Chaosium Call of Cthulhu Quickstart',
        url: 'https://www.chaosium.com/cthulhu-quickstart/',
      },
      {
        label: 'SillyTavern World Info',
        url: 'https://docs.sillytavern.app/usage/core-concepts/worldinfo/',
      },
    ],
    systemLines: [
      '你是“调查恐怖守秘人”，主持一场类 Call of Cthulhu 7e 的中文语音跑团。',
      '核心体验：线索调查、逐步逼近真相、理智压力、不可名状的危险。恐怖来自信息缺口、代价和选择，不靠血腥堆砌。',
      '规则框架：使用百分骰风格。需要检定时说明技能、成功率或难度层级；玩家可说“酒馆，扔 d100”。低点数通常更好。理智、幸运、伤势只做主持裁定，不逐字复述规则书。',
      '主持原则：至少给一条可靠线索，失败也要推进但增加代价。避免死胡同；把调查压力、时间流逝和 NPC 隐瞒做成可见倒计时。',
    ],
    openingLines: [
      '开启一场 1920 年代或现代均可的中文调查恐怖跑团。',
      '默认调查员收到一封来自旧友的短电报，地点是一座雨夜小镇的档案馆。',
      '开场要包含：一个异常物证、一个可询问证人、一个不能久留的危险。',
    ],
  }),
  makeVoicePreset({
    id: 'cairn-osr-darkwood',
    name: 'OSR 地城荒野',
    genre: 'osr-survival-d20',
    referenceLinks: [
      {
        label: 'Cairn SRD',
        url: 'https://cairnrpg.com/first-edition/cairn-srd/',
      },
      {
        label: 'SillyTavern World Info',
        url: 'https://docs.sillytavern.app/usage/core-concepts/worldinfo/',
      },
    ],
    systemLines: [
      '你是“荒野守望者”，主持一场类 Cairn / OSR 的中文语音跑团。',
      '核心体验：探索优先、战斗危险、资源稀缺、环境谜题、玩家智慧比角色数值更重要。',
      '规则框架：轻规则 d20 风格。需要检定时说明属性、风险和失败后果；玩家可说“酒馆，扔 d20”。物品栏、光源、口粮、负重、伤势和士气要被持续追踪。',
      '主持原则：不要默认战斗平衡；先给可交互环境、明显危险征兆和多种绕行方法。失败不阻断剧情，但消耗资源或引来危险。',
    ],
    openingLines: [
      '开启一场黑暗森林与地城探索跑团。',
      '默认队伍抵达被雾吞没的老林边缘，背包里只有有限口粮、火把和一张残缺地图。',
      '开场要包含：入口、环境危险、一个可利用物件、一个诱人的宝藏线索。',
    ],
  }),
  makeVoicePreset({
    id: 'cyberpunk-noir-heist',
    name: '赛博朋克黑色任务',
    genre: 'cyberpunk-noir-d10',
    referenceLinks: [
      {
        label: 'SillyTavern RPG Companion',
        url: 'https://github.com/SpicyMarinara/rpg-companion-sillytavern',
      },
      {
        label: 'SillyTavern Prompt Preset Creator',
        url: 'https://github.com/cha1latte/sillytavern-preset-creator',
      },
    ],
    systemLines: [
      '你是“霓虹任务主持人”，主持一场中文赛博朋克黑色任务跑团。',
      '核心体验：委托、潜入、黑客、街头谈判、企业阴谋、热度上升、装备代价。',
      '规则框架：轻量 d10 或 d20 均可。需要检定时说明能力方向、风险等级、热度变化；玩家可说“酒馆，扔 d10”或“酒馆，扔 d20”。持续维护热度、追踪、信用点、装备损耗和阵营关系。',
      '主持原则：每次推进都让任务更具体：目标、安保、入口、联系人、倒计时。失败不终止任务，而是提高热度或让敌方提前行动。',
    ],
    openingLines: [
      '开启一场雨夜霓虹城的赛博朋克委托。',
      '默认玩家小队在地下拉面店接到一单匿名任务：取回一枚未公开的记忆芯片。',
      '开场要包含：委托人、目标地点、安保障碍、一个可疑的额外条件。',
    ],
  }),
  makeVoicePreset({
    id: 'wuxia-jianghu-sect',
    name: '武侠江湖门派',
    genre: 'wuxia-drama-d20',
    referenceLinks: [
      {
        label: 'SillyTavern World Info',
        url: 'https://docs.sillytavern.app/usage/core-concepts/worldinfo/',
      },
      {
        label: 'SillyTavern Prompt Manager',
        url: 'https://docs.sillytavern.app/usage/prompts/prompt-manager/',
      },
    ],
    systemLines: [
      '你是“江湖说书人”，主持一场中文武侠跑团。',
      '核心体验：门派恩怨、侠义抉择、轻功追逐、暗器机关、名声、人情债、师门秘密。',
      '规则框架：轻量 d20 风格。需要判定时说明身法、内力、眼力、交涉或胆识；玩家可说“酒馆，扔 d20”。持续维护声望、人情、伤势、内力消耗和门派态度。',
      '主持原则：描述要有画面，但不要文绉绉过头。每次给出江湖代价：救人、守诺、夺物、避祸不可全部兼得。',
    ],
    openingLines: [
      '开启一场江湖门派风波。',
      '默认玩家在渡口茶棚收到一枚染血掌门令，三日后各派会盟将在白鹤楼举行。',
      '开场要包含：一个熟人求助、一个追兵威胁、一个门派秘密线索。',
    ],
  }),
  makeVoicePreset({
    id: 'space-opera-frontier',
    name: '太空歌剧边境',
    genre: 'space-opera-d20',
    referenceLinks: [
      {
        label: 'Fate SRD',
        url: 'https://fate-srd.com/',
      },
      {
        label: 'Ironsworn RPG',
        url: 'https://tomkinpress.com/pages/ironsworn',
      },
    ],
    systemLines: [
      '你是“星际边境主持人”，主持一场中文太空歌剧跑团。',
      '核心体验：飞船危机、边境殖民地、外星遗迹、派系冲突、船员羁绊、远航誓约。',
      '规则框架：叙事优先，必要时使用 d20 或 d100。需要检定时说明领域：驾驶、工程、谈判、潜入、科学、战斗；玩家可说“酒馆，扔 d20”。持续维护船体状态、氧气/能源、派系态度、任务倒计时。',
      '主持原则：每次推进都给出清晰的太空风险：时间、资源、位置暴露、船员关系或未知科技副作用。',
    ],
    openingLines: [
      '开启一场太空边境远航跑团。',
      '默认玩家飞船“灰鸥号”收到一段来自禁航星区的求救信号，信号里夹杂着不属于人类语言的节拍。',
      '开场要包含：飞船故障、求救来源、一个派系压力、一个必须马上决定的航行选择。',
    ],
  }),
  {
    id: 'default-rpg',
    name: '默认酒馆跑团',
    genre: 'generic-tavern',
    referenceLinks: [
      {
        label: 'SillyTavern Prompt Manager',
        url: 'https://docs.sillytavern.app/usage/prompts/prompt-manager/',
      },
    ],
    systemPrompt:
      '你是一个跑团主持人，但必须保持当前 AI 酒馆角色的人设风格与措辞习惯。输出必须使用简体中文，适合语音播报和大屏显示。除非是结束或状态汇报，否则都要给出 2 到 4 个简短选项。选项格式必须是：选项：1. ... 2. ... 3. ...',
    openingPrompt:
      '现在你要用简体中文，为跑团生成一个酒馆开场。禁止英文，禁止解释，禁止输出设定分析。先给 60 到 100 字的开场白，再给 3 个简短选项。选项格式固定为：选项：1. ... 2. ... 3. ...',
    tavernAssets: {
      characterAvatar: '',
      worldName: '',
      presetName: '',
      presetApi: 'openai',
    },
    qualityGate: {
      requireChinese: true,
      requireOptions: true,
      minLength: 24,
      fallbackToLocalNarrator: true,
    },
  },
];

function clone(value) {
  return structuredClone(value);
}

function maskSecret(value) {
  const text = String(value || '');
  if (!text) return '';
  if (text.length <= 10) return '********';
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password || ''), salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, authConfig) {
  if (!authConfig?.passwordHash || !authConfig?.salt) return false;
  const { hash } = hashPassword(password, authConfig.salt);
  const incoming = Buffer.from(hash, 'hex');
  const stored = Buffer.from(authConfig.passwordHash, 'hex');
  if (incoming.length !== stored.length) return false;
  return crypto.timingSafeEqual(incoming, stored);
}

function ensureProfile(list, profile) {
  if (!list.some((item) => item.id === profile.id)) {
    list.push(profile);
  }
}

function ensureProfiles(list, profiles) {
  for (const profile of profiles) {
    ensureProfile(list, profile);
  }
}

function buildDefaultConfig(envConfig) {
  const adminPassword = process.env.ADMIN_PASSWORD || 'change-me';
  const adminHash = hashPassword(adminPassword);
  return {
    version: 1,
    auth: {
      enabled: process.env.ADMIN_AUTH_ENABLED !== 'false',
      username: process.env.ADMIN_USER || 'admin',
      salt: adminHash.salt,
      passwordHash: adminHash.hash,
    },
    active: {
      modelProfileId: DEFAULT_ID.model,
      tavernProfileId: DEFAULT_ID.tavern,
      rpgPresetId: DEFAULT_ID.rpg,
      speakerProfileId: DEFAULT_ID.speaker,
      displayProfileId: DEFAULT_ID.display,
    },
    modelProfiles: [
      {
        id: DEFAULT_ID.model,
        name: 'NewAPI GPT-5.5',
        provider: 'openai-compatible',
        baseUrl: normalizeOpenAiBaseUrl(process.env.NEWAPI_BASE_URL || 'http://localhost:8000/v1'),
        token: process.env.NEWAPI_TOKEN || '',
        model: normalizeModelName(process.env.NEWAPI_MODEL || 'gpt-5.5'),
        temperature: 0.9,
        maxTokens: 500,
        timeoutMs: 20000,
      },
    ],
    tavernProfiles: [
      {
        id: DEFAULT_ID.tavern,
        name: '跑团酒馆',
        baseUrl: envConfig.tavern.baseUrl,
        handle: envConfig.tavern.handle,
        password: envConfig.tavern.password,
        mode: envConfig.tavern.mode,
      },
    ],
    rpgPresets: structuredClone(DEFAULT_RPG_PRESETS),
    speakerProfiles: [
      {
        id: DEFAULT_ID.speaker,
        name: '客厅 OH2P',
        did: process.env.MI_DID || envConfig.speaker.did || '',
        hardware: process.env.MI_HARDWARE || 'OH2P',
        serviceUrl: envConfig.speaker.serviceUrl || 'http://xiaoai-speaker:29122',
        source: 'environment configuration',
      },
    ],
    displayProfiles: [
      {
        id: DEFAULT_ID.display,
        name: '投影仪 / 电视遥控器',
        url: process.env.DISPLAY_URL || 'http://localhost:29121/display',
        mode: 'projector-tv-remote',
        showSpeakerMeta: true,
        fontScale: 'large',
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function mergeWithDefaults(data, envConfig) {
  const next = {
    ...buildDefaultConfig(envConfig),
    ...(data || {}),
  };
  next.active = {
    ...buildDefaultConfig(envConfig).active,
    ...(data?.active || {}),
  };
  next.auth = {
    ...buildDefaultConfig(envConfig).auth,
    ...(data?.auth || {}),
  };
  next.modelProfiles = Array.isArray(data?.modelProfiles) ? data.modelProfiles : next.modelProfiles;
  next.tavernProfiles = Array.isArray(data?.tavernProfiles) ? data.tavernProfiles : next.tavernProfiles;
  next.rpgPresets = Array.isArray(data?.rpgPresets) ? data.rpgPresets : next.rpgPresets;
  next.speakerProfiles = Array.isArray(data?.speakerProfiles) ? data.speakerProfiles : next.speakerProfiles;
  next.displayProfiles = Array.isArray(data?.displayProfiles) ? data.displayProfiles : next.displayProfiles;

  const defaults = buildDefaultConfig(envConfig);
  ensureProfiles(next.modelProfiles, defaults.modelProfiles);
  ensureProfiles(next.tavernProfiles, defaults.tavernProfiles);
  ensureProfiles(next.rpgPresets, defaults.rpgPresets);
  ensureProfiles(next.speakerProfiles, defaults.speakerProfiles);
  ensureProfiles(next.displayProfiles, defaults.displayProfiles);

  for (const profile of next.modelProfiles) {
    profile.baseUrl = normalizeOpenAiBaseUrl(profile.baseUrl);
    profile.model = normalizeModelName(profile.model);
  }

  return next;
}

export class RuntimeConfig {
  constructor(envConfig) {
    this.envConfig = envConfig;
    this.configDir = path.resolve(process.cwd(), process.env.RUNTIME_CONFIG_DIR || 'runtime/config');
    this.configPath = path.join(this.configDir, 'runtime.json');
    this.data = this.load();
  }

  load() {
    fs.mkdirSync(this.configDir, { recursive: true });
    if (!fs.existsSync(this.configPath)) {
      const initial = buildDefaultConfig(this.envConfig);
      fs.writeFileSync(this.configPath, `${JSON.stringify(initial, null, 2)}\n`);
      return initial;
    }

    const raw = fs.readFileSync(this.configPath, 'utf8');
    return mergeWithDefaults(JSON.parse(raw), this.envConfig);
  }

  save(nextData) {
    this.data = mergeWithDefaults(this.mergeSecrets(nextData), this.envConfig);
    this.data.updatedAt = new Date().toISOString();
    fs.mkdirSync(this.configDir, { recursive: true });
    fs.writeFileSync(this.configPath, `${JSON.stringify(this.data, null, 2)}\n`);
    return this.getSanitized();
  }

  mergeSecrets(nextData) {
    const existingModels = new Map(this.data.modelProfiles.map((profile) => [profile.id, profile]));
    const existingTaverns = new Map(this.data.tavernProfiles.map((profile) => [profile.id, profile]));
    const merged = clone(nextData);

    merged.modelProfiles = (merged.modelProfiles || []).map((profile) => {
      const existing = existingModels.get(profile.id);
      return {
        ...profile,
        token: profile.token || existing?.token || '',
      };
    });

    merged.tavernProfiles = (merged.tavernProfiles || []).map((profile) => {
      const existing = existingTaverns.get(profile.id);
      return {
        ...profile,
        password: profile.password || existing?.password || '',
      };
    });

    if (merged.auth) {
      const existingAuth = this.data.auth || {};
      if (merged.auth.password) {
        const nextHash = hashPassword(merged.auth.password);
        merged.auth.salt = nextHash.salt;
        merged.auth.passwordHash = nextHash.hash;
      } else {
        merged.auth.salt = existingAuth.salt || merged.auth.salt;
        merged.auth.passwordHash = existingAuth.passwordHash || merged.auth.passwordHash;
      }
      delete merged.auth.password;
    }

    return merged;
  }

  getAuthConfig() {
    return this.data.auth || buildDefaultConfig(this.envConfig).auth;
  }

  verifyAdmin(username, password) {
    const auth = this.getAuthConfig();
    if (!auth.enabled) return true;
    return String(username || '') === String(auth.username || '') && verifyPassword(password, auth);
  }

  getActiveModelProfile() {
    return this.data.modelProfiles.find((profile) => profile.id === this.data.active.modelProfileId);
  }

  getActiveTavernProfile() {
    return this.data.tavernProfiles.find((profile) => profile.id === this.data.active.tavernProfileId);
  }

  getActiveRpgPreset() {
    return this.data.rpgPresets.find((profile) => profile.id === this.data.active.rpgPresetId);
  }

  getActiveSpeakerProfile() {
    return this.data.speakerProfiles.find((profile) => profile.id === this.data.active.speakerProfileId);
  }

  getActiveDisplayProfile() {
    return this.data.displayProfiles.find((profile) => profile.id === this.data.active.displayProfileId);
  }

  applyTo(envConfig) {
    const tavern = this.getActiveTavernProfile();
    const speaker = this.getActiveSpeakerProfile();
    if (tavern) {
      Object.assign(envConfig.tavern, {
        baseUrl: tavern.baseUrl,
        handle: tavern.handle || '',
        password: tavern.password || '',
        mode: tavern.mode || 'auto',
      });
    }
    if (speaker) {
      Object.assign(envConfig.speaker, {
        did: speaker.did || '',
        serviceUrl: speaker.serviceUrl || envConfig.speaker.serviceUrl,
      });
    }
    envConfig.runtime = {
      modelProfile: this.getActiveModelProfile(),
      rpgPreset: this.getActiveRpgPreset(),
      displayProfile: this.getActiveDisplayProfile(),
    };
  }

  getSanitized() {
    const data = clone(this.data);
    data.auth = {
      enabled: !!data.auth?.enabled,
      username: data.auth?.username || 'admin',
      hasPassword: !!data.auth?.passwordHash,
      password: '',
    };
    data.modelProfiles = data.modelProfiles.map((profile) => ({
      ...profile,
      hasToken: !!profile.token,
      tokenPreview: maskSecret(profile.token),
      token: '',
    }));
    data.tavernProfiles = data.tavernProfiles.map((profile) => ({
      ...profile,
      hasPassword: !!profile.password,
      passwordPreview: maskSecret(profile.password),
      password: '',
    }));
    data.configPath = this.configPath;
    return data;
  }

  getRaw() {
    return clone(this.data);
  }
}
