# AI JiuGuan XiaoAi Bridge

[![CI](https://github.com/czgreat/ai-jiuguan-xiaoai-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/czgreat/ai-jiuguan-xiaoai-bridge/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Language:** English | [中文](README.zh-CN.md)

Local bridge between SillyTavern-style RPG narration, XiaoAi voice input/output, and a projector-friendly display.

## Overview

AI JiuGuan XiaoAi Bridge is a local orchestration service for voice-driven tabletop RPG sessions. It accepts XiaoAi-style voice commands, routes them to a SillyTavern-compatible RPG narrator or a built-in mock narrator, streams state to a large-screen HUD, and optionally speaks the response through a XiaoAi-compatible speaker service.

The public release keeps the reusable bridge, browser UI, display HUD, XiaoAi ingress/speaker service skeletons, and Android WebView shell. It excludes private runtime state, account credentials, generated APKs, internal host paths, and deployment-specific handoff notes.

## Key Features

- Node.js + Express bridge with WebSocket state broadcast.
- Voice command parsing for start, advance, dice rolls, option selection, undo, and repeat.
- Projector/TV-friendly `/display` HUD with remote-control keyboard behavior.
- OpenAI-compatible model client with streaming support.
- SillyTavern-compatible login/context adapter with mock narrator fallback.
- Optional XiaoAi ingress and speaker microservices.
- Android WebView shell for loading the display page on TV/projector devices.
- Runtime configuration UI with local admin protection.

## Who This Is For

- Self-hosters building private voice-driven RPG experiences.
- SillyTavern users who want a lightweight external bridge rather than modifying Tavern itself.
- Developers experimenting with XiaoAi voice input/output and large-screen RPG display workflows.

## Not For

- Public internet deployment without adding stronger authentication and rate limiting.
- Committing Xiaomi, SillyTavern, model API, or session credentials.
- Bypassing platform terms for voice assistants or content providers.

## Quick Start

```bash
npm install
cp .env.example .env
npm start
```

Open:

- Admin UI: `http://localhost:29121/`
- Display HUD: `http://localhost:29121/display`
- Health: `http://localhost:29121/api/health`

## Docker

```bash
cp .env.example .env
cp docker-compose.example.yml docker-compose.yml
docker compose up --build
```

## Configuration

Start from `.env.example`. Replace all placeholder values before real use:

- `ADMIN_USER`, `ADMIN_PASSWORD` for the local admin UI.
- `NEWAPI_BASE_URL`, `NEWAPI_TOKEN`, `NEWAPI_MODEL` for an OpenAI-compatible model endpoint.
- `AI_TAVERN_BASE_URL`, `AI_TAVERN_HANDLE`, `AI_TAVERN_PASSWORD` for SillyTavern integration.
- `SPEAKER_*`, `MI_*`, and `XIAOAI_*` for XiaoAi ingress/speaker integrations.
- `DISPLAY_URL` when building the Android shell for a real device.

## Validation

```bash
npm ci
find src public services -name '*.js' -print0 | xargs -0 -n1 node --check
```

Android shell syntax/build validation requires a local Android SDK and Java 17:

```bash
bash scripts/android-gradle-build.sh :app:assembleDebug
```

## Repository Layout

| Path | Purpose |
|---|---|
| `src/` | Main bridge server, orchestration, clients, runtime config |
| `public/` | Admin UI, login page, display HUD |
| `services/xiaoai-ingress/` | Optional XiaoAi polling/ingress service |
| `services/xiaoai-speaker/` | Optional XiaoAi speaker output service |
| `android-shell/` | Android WebView shell for projector/TV usage |
| `runtime/config/runtime.example.json` | Public-safe runtime config example |

## Documentation

| Topic | English | Chinese |
|---|---|---|
| Deployment | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | [docs/DEPLOYMENT.zh-CN.md](docs/DEPLOYMENT.zh-CN.md) |
| Integration | [docs/INTEGRATION.md](docs/INTEGRATION.md) | [docs/INTEGRATION.zh-CN.md](docs/INTEGRATION.zh-CN.md) |
| Usage/API examples | [docs/USAGE_EXAMPLES.md](docs/USAGE_EXAMPLES.md) | [docs/USAGE_EXAMPLES.zh-CN.md](docs/USAGE_EXAMPLES.zh-CN.md) |
| Screenshots | [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) | [docs/SCREENSHOTS.zh-CN.md](docs/SCREENSHOTS.zh-CN.md) |
| AI handoff | [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) | [docs/AI_HANDOFF.zh-CN.md](docs/AI_HANDOFF.zh-CN.md) |
| Roadmap | [docs/ROADMAP.md](docs/ROADMAP.md) | [docs/ROADMAP.zh-CN.md](docs/ROADMAP.zh-CN.md) |
| Changelog | [CHANGELOG.md](CHANGELOG.md) | [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md) |

## AI-Assisted Development

This public release was prepared with Codex using GPT-5.4 and GPT-5.5 assistance. The source code, docs, and public-release cleanup were reviewed for public sharing, but this is a community project and not an official OpenAI product.

## Privacy and Secrets

Do not commit real `.env` files, runtime state, model tokens, Xiaomi credentials, SillyTavern credentials, cookies, sessions, local network addresses, generated APKs, logs, or private RPG content.

## License

MIT
