import fs from 'node:fs';
import path from 'node:path';

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

function toBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function parseJson(value, fallback) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export const config = {
  app: {
    host: process.env.APP_HOST || '0.0.0.0',
    port: Number(process.env.APP_PORT || 29121),
  },
  trigger: {
    wakeWords: ['小爱同学', '小爱'],
    prefix: '酒馆',
  },
  tavern: {
    baseUrl: process.env.AI_TAVERN_BASE_URL || 'http://127.0.0.1:23552',
    handle: process.env.AI_TAVERN_HANDLE || '',
    password: process.env.AI_TAVERN_PASSWORD || '',
    mode: process.env.AI_TAVERN_MODE || 'auto',
    chatSource: process.env.AI_TAVERN_CHAT_SOURCE || 'openai',
    model: process.env.AI_TAVERN_MODEL || '',
    headers: parseJson(process.env.AI_TAVERN_HEADERS_JSON, {}),
  },
  speaker: {
    did: process.env.SPEAKER_DID || '',
    useXiaoi: toBoolean(process.env.SPEAKER_USE_XIAOI, false),
    serviceUrl: process.env.SPEAKER_SERVICE_URL || '',
  },
  runtime: {
    configDir: process.env.RUNTIME_CONFIG_DIR || 'runtime/config',
    sessionStatePath: process.env.SESSION_STATE_PATH || 'runtime/session-state.json',
  },
};
