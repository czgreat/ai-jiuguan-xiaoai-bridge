import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { WebSocketServer } from 'ws';

import { config } from './config.js';
import { Store } from './core/store.js';
import { TavernClient } from './services/tavern-client.js';
import { SpeakerClient } from './services/speaker-client.js';
import { ModelClient } from './services/model-client.js';
import { RuntimeConfig } from './services/runtime-config.js';
import { AdminAuth } from './services/admin-auth.js';
import { Orchestrator } from './core/orchestrator.js';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const publicDir = path.resolve(process.cwd(), 'public');

const store = new Store({ persistencePath: config.runtime.sessionStatePath });
const modelClient = new ModelClient();
const runtimeConfig = new RuntimeConfig(config);
runtimeConfig.applyTo(config);
const adminAuth = new AdminAuth(runtimeConfig);
const tavern = new TavernClient(config.tavern, { runtimeConfig, modelClient });
const speaker = new SpeakerClient(config.speaker);

function publish() {
  store.schedulePersist();
  const state = JSON.stringify({
    type: 'state',
    payload: store.getState(),
  });

  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(state);
    }
  }
}

async function refreshAndPublish() {
  await orchestrator.refreshConnectivity();
  publish();
}

function applyRuntimeConfig() {
  runtimeConfig.applyTo(config);
  tavern.updateConfig(config.tavern);
  speaker.updateConfig(config.speaker);
}

const orchestrator = new Orchestrator({
  store,
  tavern,
  speaker,
  config,
  publish,
});

await orchestrator.bootstrap();

app.use(express.json({ limit: '1mb' }));

function requireAdminApi(req, res, next) {
  const session = adminAuth.getSession(req);
  if (!session) {
    return res.status(401).json({
      ok: false,
      message: '请先登录后台',
    });
  }
  req.adminSession = session;
  return next();
}

function requireAdminPage(req, res, next) {
  const session = adminAuth.getSession(req);
  if (!session) {
    return res.redirect('/login');
  }
  req.adminSession = session;
  return next();
}

app.get('/login', (_req, res) => {
  res.sendFile(path.join(publicDir, 'login.html'));
});

app.post('/api/auth/login', (req, res) => {
  const result = adminAuth.login(req.body?.username, req.body?.password);
  if (!result) {
    return res.status(401).json({
      ok: false,
      message: '登录失败',
    });
  }

  adminAuth.setCookie(res, result.token);
  return res.json({
    ok: true,
    message: '登录成功',
    user: {
      username: result.session.username,
    },
  });
});

app.post('/api/auth/logout', (req, res) => {
  adminAuth.logout(req);
  adminAuth.clearCookie(res);
  res.json({
    ok: true,
    message: '已退出登录',
  });
});

app.get('/api/auth/me', (req, res) => {
  const session = adminAuth.getSession(req);
  res.json({
    ok: true,
    authEnabled: adminAuth.isEnabled(),
    authenticated: !!session,
    user: session ? { username: session.username } : null,
  });
});

app.get('/', requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.get('/app.js', requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, 'app.js'));
});

app.use(express.static(publicDir, { index: false }));

app.get('/api/health', async (_req, res) => {
  await refreshAndPublish();
  const state = store.getState();
  res.json({
    ok: true,
    app: config.app,
    trigger: config.trigger,
    runtime: {
      modelProfile: runtimeConfig.getActiveModelProfile()
        ? {
            id: runtimeConfig.getActiveModelProfile().id,
            name: runtimeConfig.getActiveModelProfile().name,
            model: runtimeConfig.getActiveModelProfile().model,
            baseUrl: runtimeConfig.getActiveModelProfile().baseUrl,
          }
        : null,
      tavernProfile: runtimeConfig.getActiveTavernProfile()
        ? {
            id: runtimeConfig.getActiveTavernProfile().id,
            name: runtimeConfig.getActiveTavernProfile().name,
            baseUrl: runtimeConfig.getActiveTavernProfile().baseUrl,
          }
        : null,
    },
    tavern: state.connectivity.tavern,
    speaker: state.connectivity.speaker,
  });
});

app.get('/api/state', async (_req, res) => {
  await orchestrator.refreshConnectivity();
  res.json(store.getState());
});

app.use('/api/admin', requireAdminApi);

app.get('/api/admin/config', (_req, res) => {
  res.json({
    ok: true,
    config: runtimeConfig.getSanitized(),
  });
});

app.get('/api/admin/config/export', (_req, res) => {
  const filename = `jiuguan-runtime-${new Date().toISOString().slice(0, 10)}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`${JSON.stringify(runtimeConfig.getRaw(), null, 2)}\n`);
});

app.post('/api/admin/config/import', async (req, res) => {
  try {
    const saved = runtimeConfig.save(req.body || {});
    applyRuntimeConfig();
    await refreshAndPublish();
    res.json({
      ok: true,
      message: '导入成功',
      config: saved,
    });
  } catch (error) {
    res.status(400).json({
      ok: false,
      message: '导入失败',
      error: error.message,
    });
  }
});

app.post('/api/admin/config', async (req, res) => {
  try {
    const saved = runtimeConfig.save(req.body || {});
    applyRuntimeConfig();
    await refreshAndPublish();
    res.json({
      ok: true,
      message: '保存成功',
      config: saved,
    });
  } catch (error) {
    res.status(400).json({
      ok: false,
      message: '保存失败',
      error: error.message,
    });
  }
});

app.post('/api/admin/active', async (req, res) => {
  try {
    const next = runtimeConfig.data;
    next.active = {
      ...next.active,
      ...(req.body || {}),
    };
    const saved = runtimeConfig.save(next);
    applyRuntimeConfig();
    await refreshAndPublish();
    res.json({
      ok: true,
      message: '修改成功',
      config: saved,
    });
  } catch (error) {
    res.status(400).json({
      ok: false,
      message: '修改失败',
      error: error.message,
    });
  }
});

app.get('/api/admin/model-profiles/:id/models', async (req, res) => {
  try {
    const profile = runtimeConfig.data.modelProfiles.find((item) => item.id === req.params.id);
    if (!profile) {
      return res.status(404).json({ ok: false, message: '模型配置不存在' });
    }
    const models = await modelClient.listModels(profile);
    return res.json({
      ok: true,
      message: '测试正常',
      models,
    });
  } catch (error) {
    return res.status(400).json({
      ok: false,
      message: '测试失败',
      error: error.message,
    });
  }
});

app.get('/api/admin/tavern-assets', async (_req, res) => {
  try {
    const assets = await tavern.listAssets();
    res.json({
      ok: true,
      message: '同步成功',
      assets,
    });
  } catch (error) {
    res.status(400).json({
      ok: false,
      message: '同步失败',
      error: error.message,
    });
  }
});

app.post('/api/admin/test-model', async (req, res) => {
  try {
    const profileId = req.body?.profileId || runtimeConfig.data.active.modelProfileId;
    const profile = runtimeConfig.data.modelProfiles.find((item) => item.id === profileId);
    if (!profile) {
      return res.status(404).json({ ok: false, message: '模型配置不存在' });
    }
    const result = await modelClient.test(profile);
    return res.json({
      ok: true,
      message: result.modelFound ? '测试正常' : '测试正常，但当前模型不在模型列表中',
      result,
    });
  } catch (error) {
    return res.status(400).json({
      ok: false,
      message: '测试失败',
      error: error.message,
    });
  }
});

app.post('/api/admin/test-tavern', async (_req, res) => {
  try {
    const result = await tavern.probe();
    res.json({
      ok: result.reachable,
      message: result.reachable ? '测试正常' : '测试失败',
      result,
    });
  } catch (error) {
    res.status(400).json({
      ok: false,
      message: '测试失败',
      error: error.message,
    });
  }
});

app.post('/api/admin/test-speaker', async (req, res) => {
  try {
    const result = await speaker.probe();
    if (req.body?.speak) {
      await speaker.speak(req.body.text || '酒馆桥播报测试正常。');
    }
    res.json({
      ok: result.available,
      message: result.available ? '测试正常' : '测试失败',
      result,
    });
  } catch (error) {
    res.status(400).json({
      ok: false,
      message: '测试失败',
      error: error.message,
    });
  }
});

app.post('/api/voice', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) {
    return res.status(400).json({ ok: false, error: 'text is required' });
  }

  try {
    const state = await orchestrator.processVoiceInput(text, req.body?.source || 'http');
    return res.json({ ok: true, state });
  } catch (error) {
    store.appendLog({ type: 'voice.error', text: error.message });
    publish();
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/session/reset', requireAdminApi, (_req, res) => {
  store.reset();
  publish();
  res.json({ ok: true, state: store.getState() });
});

app.get('/display', (_req, res) => {
  res.sendFile(path.resolve(process.cwd(), 'public/display.html'));
});

wss.on('connection', async (socket) => {
  try {
    await orchestrator.refreshConnectivity();
  } catch (error) {
    store.appendLog({ type: 'connectivity.error', text: error.message });
  }

  if (socket.readyState === 1) {
    socket.send(
      JSON.stringify({
        type: 'state',
        payload: store.getState(),
      })
    );
  }
});

server.listen(config.app.port, config.app.host, () => {
  console.log(
    `[jiuguan] listening on http://${config.app.host}:${config.app.port} | tavern=${config.tavern.baseUrl}`
  );
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    store.persistNow();
    process.exit(0);
  });
}
