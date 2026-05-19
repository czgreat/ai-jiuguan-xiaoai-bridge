import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function makeBaseState() {
  return {
    session: {
      active: false,
      title: '未开始',
      chapter: 0,
      scene: '等待“酒馆，开始跑团”',
      summary: '系统已待命。',
      options: [],
      lastVoice: '',
      lastSpoken: '',
      pendingConfirmation: null,
      lastDice: null,
      undoDepth: 0,
    },
    interaction: {
      busy: false,
      stage: 'idle',
      message: '等待语音或遥控器指令',
      commandText: '',
      source: '',
      streamText: '',
      streamUpdatedAt: null,
      startedAt: null,
      updatedAt: null,
    },
    display: {
      themeMode: 'auto',
      themeChangedAt: null,
      themeChangedBy: 'system',
    },
    connectivity: {
      tavern: {
        mode: 'auto',
        reachable: false,
        lastCheckedAt: null,
        lastError: '',
      },
      speaker: {
        mode: 'simulated',
        available: false,
        lastError: '',
        did: '',
        hardware: '',
        name: '未绑定设备',
        source: '',
      },
    },
    log: [],
  };
}

function mergeDurableState(input = {}, restoredMessage = '') {
  const base = makeBaseState();
  const next = {
    ...base,
    session: {
      ...base.session,
      ...(input.session || {}),
    },
    display: {
      ...base.display,
      ...(input.display || {}),
    },
    log: Array.isArray(input.log) ? input.log.slice(0, 80) : [],
  };

  next.interaction = {
    ...base.interaction,
    message: restoredMessage || base.interaction.message,
    updatedAt: restoredMessage ? new Date().toISOString() : null,
  };
  return next;
}

function toDurablePayload(state, undoStack) {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    state: {
      session: state.session,
      display: state.display,
      log: state.log,
    },
    undoStack: undoStack.map((item) => ({
      session: item.session,
      display: item.display,
      log: item.log,
    })),
  };
}

export class Store {
  constructor({ persistencePath = '' } = {}) {
    this.persistencePath = persistencePath ? path.resolve(process.cwd(), persistencePath) : '';
    this.persistTimer = null;
    this.state = makeBaseState();
    this.undoStack = [];
    this.restore();
  }

  getState() {
    return structuredClone(this.state);
  }

  snapshot() {
    this.undoStack.push(mergeDurableState(this.state));
    if (this.undoStack.length > 30) {
      this.undoStack.shift();
    }
    this.state.session.undoDepth = this.undoStack.length;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.state = this.undoStack.pop();
    this.state.session.undoDepth = this.undoStack.length;
    return true;
  }

  reset() {
    this.state = makeBaseState();
    this.undoStack = [];
    this.persistNow();
  }

  appendLog(entry) {
    this.state.log.unshift({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      ...entry,
    });
    this.state.log = this.state.log.slice(0, 80);
  }

  restore() {
    if (!this.persistencePath || !fs.existsSync(this.persistencePath)) return;

    try {
      const payload = JSON.parse(fs.readFileSync(this.persistencePath, 'utf8'));
      const restoredMessage = payload?.state?.session?.active
        ? '已从持久化状态恢复上次跑团。'
        : '已从持久化状态恢复。';
      this.state = mergeDurableState(payload.state, restoredMessage);
      this.undoStack = Array.isArray(payload.undoStack)
        ? payload.undoStack.slice(-30).map((item) => mergeDurableState(item))
        : [];
      this.state.session.undoDepth = this.undoStack.length;
    } catch (error) {
      this.state = makeBaseState();
      this.undoStack = [];
      this.appendLog({
        type: 'state.restore.error',
        text: `持久化状态恢复失败：${error.message}`,
      });
    }
  }

  schedulePersist(delayMs = 250) {
    if (!this.persistencePath) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, delayMs);
  }

  persistNow() {
    if (!this.persistencePath) return;
    const payload = toDurablePayload(this.state, this.undoStack);
    fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
    const tmpPath = `${this.persistencePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`);
    fs.renameSync(tmpPath, this.persistencePath);
  }
}
