import crypto from 'node:crypto';

const COOKIE_NAME = 'jiuguan_admin';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

function parseCookies(header = '') {
  return Object.fromEntries(
    String(header)
      .split(';')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const [key, ...value] = item.split('=');
        return [decodeURIComponent(key), decodeURIComponent(value.join('='))];
      })
  );
}

function makeCookie(token, options = {}) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token || '')}`,
    'Path=/',
    'SameSite=Lax',
    'HttpOnly',
  ];
  if (options.clear) {
    parts.push('Max-Age=0');
  } else {
    parts.push(`Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
  }
  return parts.join('; ');
}

export class AdminAuth {
  constructor(runtimeConfig) {
    this.runtimeConfig = runtimeConfig;
    this.sessions = new Map();
  }

  isEnabled() {
    return !!this.runtimeConfig.getAuthConfig()?.enabled;
  }

  getSession(req) {
    if (!this.isEnabled()) {
      return { username: 'auth-disabled', bypass: true };
    }

    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (!token) return null;

    const session = this.sessions.get(token);
    if (!session || session.expiresAt < Date.now()) {
      this.sessions.delete(token);
      return null;
    }

    session.expiresAt = Date.now() + SESSION_TTL_MS;
    return session;
  }

  login(username, password) {
    if (!this.runtimeConfig.verifyAdmin(username, password)) {
      return null;
    }

    const token = crypto.randomBytes(32).toString('hex');
    const session = {
      username: String(username || this.runtimeConfig.getAuthConfig()?.username || 'admin'),
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.sessions.set(token, session);
    return { token, session };
  }

  logout(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (token) {
      this.sessions.delete(token);
    }
  }

  setCookie(res, token) {
    res.setHeader('Set-Cookie', makeCookie(token));
  }

  clearCookie(res) {
    res.setHeader('Set-Cookie', makeCookie('', { clear: true }));
  }
}
