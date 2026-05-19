import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const SPEAKER_LABELS = {
  OH2P: '小米智能音箱 Pro',
  OH2: '小米智能音箱',
  LX06: '小爱音箱 Pro',
  L17A: 'Xiaomi Sound Pro',
};

export class SpeakerClient {
  constructor(config) {
    this.config = config;
  }

  updateConfig(config) {
    this.config = config;
  }

  get status() {
    return {
      mode: this.config.serviceUrl ? 'service' : this.config.useXiaoi ? 'xiaoi' : 'simulated',
      available: false,
      did: this.config.did || '',
      hardware: '',
      name: this.config.did ? `已配置目标设备 ${this.config.did}` : '未绑定设备',
      source: this.config.did ? '来自本地配置' : '',
    };
  }

  async probe() {
    if (this.config.serviceUrl) {
      try {
        const response = await fetch(`${this.config.serviceUrl}/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) {
        return {
          mode: 'service',
          available: false,
          reason: `health ${response.status}`,
          did: this.config.did || '',
          hardware: '',
          name: this.config.did ? `已配置目标设备 ${this.config.did}` : '未绑定设备',
          source: this.config.did ? '来自本地配置' : '',
        };
      }
      const data = await response.json();
      const hardware = String(data.hardware || '').trim();
      const detectedName = String(data.name || '').trim();
      return {
        mode: 'service',
        available: !!data.ok,
        reason: data.reason || '',
        did: String(data.did || this.config.did || '').trim(),
        hardware,
        name: detectedName || SPEAKER_LABELS[hardware] || hardware || '已连接音箱',
        source: String(data.source || '').trim(),
      };
    } catch (error) {
      return {
        mode: 'service',
        available: false,
        reason: error.message,
        did: this.config.did || '',
        hardware: '',
        name: this.config.did ? `已配置目标设备 ${this.config.did}` : '未绑定设备',
        source: this.config.did ? '来自本地配置' : '',
      };
    }
  }

  if (!this.config.useXiaoi) {
      return {
        mode: 'simulated',
        available: false,
        reason: 'SPEAKER_USE_XIAOI disabled',
        did: '',
        hardware: '',
        name: '未绑定设备',
        source: '',
      };
    }

    try {
      await execFileAsync('xiaoi', ['help'], {
        timeout: 4000,
        maxBuffer: 1024 * 256,
      });
      return {
        mode: 'xiaoi',
        available: true,
        reason: '',
        did: this.config.did || '',
        hardware: '',
        name: this.config.did ? `已配置目标设备 ${this.config.did}` : 'xiaoi CLI 已就绪',
        source: this.config.did ? '来自本地配置' : '',
      };
    } catch (error) {
      return {
        mode: 'xiaoi',
        available: false,
        reason: error.message,
        did: this.config.did || '',
        hardware: '',
        name: this.config.did ? `已配置目标设备 ${this.config.did}` : '未绑定设备',
        source: this.config.did ? '来自本地配置' : '',
      };
    }
  }

  async speak(text) {
    if (this.config.serviceUrl) {
      const response = await fetch(`${this.config.serviceUrl}/speak`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          did: this.config.did || '',
        }),
        signal: AbortSignal.timeout(10000),
      });

      const body = await response.text();
      if (!response.ok) {
        throw new Error(`speaker service failed: ${response.status} ${body}`);
      }

      return {
        ok: true,
        simulated: false,
        text,
        stdout: body,
        stderr: '',
      };
    }

    if (!this.config.useXiaoi) {
      return {
        ok: true,
        simulated: true,
        text,
      };
    }

    const args = ['tts', text];
    if (this.config.did) {
      args.push('--did', this.config.did);
    }

    const result = await execFileAsync('xiaoi', args, {
      timeout: 8000,
      maxBuffer: 1024 * 256,
    });

    return {
      ok: true,
      simulated: false,
      text,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }
}
