import { rollDice } from './dice.js';
import { parseCommand } from './command-parser.js';

export class Orchestrator {
  constructor({ store, tavern, speaker, config, publish }) {
    this.store = store;
    this.tavern = tavern;
    this.speaker = speaker;
    this.config = config;
    this.publish = publish;
    this.lastStreamPublishAt = 0;
    this.streamPublishTimer = null;
  }

  async refreshConnectivity() {
    const tavernStatus = await this.tavern.probe();
    const speakerStatus = await this.speaker.probe();
    const state = this.store.getState();
    state.connectivity.tavern.mode = this.tavern.mode;
    state.connectivity.tavern.reachable = tavernStatus.reachable;
    state.connectivity.tavern.lastCheckedAt = new Date().toISOString();
    state.connectivity.tavern.lastError = tavernStatus.reason || '';
    state.connectivity.speaker = {
      mode: speakerStatus.mode,
      available: speakerStatus.available,
      lastError: speakerStatus.reason || '',
      did: speakerStatus.did || '',
      hardware: speakerStatus.hardware || '',
      name: speakerStatus.name || '未绑定设备',
      source: speakerStatus.source || '',
    };
    this.store.state = state;
  }

  async bootstrap() {
    await this.refreshConnectivity();
  }

  setInteraction(patch = {}) {
    const now = new Date().toISOString();
    this.store.state.interaction = {
      ...this.store.state.interaction,
      ...patch,
      updatedAt: now,
      startedAt: patch.startedAt === undefined ? this.store.state.interaction.startedAt : patch.startedAt,
    };
    this.publish();
  }

  startInteraction(parsed, source) {
    const now = new Date().toISOString();
    const commandText = parsed.commandText || parsed.raw || '';
    this.setInteraction({
      busy: true,
      stage: 'received',
      message: `已收到：${commandText || parsed.type}`,
      commandText,
      source,
      streamText: '',
      streamUpdatedAt: null,
      startedAt: now,
    });
  }

  finishInteraction(message, stage = 'done') {
    clearTimeout(this.streamPublishTimer);
    this.streamPublishTimer = null;
    this.setInteraction({
      busy: false,
      stage,
      message,
      streamText: '',
      streamUpdatedAt: null,
      updatedAt: new Date().toISOString(),
    });
  }

  updateStreamText(text, { force = false } = {}) {
    const now = Date.now();
    this.store.state.interaction = {
      ...this.store.state.interaction,
      busy: true,
      stage: 'streaming',
      streamText: text,
      streamUpdatedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (force || now - this.lastStreamPublishAt > 90) {
      clearTimeout(this.streamPublishTimer);
      this.streamPublishTimer = null;
      this.lastStreamPublishAt = now;
      this.publish();
      return;
    }

    if (!this.streamPublishTimer) {
      this.streamPublishTimer = setTimeout(() => {
        this.streamPublishTimer = null;
        this.lastStreamPublishAt = Date.now();
        this.publish();
      }, 90);
    }
  }

  createStreamCallbacks(message) {
    return {
      onStart: () => {
        this.setInteraction({
          busy: true,
          stage: 'streaming',
          message,
          streamText: '',
          streamUpdatedAt: new Date().toISOString(),
        });
      },
      onToken: (_delta, fullText) => {
        this.updateStreamText(fullText);
      },
      onReset: () => {
        this.setInteraction({
          busy: true,
          stage: 'streaming',
          message: '模型正在重新生成中文结果。',
          streamText: '',
          streamUpdatedAt: new Date().toISOString(),
        });
      },
      onDone: (fullText) => {
        this.updateStreamText(fullText, { force: true });
      },
    };
  }

  describeProcessing(parsed) {
    switch (parsed.type) {
      case 'start':
        return '已收到开团指令，正在向 AI 酒馆生成开场。';
      case 'advance':
        return '已收到推进指令，正在等待 AI 酒馆续写剧情。';
      case 'dice':
        return `已收到掷骰指令，正在掷 ${parsed.formula || '1d20'}。`;
      case 'select':
        return `已收到选择指令，正在推进第 ${parsed.index} 项。`;
      case 'freeform':
        return '已收到行动描述，正在等待 AI 酒馆裁定。';
      case 'undo':
        return '已收到撤回指令，正在回滚状态。';
      case 'repeat':
        return '已收到重说指令，正在重新播报。';
      case 'status':
        return '已收到状态查询，正在整理当前进度。';
      case 'theme':
        return '已收到显示模式指令，正在切换画面主题。';
      default:
        return '已收到指令，正在处理。';
    }
  }

  describeDone(parsed) {
    switch (parsed.type) {
      case 'start':
        return '开团完成。';
      case 'advance':
        return '剧情推进完成。';
      case 'dice':
        return '掷骰与裁定完成。';
      case 'select':
        return `第 ${parsed.index} 项选择完成。`;
      case 'theme':
        return '显示模式已切换。';
      default:
        return '指令处理完成。';
    }
  }

  async processVoiceInput(text, source = 'manual') {
    const parsed = parseCommand(text, this.config.trigger);

    this.store.appendLog({
      type: 'voice.in',
      source,
      raw: text,
      parsedType: parsed.type,
    });
    this.store.state.session.lastVoice = text;
    this.publish();

    const isBusy = this.store.state.interaction.busy;
    if (isBusy && parsed.type !== 'theme') {
      this.setInteraction({
        busy: true,
        stage: 'busy',
        message: '上一条指令仍在等待 AI 或播报，已忽略重复输入。',
        commandText: parsed.commandText || text,
        source,
      });
      this.store.appendLog({
        type: 'voice.blocked',
        text: parsed.commandText || text,
      });
      this.publish();
      return this.store.getState();
    }

    if (parsed.type === 'theme' && isBusy) {
      await this.handleTheme(parsed.themeMode, { keepInteraction: true });
      return this.store.getState();
    }

    this.startInteraction(parsed, source);

    try {
      await this.refreshConnectivity();

      if (parsed.type === 'ignored') {
        await this.say('已忽略。请使用“小爱同学，酒馆，开始跑团”这类前缀。');
        this.finishInteraction('已忽略非酒馆前缀语音。', 'ignored');
        return this.store.getState();
      }

      if (parsed.type === 'empty' || parsed.type === 'prefix_only') {
        await this.say('我在。你可以说，酒馆，开始跑团。');
        this.finishInteraction('已回应唤醒。', 'done');
        return this.store.getState();
      }

      this.setInteraction({
        busy: true,
        stage: 'processing',
        message: this.describeProcessing(parsed),
      });

      switch (parsed.type) {
        case 'start':
          await this.handleStart();
          break;
        case 'end':
          await this.handleEnd();
          break;
        case 'advance':
          await this.handleAdvance(parsed.commandText);
          break;
        case 'status':
          await this.handleStatus();
          break;
        case 'undo':
          await this.handleUndo();
          break;
        case 'repeat':
          await this.handleRepeat();
          break;
        case 'confirm':
          await this.handleConfirm();
          break;
        case 'dice':
          await this.handleDice(parsed.formula);
          break;
        case 'select':
          await this.handleSelect(parsed.index);
          break;
        case 'theme':
          await this.handleTheme(parsed.themeMode);
          break;
        case 'freeform':
          await this.handleFreeform(parsed.commandText);
          break;
        default:
          await this.say('这条命令还没被识别。');
          break;
      }

      this.finishInteraction(this.describeDone(parsed));
      return this.store.getState();
    } catch (error) {
      this.store.appendLog({ type: 'voice.error', text: error.message });
      this.finishInteraction(`处理失败：${error.message}`, 'error');
      await this.say(`处理失败。${error.message}`);
      return this.store.getState();
    }
  }

  async say(text) {
    this.store.state.session.lastSpoken = text;
    this.store.appendLog({
      type: 'voice.out',
      text,
    });
    this.publish();
    try {
      await this.speaker.speak(text);
      this.store.state.connectivity.speaker.lastError = '';
    } catch (error) {
      this.store.state.connectivity.speaker.lastError = error.message;
      this.store.appendLog({
        type: 'speaker.error',
        text: error.message,
      });
    }
  }

  ensureActiveSession() {
    if (this.store.state.session.active) return true;
    throw new Error('跑团尚未开始。请先说：酒馆，开始跑团。');
  }

  async handleStart() {
    this.store.snapshot();
    this.setInteraction({
      busy: true,
      stage: 'thinking',
      message: '正在生成跑团开场，请稍等。',
    });
    const next = await this.tavern.startSession(this.store.getState(), {
      streamCallbacks: this.createStreamCallbacks('AI 酒馆正在生成开场，文字会实时出现。'),
    });
    const session = this.store.state.session;
    session.active = true;
    session.title = next.title || '未命名跑团';
    session.chapter = 1;
    session.scene = next.scene;
    session.summary = next.summary;
    session.options = next.options || [];
    session.pendingConfirmation = null;
    session.lastDice = null;
    session.undoDepth = this.store.undoStack.length;
    this.store.appendLog({
      type: 'session.started',
      title: session.title,
    });
    await this.say(`跑团开始。${session.summary}`);
  }

  async handleEnd() {
    this.ensureActiveSession();
    this.store.snapshot();
    this.store.state.session.active = false;
    this.store.state.session.pendingConfirmation = null;
    this.store.state.session.options = [];
    this.store.state.session.summary = '当前团本已结束。';
    this.store.appendLog({ type: 'session.ended' });
    await this.say('本次跑团已结束。');
  }

  async handleAdvance(prompt) {
    this.ensureActiveSession();
    this.store.snapshot();
    this.setInteraction({
      busy: true,
      stage: 'thinking',
      message: 'AI 酒馆正在续写剧情。',
    });
    const next = await this.tavern.advance(this.store.getState(), prompt, {
      streamCallbacks: this.createStreamCallbacks('AI 酒馆正在续写剧情，文字会实时出现。'),
    });
    this.store.state.session.chapter += 1;
    this.store.state.session.scene = next.scene;
    this.store.state.session.summary = next.summary;
    this.store.state.session.options = next.options || [];
    this.store.appendLog({ type: 'story.advance', prompt });
    await this.say(next.summary);
  }

  async handleStatus() {
    this.ensureActiveSession();
    const { title, chapter, summary, options } = this.store.state.session;
    const optionSummary = options.length ? `当前有 ${options.length} 个选项。` : '当前没有显式选项。';
    await this.say(`${title}，第 ${chapter} 幕。${summary}${optionSummary}`);
  }

  async handleUndo() {
    const ok = this.store.undo();
    if (!ok) {
      await this.say('当前没有可撤回的内容。');
      return;
    }

    this.store.appendLog({ type: 'session.undo' });
    await this.say('已撤回到上一步。');
  }

  async handleRepeat() {
    const text = this.store.state.session.lastSpoken || '当前没有可重说的内容。';
    await this.say(text);
  }

  async handleConfirm() {
    const pending = this.store.state.session.pendingConfirmation;
    if (!pending) {
      await this.say('当前没有待确认动作。');
      return;
    }
    this.store.state.session.pendingConfirmation = null;
    await this.say(`已确认：${pending}`);
  }

  async handleDice(formula) {
    this.ensureActiveSession();
    this.store.snapshot();
    const result = rollDice(formula);
    this.store.state.session.lastDice = result;
    this.store.state.session.pendingConfirmation = `骰子结果 ${result.total}`;
    this.store.appendLog({ type: 'dice.roll', ...result });
    this.setInteraction({
      busy: true,
      stage: 'rolling',
      message: `${result.formula} = ${result.total}，正在请求 AI 酒馆裁定后果。`,
    });
    try {
      const next = await this.tavern.resolveFreeform(
        this.store.getState(),
        `玩家掷骰：${result.formula}，明细 ${result.rolls.join(', ')}，修正 ${result.modifier}，总值 ${result.total}。请根据当前 DND 场景、DC、风险和后果裁定，并继续给出选项。`,
        {
          streamCallbacks: this.createStreamCallbacks('AI 酒馆正在裁定骰子结果，文字会实时出现。'),
        }
      );
      this.store.state.session.chapter += 1;
      this.store.state.session.scene = next.scene;
      this.store.state.session.summary = next.summary;
      this.store.state.session.options = next.options || [];
      this.store.appendLog({ type: 'dice.resolved', text: next.summary });
      await this.say(`骰子 ${result.formula}，结果 ${result.total}。${next.summary}`);
    } catch {
      await this.say(`骰子 ${result.formula}，结果 ${result.total}。`);
    }
  }

  async handleSelect(index) {
    this.ensureActiveSession();
    const choice = this.store.state.session.options[index - 1];
    if (!choice) {
      await this.say(`当前没有第 ${index} 个选项。`);
      return;
    }

    this.store.snapshot();
    this.setInteraction({
      busy: true,
      stage: 'thinking',
      message: `已选择第 ${index} 项，AI 酒馆正在推进。`,
    });
    const next = await this.tavern.resolveSelection(this.store.getState(), index, choice, {
      streamCallbacks: this.createStreamCallbacks(`AI 酒馆正在推进第 ${index} 项，文字会实时出现。`),
    });
    this.store.state.session.chapter += 1;
    this.store.state.session.scene = next.scene;
    this.store.state.session.summary = next.summary;
    this.store.state.session.options = next.options || [];
    this.store.appendLog({ type: 'story.select', index, label: choice });
    await this.say(`已选择第 ${index} 项。${next.summary}`);
  }

  async handleFreeform(text) {
    this.ensureActiveSession();
    this.store.snapshot();
    this.setInteraction({
      busy: true,
      stage: 'thinking',
      message: 'AI 酒馆正在裁定你的行动。',
    });
    const next = await this.tavern.resolveFreeform(this.store.getState(), text, {
      streamCallbacks: this.createStreamCallbacks('AI 酒馆正在裁定你的行动，文字会实时出现。'),
    });
    this.store.state.session.chapter += 1;
    this.store.state.session.scene = next.scene;
    this.store.state.session.summary = next.summary;
    this.store.state.session.options = next.options || [];
    this.store.appendLog({ type: 'story.freeform', text });
    await this.say(next.summary);
  }

  async handleTheme(themeMode, options = {}) {
    const labelMap = {
      auto: '默认自动模式',
      dark: '深色模式',
      light: '浅色模式',
    };
    const nextMode = ['auto', 'dark', 'light'].includes(themeMode) ? themeMode : 'auto';
    this.store.state.display.themeMode = nextMode;
    this.store.state.display.themeChangedAt = new Date().toISOString();
    this.store.state.display.themeChangedBy = options.keepInteraction ? 'voice-while-busy' : 'voice';
    this.store.appendLog({
      type: 'display.theme',
      text: `显示切换为${labelMap[nextMode]}`,
    });
    this.publish();
    await this.say(`显示已切换为${labelMap[nextMode]}。`);
  }
}
