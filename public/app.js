const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);

const $ = (selector) => document.querySelector(selector);

const sceneTitle = $('#scene-title');
const sceneCopy = $('#scene-copy');
const summaryText = $('#summary-text');
const optionsList = $('#options-list');
const sessionStatus = $('#session-status');
const chapterText = $('#chapter-text');
const voiceText = $('#voice-text');
const spokenText = $('#spoken-text');
const diceText = $('#dice-text');
const undoText = $('#undo-text');
const logList = $('#log-list');
const tavernStatus = $('#tavern-status');
const speakerStatus = $('#speaker-status');
const speakerBoundName = $('#speaker-bound-name');
const speakerBoundMeta = $('#speaker-bound-meta');
const toast = $('#toast');
const configStatus = $('#config-status');
let adminConfig = null;
let tavernAssets = {
  characters: [],
  worlds: [],
  presets: [],
  active: {},
};

function showToast(message, type = 'ok') {
  toast.textContent = message;
  toast.dataset.type = type;
  toast.classList.add('is-visible');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await response.json();
  if (response.status === 401) {
    location.href = '/login';
    throw new Error(data.message || '请先登录后台');
  }
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || data.message || `HTTP ${response.status}`);
  }
  return data;
}

function fillSelect(select, items, activeId) {
  select.innerHTML = '';
  for (const item of items) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name || item.id;
    select.appendChild(option);
  }
  select.value = activeId || items[0]?.id || '';
}

function fillOptionalSelect(select, placeholder, items, valueKey, labelKey, activeValue) {
  select.innerHTML = '';
  const empty = document.createElement('option');
  empty.value = '';
  empty.textContent = placeholder;
  select.appendChild(empty);

  for (const item of items) {
    const option = document.createElement('option');
    option.value = item[valueKey] || '';
    option.textContent = item[labelKey] || item[valueKey] || '';
    if (item.api) {
      option.dataset.api = item.api;
    }
    select.appendChild(option);
  }

  if (activeValue && !Array.from(select.options).some((option) => option.value === activeValue)) {
    const saved = document.createElement('option');
    saved.value = activeValue;
    saved.textContent = `已保存：${activeValue}`;
    select.appendChild(saved);
  }

  select.value = activeValue || '';
}

function byId(items, id) {
  return items.find((item) => item.id === id) || items[0];
}

function renderReferenceLinks(preset) {
  const box = $('#rpg-reference-links');
  box.innerHTML = '';
  const links = Array.isArray(preset?.referenceLinks) ? preset.referenceLinks : [];
  if (!links.length) {
    const empty = document.createElement('div');
    empty.className = 'subtle';
    empty.textContent = '这套预设没有附带参考链接。';
    box.appendChild(empty);
    return;
  }

  for (const link of links) {
    const anchor = document.createElement('a');
    anchor.className = 'reference-link';
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noreferrer';
    anchor.textContent = link.label || link.url;
    box.appendChild(anchor);
  }
}

function makeProfileId(prefix) {
  return `${prefix}-${Date.now().toString(36)}`;
}

function formatConnection(state) {
  tavernStatus.textContent = state.connectivity.tavern.reachable
    ? `酒馆在线 · ${state.connectivity.tavern.mode}`
    : `酒馆未连通 · ${state.connectivity.tavern.lastError || 'mock fallback'}`;

  speakerStatus.textContent = state.connectivity.speaker.available
    ? `音箱出口 · ${state.connectivity.speaker.mode}`
    : `音箱出口 · ${state.connectivity.speaker.mode}`;

  speakerBoundName.textContent = state.connectivity.speaker.name || '未绑定设备';
  const metaParts = [];
  if (state.connectivity.speaker.hardware) {
    metaParts.push(`型号 ${state.connectivity.speaker.hardware}`);
  }
  if (state.connectivity.speaker.did) {
    metaParts.push(`did ${state.connectivity.speaker.did}`);
  }
  if (state.connectivity.speaker.source) {
    metaParts.push(`来源 ${state.connectivity.speaker.source}`);
  }
  speakerBoundMeta.textContent = metaParts.length ? metaParts.join(' · ') : '当前没有上报设备标识';
}

function renderOptions(options) {
  optionsList.innerHTML = '';
  if (!options.length) {
    const empty = document.createElement('div');
    empty.className = 'option-card';
    empty.innerHTML = '<div class="subtle">当前没有显式选项，可以直接继续说话。</div>';
    optionsList.appendChild(empty);
    return;
  }

  for (const [index, label] of options.entries()) {
    const node = document.createElement('div');
    node.className = 'option-card';
    node.innerHTML = `
      <div class="option-index">${index + 1}</div>
      <div>${label}</div>
    `;
    optionsList.appendChild(node);
  }
}

function renderLogs(entries) {
  logList.innerHTML = '';
  for (const entry of entries.slice(0, 20)) {
    const node = document.createElement('article');
    node.className = 'log-entry';
    node.innerHTML = `
      <time>${new Date(entry.at).toLocaleTimeString()}</time>
      <strong>${entry.type}</strong>
      <p>${entry.text || entry.raw || entry.label || entry.prompt || entry.title || ''}</p>
    `;
    logList.appendChild(node);
  }
}

function renderState(state) {
  const { session } = state;
  sceneTitle.textContent = session.title;
  sceneCopy.textContent = session.scene;
  summaryText.textContent = session.summary;
  sessionStatus.textContent = session.active ? '进行中' : '待命';
  chapterText.textContent = session.active ? `第 ${session.chapter} 幕` : '未开团';
  voiceText.textContent = session.lastVoice || '等待语音输入';
  spokenText.textContent = session.lastSpoken || '暂无播报';
  diceText.textContent = session.lastDice
    ? `${session.lastDice.formula} = ${session.lastDice.total} [${session.lastDice.rolls.join(', ')}]`
    : '尚未投掷';
  undoText.textContent = `${session.undoDepth} 步`;
  renderOptions(session.options);
  renderLogs(state.log);
  formatConnection(state);
}

socket.addEventListener('message', (event) => {
  const data = JSON.parse(event.data);
  if (data.type === 'state') {
    renderState(data.payload);
  }
});

$('#voice-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('#voice-input');
  const text = input.value.trim();
  if (!text) return;

  await fetch('/api/voice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, source: 'dashboard' }),
  });

  input.value = '';
});

for (const button of document.querySelectorAll('[data-quick]')) {
  button.addEventListener('click', async () => {
    await fetch('/api/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: button.dataset.quick, source: 'quick-action' }),
    });
  });
}

$('#reset-button').addEventListener('click', async () => {
  await fetch('/api/session/reset', { method: 'POST' });
});

function renderActiveSelectors() {
  fillSelect($('#active-model-profile'), adminConfig.modelProfiles, adminConfig.active.modelProfileId);
  fillSelect($('#active-tavern-profile'), adminConfig.tavernProfiles, adminConfig.active.tavernProfileId);
  fillSelect($('#active-rpg-preset'), adminConfig.rpgPresets, adminConfig.active.rpgPresetId);
  fillSelect($('#active-speaker-profile'), adminConfig.speakerProfiles, adminConfig.active.speakerProfileId);
}

function renderAuthConfig() {
  const auth = adminConfig.auth || {};
  $('#admin-auth-enabled').value = auth.enabled ? 'true' : 'false';
  $('#admin-username').value = auth.username || 'admin';
  $('#admin-password').value = '';
  $('#admin-password-meta').textContent = auth.hasPassword
    ? '已保存后台密码，留空则保持不变。APK /display 不启用登录。'
    : '未保存后台密码。APK /display 不启用登录。';
}

function renderModelProfile() {
  fillSelect($('#model-profile-select'), adminConfig.modelProfiles, adminConfig.active.modelProfileId);
  const profile = byId(adminConfig.modelProfiles, $('#model-profile-select').value);
  if (!profile) return;
  $('#model-name').value = profile.name || '';
  $('#model-base-url').value = profile.baseUrl || '';
  $('#model-token').value = '';
  $('#model-token-meta').textContent = profile.hasToken
    ? `已保存 token：${profile.tokenPreview}`
    : '未保存 token';
  $('#model-model').value = profile.model || 'gpt-5.5';
  $('#model-temperature').value = profile.temperature ?? 0.9;
  $('#model-max-tokens').value = profile.maxTokens ?? 500;
  $('#model-timeout').value = profile.timeoutMs ?? 20000;
}

function renderTavernProfile() {
  fillSelect($('#tavern-profile-select'), adminConfig.tavernProfiles, adminConfig.active.tavernProfileId);
  const profile = byId(adminConfig.tavernProfiles, $('#tavern-profile-select').value);
  if (!profile) return;
  $('#tavern-name').value = profile.name || '';
  $('#tavern-base-url').value = profile.baseUrl || '';
  $('#tavern-handle').value = profile.handle || '';
  $('#tavern-password').value = '';
  $('#tavern-password-meta').textContent = profile.hasPassword
    ? `已保存密码：${profile.passwordPreview}`
    : '未保存密码';
  $('#tavern-mode').value = profile.mode || 'auto';
}

function renderSpeakerAndPreset() {
  fillSelect($('#speaker-profile-select'), adminConfig.speakerProfiles, adminConfig.active.speakerProfileId);
  fillSelect($('#rpg-preset-select'), adminConfig.rpgPresets, adminConfig.active.rpgPresetId);
  const speaker = byId(adminConfig.speakerProfiles, $('#speaker-profile-select').value);
  const preset = byId(adminConfig.rpgPresets, $('#rpg-preset-select').value);
  const display = byId(adminConfig.displayProfiles, adminConfig.active.displayProfileId);
  if (speaker) {
    $('#speaker-name').value = speaker.name || '';
    $('#speaker-did').value = speaker.did || '';
    $('#speaker-hardware').value = speaker.hardware || 'OH2P';
    $('#speaker-service-url').value = speaker.serviceUrl || '';
  }
  if (display) {
    $('#display-url').value = display.url || '';
  }
  if (preset) {
    renderReferenceLinks(preset);
    $('#rpg-system-prompt').value = preset.systemPrompt || '';
    $('#rpg-opening-prompt').value = preset.openingPrompt || '';
    const assets = preset.tavernAssets || {};
    fillOptionalSelect(
      $('#asset-character-select'),
      tavernAssets.active?.characterAvatar
        ? `跟随当前角色：${tavernAssets.active.characterAvatar}`
        : '跟随 AI 酒馆当前角色',
      tavernAssets.characters,
      'avatar',
      'name',
      assets.characterAvatar || ''
    );
    fillOptionalSelect(
      $('#asset-world-select'),
      tavernAssets.active?.worldName ? `跟随当前世界书：${tavernAssets.active.worldName}` : '不强制指定',
      tavernAssets.worlds,
      'name',
      'name',
      assets.worldName || ''
    );
    fillOptionalSelect(
      $('#asset-preset-select'),
      tavernAssets.active?.presetName
        ? `跟随当前酒馆预设：${tavernAssets.active.presetName}`
        : '跟随 AI 酒馆当前预设',
      tavernAssets.presets,
      'name',
      'label',
      assets.presetName || ''
    );
  }
}

function renderAdminConfig() {
  renderActiveSelectors();
  renderAuthConfig();
  renderModelProfile();
  renderTavernProfile();
  renderSpeakerAndPreset();
  configStatus.textContent = `已读取 · ${new Date(adminConfig.updatedAt || Date.now()).toLocaleTimeString()}`;
}

async function loadAdminConfig() {
  const data = await requestJson('/api/admin/config');
  adminConfig = data.config;
  renderAdminConfig();
  showToast('配置已读取', 'ok');
}

async function saveConfig(message = '保存成功') {
  const data = await requestJson('/api/admin/config', {
    method: 'POST',
    body: JSON.stringify(adminConfig),
  });
  adminConfig = data.config;
  renderAdminConfig();
  showToast(data.message || message, 'ok');
}

function updateModelFromForm() {
  const profile = byId(adminConfig.modelProfiles, $('#model-profile-select').value);
  if (!profile) return;
  profile.name = $('#model-name').value.trim() || profile.id;
  profile.baseUrl = $('#model-base-url').value.trim();
  const token = $('#model-token').value.trim();
  if (token) profile.token = token;
  profile.model = $('#model-model').value.trim();
  profile.temperature = Number($('#model-temperature').value || 0.9);
  profile.maxTokens = Number($('#model-max-tokens').value || 500);
  profile.timeoutMs = Number($('#model-timeout').value || 20000);
}

function updateTavernFromForm() {
  const profile = byId(adminConfig.tavernProfiles, $('#tavern-profile-select').value);
  if (!profile) return;
  profile.name = $('#tavern-name').value.trim() || profile.id;
  profile.baseUrl = $('#tavern-base-url').value.trim();
  profile.handle = $('#tavern-handle').value.trim();
  const password = $('#tavern-password').value.trim();
  if (password) profile.password = password;
  profile.mode = $('#tavern-mode').value;
}

function updateSpeakerPresetFromForm() {
  const speaker = byId(adminConfig.speakerProfiles, $('#speaker-profile-select').value);
  const preset = byId(adminConfig.rpgPresets, $('#rpg-preset-select').value);
  const display = byId(adminConfig.displayProfiles, adminConfig.active.displayProfileId);
  if (speaker) {
    speaker.name = $('#speaker-name').value.trim() || speaker.id;
    speaker.did = $('#speaker-did').value.trim();
    speaker.hardware = $('#speaker-hardware').value.trim() || 'OH2P';
    speaker.serviceUrl = $('#speaker-service-url').value.trim();
  }
  if (display) {
    display.url = $('#display-url').value.trim();
  }
  if (preset) {
    preset.systemPrompt = $('#rpg-system-prompt').value.trim();
    preset.openingPrompt = $('#rpg-opening-prompt').value.trim();
    const selectedPreset = $('#asset-preset-select').selectedOptions[0];
    preset.tavernAssets = {
      ...(preset.tavernAssets || {}),
      characterAvatar: $('#asset-character-select').value,
      worldName: $('#asset-world-select').value,
      presetName: $('#asset-preset-select').value,
      presetApi: selectedPreset?.dataset.api || preset.tavernAssets?.presetApi || 'openai',
    };
  }
}

function updateAuthFromForm() {
  adminConfig.auth = {
    ...(adminConfig.auth || {}),
    enabled: $('#admin-auth-enabled').value === 'true',
    username: $('#admin-username').value.trim() || 'admin',
  };
  const password = $('#admin-password').value.trim();
  if (password) {
    adminConfig.auth.password = password;
  }
}

$('#reload-config-button').addEventListener('click', () => {
  loadAdminConfig().catch((error) => showToast(`读取失败：${error.message}`, 'error'));
});

$('#logout-button').addEventListener('click', async () => {
  await requestJson('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => null);
  location.href = '/login';
});

$('#export-config-button').addEventListener('click', async () => {
  try {
    const response = await fetch('/api/admin/config/export');
    if (response.status === 401) {
      location.href = '/login';
      return;
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `jiuguan-runtime-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('导出成功', 'ok');
  } catch (error) {
    showToast(`导出失败：${error.message}`, 'error');
  }
});

$('#import-config-button').addEventListener('click', () => {
  $('#import-config-input').click();
});

$('#import-config-input').addEventListener('change', async (event) => {
  const [file] = event.target.files || [];
  if (!file) return;
  try {
    const nextConfig = JSON.parse(await file.text());
    const data = await requestJson('/api/admin/config/import', {
      method: 'POST',
      body: JSON.stringify(nextConfig),
    });
    adminConfig = data.config;
    renderAdminConfig();
    showToast(data.message || '导入成功', 'ok');
  } catch (error) {
    showToast(`导入失败：${error.message}`, 'error');
  } finally {
    event.target.value = '';
  }
});

$('#save-auth-button').addEventListener('click', async () => {
  try {
    updateAuthFromForm();
    await saveConfig('后台权限已保存');
  } catch (error) {
    showToast(`保存失败：${error.message}`, 'error');
  }
});

$('#save-active-button').addEventListener('click', async () => {
  try {
    const data = await requestJson('/api/admin/active', {
      method: 'POST',
      body: JSON.stringify({
        modelProfileId: $('#active-model-profile').value,
        tavernProfileId: $('#active-tavern-profile').value,
        rpgPresetId: $('#active-rpg-preset').value,
        speakerProfileId: $('#active-speaker-profile').value,
      }),
    });
    adminConfig = data.config;
    renderAdminConfig();
    showToast(data.message || '修改成功', 'ok');
  } catch (error) {
    showToast(`修改失败：${error.message}`, 'error');
  }
});

$('#model-profile-select').addEventListener('change', renderModelProfile);
$('#tavern-profile-select').addEventListener('change', renderTavernProfile);
$('#speaker-profile-select').addEventListener('change', renderSpeakerAndPreset);
$('#rpg-preset-select').addEventListener('change', renderSpeakerAndPreset);

$('#save-model-button').addEventListener('click', async () => {
  try {
    updateModelFromForm();
    await saveConfig('模型配置已保存');
  } catch (error) {
    showToast(`保存失败：${error.message}`, 'error');
  }
});

$('#save-tavern-button').addEventListener('click', async () => {
  try {
    updateTavernFromForm();
    await saveConfig('酒馆配置已保存');
  } catch (error) {
    showToast(`保存失败：${error.message}`, 'error');
  }
});

$('#save-misc-button').addEventListener('click', async () => {
  try {
    updateSpeakerPresetFromForm();
    await saveConfig('小爱/显示/预设已保存');
  } catch (error) {
    showToast(`保存失败：${error.message}`, 'error');
  }
});

$('#fetch-models-button').addEventListener('click', async () => {
  try {
    updateModelFromForm();
    await saveConfig('模型配置已保存，正在刷新列表');
    const profileId = $('#model-profile-select').value;
    const data = await requestJson(`/api/admin/model-profiles/${encodeURIComponent(profileId)}/models`);
    const list = $('#model-list');
    list.innerHTML = '';
    for (const model of data.models) {
      const option = document.createElement('option');
      option.value = model;
      list.appendChild(option);
    }
    $('#model-test-output').textContent = `测试正常：共 ${data.models.length} 个模型`;
    showToast('模型列表刷新成功', 'ok');
  } catch (error) {
    $('#model-test-output').textContent = `测试失败：${error.message}`;
    showToast(`测试失败：${error.message}`, 'error');
  }
});

$('#test-model-button').addEventListener('click', async () => {
  try {
    updateModelFromForm();
    await saveConfig('模型配置已保存，正在测试');
    const data = await requestJson('/api/admin/test-model', {
      method: 'POST',
      body: JSON.stringify({ profileId: $('#model-profile-select').value }),
    });
    $('#model-test-status').textContent = data.message;
    $('#model-test-output').textContent =
      `${data.message} · ${data.result.model} · ${data.result.sample}`;
    showToast(data.message, data.ok ? 'ok' : 'warn');
  } catch (error) {
    $('#model-test-status').textContent = '测试失败';
    $('#model-test-output').textContent = `测试失败：${error.message}`;
    showToast(`测试失败：${error.message}`, 'error');
  }
});

$('#test-tavern-button').addEventListener('click', async () => {
  try {
    updateTavernFromForm();
    await saveConfig('酒馆配置已保存，正在测试');
    const data = await requestJson('/api/admin/test-tavern', { method: 'POST', body: '{}' });
    $('#tavern-test-status').textContent = data.message;
    showToast(data.message, data.ok ? 'ok' : 'error');
  } catch (error) {
    $('#tavern-test-status').textContent = '测试失败';
    showToast(`测试失败：${error.message}`, 'error');
  }
});

async function testSpeaker(speak = false) {
  try {
    updateSpeakerPresetFromForm();
    await saveConfig('小爱配置已保存，正在测试');
    const data = await requestJson('/api/admin/test-speaker', {
      method: 'POST',
      body: JSON.stringify({ speak }),
    });
    $('#speaker-test-status').textContent = data.message;
    showToast(data.message, data.ok ? 'ok' : 'error');
  } catch (error) {
    $('#speaker-test-status').textContent = '测试失败';
    showToast(`测试失败：${error.message}`, 'error');
  }
}

$('#test-speaker-button').addEventListener('click', () => testSpeaker(false));
$('#test-speaker-speak-button').addEventListener('click', () => testSpeaker(true));

$('#sync-tavern-assets-button').addEventListener('click', async () => {
  try {
    updateTavernFromForm();
    updateSpeakerPresetFromForm();
    await saveConfig('配置已保存，正在同步酒馆资产');
    const data = await requestJson('/api/admin/tavern-assets');
    tavernAssets = data.assets;
    renderSpeakerAndPreset();
    const characterCount = tavernAssets.characters?.length || 0;
    const worldCount = tavernAssets.worlds?.length || 0;
    const presetCount = tavernAssets.presets?.length || 0;
    $('#tavern-assets-status').textContent =
      `同步成功：角色 ${characterCount} 个，世界书 ${worldCount} 个，酒馆预设 ${presetCount} 个。`;
    showToast(data.message || '同步成功', 'ok');
  } catch (error) {
    $('#tavern-assets-status').textContent = `同步失败：${error.message}`;
    showToast(`同步失败：${error.message}`, 'error');
  }
});

$('#activate-rpg-button').addEventListener('click', async () => {
  try {
    const presetId = $('#rpg-preset-select').value;
    const data = await requestJson('/api/admin/active', {
      method: 'POST',
      body: JSON.stringify({
        ...adminConfig.active,
        rpgPresetId: presetId,
      }),
    });
    adminConfig = data.config;
    renderAdminConfig();
    showToast('跑团预设已启用', 'ok');
  } catch (error) {
    showToast(`启用失败：${error.message}`, 'error');
  }
});

$('#duplicate-model-button').addEventListener('click', () => {
  const source = byId(adminConfig.modelProfiles, $('#model-profile-select').value);
  const copy = { ...source, id: makeProfileId('model'), name: `${source.name || source.id} 副本`, token: '' };
  adminConfig.modelProfiles.push(copy);
  adminConfig.active.modelProfileId = copy.id;
  renderAdminConfig();
  showToast('已复制模型配置，保存后生效', 'ok');
});

$('#duplicate-tavern-button').addEventListener('click', () => {
  const source = byId(adminConfig.tavernProfiles, $('#tavern-profile-select').value);
  const copy = { ...source, id: makeProfileId('tavern'), name: `${source.name || source.id} 副本`, password: '' };
  adminConfig.tavernProfiles.push(copy);
  adminConfig.active.tavernProfileId = copy.id;
  renderAdminConfig();
  showToast('已复制酒馆配置，保存后生效', 'ok');
});

$('#duplicate-rpg-button').addEventListener('click', () => {
  const source = byId(adminConfig.rpgPresets, $('#rpg-preset-select').value);
  const copy = { ...source, id: makeProfileId('rpg'), name: `${source.name || source.id} 副本` };
  adminConfig.rpgPresets.push(copy);
  adminConfig.active.rpgPresetId = copy.id;
  renderAdminConfig();
  showToast('已复制跑团预设，保存后生效', 'ok');
});

loadAdminConfig().catch((error) => {
  configStatus.textContent = '读取失败';
  showToast(`配置读取失败：${error.message}`, 'error');
});
