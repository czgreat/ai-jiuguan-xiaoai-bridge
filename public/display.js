const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);

const sceneTitle = document.querySelector('#display-scene-title');
const sceneCopy = document.querySelector('#display-scene-copy');
const optionPanel = document.querySelector('#display-options');
const voiceLine = document.querySelector('#display-voice');
const diceLine = document.querySelector('#display-dice');
const chapterLine = document.querySelector('#display-chapter');
const tavernLine = document.querySelector('#display-tavern');
const themeLine = document.querySelector('#display-theme');
const feedback = document.querySelector('#display-feedback');
const feedbackText = document.querySelector('#display-feedback-text');
const clockLine = document.querySelector('#display-clock');
const streamPanel = document.querySelector('#display-stream');
const staticRemoteActions = [
  ...document.querySelectorAll('.remote-bar [data-command]'),
  ...document.querySelectorAll('.theme-switch[data-command]'),
];
let focusedActionIndex = 0;
let focusedAction = null;
let currentState = null;
let localPending = false;
let localFeedbackTimer = null;

const commandText = {
  start: '小爱同学，酒馆，开始跑团',
  advance: '小爱同学，酒馆，推进剧情',
  d20: '小爱同学，酒馆，扔 d20',
  option1: '小爱同学，酒馆，选第一个',
  option2: '小爱同学，酒馆，选第二个',
  option3: '小爱同学，酒馆，选第三个',
  undo: '小爱同学，酒馆，撤回上一条',
  repeat: '小爱同学，酒馆，重说刚才结果',
};

const directionLabel = {
  1: { key: '选项 1', voice: '语音：选第一个' },
  2: { key: '选项 2', voice: '语音：选第二个' },
  3: { key: '选项 3', voice: '语音：选第三个' },
};

function getRemoteTargets() {
  return [
    ...optionPanel.querySelectorAll('[data-command]'),
    ...staticRemoteActions,
  ].filter((item) => item && !item.disabled);
}

function syncRemoteFocus() {
  const targets = getRemoteTargets();
  if (!targets.length) return;

  if (!focusedAction || !targets.includes(focusedAction)) {
    focusedAction = targets[Math.min(focusedActionIndex, targets.length - 1)] || targets[0];
  }

  focusedActionIndex = Math.max(0, targets.indexOf(focusedAction));

  for (const item of targets) {
    const isFocused = item === focusedAction;
    item.tabIndex = isFocused ? 0 : -1;
    item.classList.toggle('is-focused', isFocused);
    if (!item.hasAttribute('role') && item.tagName !== 'BUTTON') {
      item.setAttribute('role', 'button');
    }
    if (!item.hasAttribute('aria-label')) {
      item.setAttribute('aria-label', item.textContent.trim());
    }
  }
}

function focusRemoteAction(index) {
  const targets = getRemoteTargets();
  if (!targets.length) return;
  focusedActionIndex = (index + targets.length) % targets.length;
  focusedAction = targets[focusedActionIndex];
  syncRemoteFocus();
  focusedAction.focus({ preventScroll: true });
}

function focusRemoteElement(element) {
  const targets = getRemoteTargets();
  if (!element || !targets.includes(element)) return;
  focusedAction = element;
  focusedActionIndex = targets.indexOf(element);
  syncRemoteFocus();
  focusedAction.focus({ preventScroll: true });
}

function centerOf(element) {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

function isAutoDarkNow(date = new Date()) {
  const hour = date.getHours();
  return hour >= 18 || hour < 8;
}

function getThemeMode() {
  return currentState?.display?.themeMode || 'auto';
}

function getEffectiveTheme(mode = getThemeMode()) {
  if (mode === 'dark' || mode === 'light') return mode;
  return isAutoDarkNow() ? 'dark' : 'light';
}

function applyTheme(mode = getThemeMode()) {
  const effective = getEffectiveTheme(mode);
  document.body.dataset.themeMode = mode;
  document.body.dataset.themeEffective = effective;
  const label =
    mode === 'auto'
      ? `自动${effective === 'dark' ? '夜间' : '白天'}`
      : effective === 'dark'
        ? '手动深色'
        : '手动浅色';
  themeLine.textContent = `${label} · 18:00-08:00 夜间`;
}

function updateClock() {
  const now = new Date();
  clockLine.textContent = now.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function commandTextFor(command) {
  if (command === 'theme') {
    return getEffectiveTheme() === 'dark'
      ? '小爱同学，酒馆，浅色模式'
      : '小爱同学，酒馆，深色模式';
  }
  return commandText[command];
}

function setLocalFeedback(message, stage = 'sent') {
  window.clearTimeout(localFeedbackTimer);
  feedback.dataset.stage = stage;
  feedbackText.textContent = message;
  document.body.dataset.busy = stage === 'sent' || stage === 'processing' ? 'true' : 'false';
  if (stage !== 'sent' && stage !== 'processing') {
    localFeedbackTimer = window.setTimeout(() => {
      if (!currentState?.interaction?.busy) {
        feedback.dataset.stage = 'idle';
        feedbackText.textContent = currentState?.interaction?.message || '等待语音或遥控器指令';
        document.body.dataset.busy = 'false';
      }
    }, 2400);
  }
}

async function sendRemoteCommand(command) {
  const text = commandTextFor(command);
  if (!text) return;

  const canBypassBusy = command === 'theme';
  if (!canBypassBusy && (localPending || currentState?.interaction?.busy)) {
    setLocalFeedback('上一条指令正在处理，请等待画面更新。', 'processing');
    return;
  }

  localPending = !canBypassBusy;
  setLocalFeedback(`已发送：${text.replace(/^小爱同学[，,、]?\s*/, '')}`, 'sent');

  try {
    const response = await fetch('/api/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source: 'projector-remote' }),
    });
    if (!response.ok) {
      setLocalFeedback('指令发送失败，请稍后重试。', 'error');
    }
  } catch {
    setLocalFeedback('网络失败，未发送到服务端。', 'error');
  } finally {
    localPending = false;
  }
}

function moveRemoteFocus(direction) {
  const targets = getRemoteTargets();
  if (!targets.length) return;

  syncRemoteFocus();
  const current = focusedAction || targets[focusedActionIndex] || targets[0];
  const from = centerOf(current);
  const scored = targets
    .filter((item) => item !== current)
    .map((item) => {
      const to = centerOf(item);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const isCandidate =
        (direction === 'left' && dx < -4) ||
        (direction === 'right' && dx > 4) ||
        (direction === 'up' && dy < -4) ||
        (direction === 'down' && dy > 4);
      const primary = direction === 'left' || direction === 'right' ? Math.abs(dx) : Math.abs(dy);
      const secondary = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
      return { item, isCandidate, score: primary + secondary * 1.4 };
    })
    .filter((entry) => entry.isCandidate)
    .sort((a, b) => a.score - b.score);

  if (scored[0]) {
    focusRemoteElement(scored[0].item);
    return;
  }

  const fallbackDelta = direction === 'left' || direction === 'up' ? -1 : 1;
  focusRemoteAction(targets.indexOf(current) + fallbackDelta);
}

function selectRemoteAction() {
  syncRemoteFocus();
  const action = focusedAction || getRemoteTargets()[focusedActionIndex];
  if (action?.dataset.command) {
    sendRemoteCommand(action.dataset.command);
  }
}

function toggleRemoteBar() {
  document.body.classList.toggle('remote-bar-collapsed');
}

function formatStreamEntry(entry) {
  const labelMap = {
    'voice.in': '识别',
    'voice.out': '播报',
    'story.advance': '推进',
    'story.select': '选择',
    'story.freeform': '行动',
    'dice.roll': '骰子',
    'dice.resolved': '裁定',
    'session.started': '开团',
    'session.undo': '撤回',
    'display.theme': '画面',
    'voice.blocked': '等待',
    'speaker.error': '音箱',
    'voice.error': '错误',
  };
  const label = labelMap[entry.type] || entry.type;
  const text =
    entry.text ||
    entry.raw ||
    entry.label ||
    entry.prompt ||
    entry.title ||
    (entry.formula ? `${entry.formula} = ${entry.total}` : '') ||
    '';
  return { label, text };
}

function appendText(parent, tagName, text) {
  const node = document.createElement(tagName);
  node.textContent = text;
  parent.appendChild(node);
  return node;
}

function renderStream(log, interaction) {
  streamPanel.innerHTML = '';
  const entries = log.slice(0, 12).map(formatStreamEntry).filter((entry) => entry.text);
  if (interaction?.streamText) {
    entries.unshift({
      label: '生成中',
      text: interaction.streamText,
      stage: 'streaming',
    });
  }
  if (interaction?.message) {
    entries.unshift({
      label: interaction.busy ? '处理中' : interaction.stage === 'error' ? '失败' : '状态',
      text: interaction.message,
      stage: interaction.stage,
    });
  }
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'stream-line';
    appendText(empty, 'strong', '待机');
    appendText(empty, 'span', '等待语音、遥控器或后台指令。');
    streamPanel.appendChild(empty);
    return;
  }

  for (const entry of entries) {
    const node = document.createElement('div');
    node.className = 'stream-line';
    if (entry.stage) node.dataset.stage = entry.stage;
    appendText(node, 'strong', entry.label);
    appendText(node, 'span', entry.text);
    streamPanel.appendChild(node);
  }
}

function render(state) {
  currentState = state;
  const { session } = state;
  const interaction = state.interaction || {};
  const streamText = interaction.streamText || '';
  document.body.dataset.tavern = state.connectivity.tavern.reachable ? 'online' : 'offline';
  document.body.dataset.speaker = state.connectivity.speaker.available ? 'online' : 'offline';
  document.body.dataset.busy = interaction.busy ? 'true' : 'false';
  document.body.dataset.streaming = streamText ? 'true' : 'false';
  applyTheme(state.display?.themeMode || 'auto');
  sceneTitle.textContent = session.title;
  sceneCopy.textContent = streamText || session.scene || session.summary || '等待“酒馆，开始跑团”';
  voiceLine.textContent = session.lastVoice || '等待语音输入';
  chapterLine.textContent = session.active ? `第 ${session.chapter} 幕` : '待机';
  tavernLine.textContent = state.connectivity.tavern.reachable ? '酒馆在线' : '酒馆离线 / mock';
  diceLine.textContent = session.lastDice
    ? `${session.lastDice.formula} → ${session.lastDice.total}`
    : '尚未投掷';

  feedback.dataset.stage = interaction.stage || 'idle';
  feedbackText.textContent = interaction.message || '等待语音或遥控器指令';
  renderStream(state.log || [], interaction);

  optionPanel.innerHTML = '';
  const options = session.options.length ? session.options.slice(0, 3) : ['等待 DM 给出选项'];
  for (const [index, option] of options.entries()) {
    const optionIndex = index + 1;
    const node = document.createElement('div');
    node.className = 'mini-card option-card-tv';
    node.dataset.command = `option${optionIndex}`;
    const meta = directionLabel[optionIndex] || { key: `选项 ${optionIndex}`, voice: `语音：选第 ${optionIndex} 项` };
    const h3 = appendText(node, 'h3', `${meta.key} / ${meta.voice}`);
    h3.className = 'option-tv-label';
    appendText(node, 'div', option);
    optionPanel.appendChild(node);
  }

  const diceNode = document.createElement('div');
  diceNode.className = 'mini-card option-card-tv dice-option';
  diceNode.dataset.command = 'd20';
  const diceTitle = appendText(diceNode, 'h3', 'D20 / 语音：扔 d20');
  diceTitle.className = 'option-tv-label';
  appendText(diceNode, 'div', '需要检定时移动到这里按 OK，或说“酒馆，扔 d20”。');
  optionPanel.appendChild(diceNode);
  syncRemoteFocus();
}

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.type === 'state') {
    render(message.payload);
  }
});

for (const action of staticRemoteActions) {
  action.addEventListener('focus', () => {
    focusRemoteElement(action);
  });
  action.addEventListener('click', () => sendRemoteCommand(action.dataset.command));
}

optionPanel.addEventListener('click', (event) => {
  const card = event.target.closest('[data-command]');
  if (card) sendRemoteCommand(card.dataset.command);
});

optionPanel.addEventListener('focusin', (event) => {
  const card = event.target.closest('[data-command]');
  if (card) focusRemoteElement(card);
});

document.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    moveRemoteFocus(event.key.replace('Arrow', '').toLowerCase());
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    selectRemoteAction();
  }
  if (event.key === 'i' || event.key === 'I') {
    toggleRemoteBar();
  }
});

window.setInterval(() => {
  updateClock();
  applyTheme();
}, 30_000);

window.jiuguanRemote = {
  move: moveRemoteFocus,
  select: selectRemoteAction,
  toggle: toggleRemoteBar,
  command: sendRemoteCommand,
};

syncRemoteFocus();
focusRemoteAction(0);
updateClock();
applyTheme();
