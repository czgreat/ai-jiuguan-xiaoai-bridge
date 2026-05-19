# AI 酒馆小爱接入桥

[![CI](https://github.com/czgreat/ai-jiuguan-xiaoai-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/czgreat/ai-jiuguan-xiaoai-bridge/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**语言：** [English](README.md) | 中文

把 SillyTavern 风格跑团叙事、小爱语音输入/输出和适合投影仪的大屏显示连接起来的本地桥服务。

## 概览

AI 酒馆小爱接入桥是一个面向语音跑团的本地编排服务。它接收“小爱同学，酒馆……”这类语音命令，转发给 SillyTavern 兼容的跑团叙事端或内置 mock narrator，把实时状态推送到大屏 HUD，并可选通过小爱兼容播报服务朗读结果。

公开版保留可复用的主桥、浏览器 UI、显示端 HUD、小爱 ingress/speaker 服务骨架和 Android WebView 壳。真实运行状态、账号凭据、生成 APK、内部路径和部署 handoff 已移除。

## 主要功能

- Node.js + Express 主桥，WebSocket 实时广播状态。
- 语音命令解析：开始、推进、骰子、选项、撤回、重说。
- 适合投影仪/电视的 `/display` HUD，支持遥控器方向键。
- OpenAI-compatible 模型客户端，支持流式输出。
- SillyTavern 兼容登录/上下文适配，失败时回退内置 mock narrator。
- 可选小爱 ingress 和 speaker 微服务。
- Android WebView 壳，用于电视/投影设备加载显示端。
- 带本地后台登录保护的运行时配置 UI。

## 适合谁

- 想搭建私有语音跑团体验的自托管用户。
- 希望不魔改 SillyTavern、而是通过外部桥接扩展的用户。
- 想实验小爱语音输入/输出和大屏跑团显示流程的开发者。

## 不适合

- 未补强鉴权和限速就公开暴露到互联网。
- 把小米、SillyTavern、模型 API 或会话凭据提交进 Git。
- 绕过语音助手或内容平台的使用条款。

## 快速开始

```bash
npm install
cp .env.example .env
npm start
```

打开：

- 管理后台：`http://localhost:29121/`
- 显示端：`http://localhost:29121/display`
- 健康检查：`http://localhost:29121/api/health`

## Docker

```bash
cp .env.example .env
cp docker-compose.example.yml docker-compose.yml
docker compose up --build
```

## 配置说明

从 `.env.example` 开始，真实使用前替换所有占位值：

- `ADMIN_USER`、`ADMIN_PASSWORD`：本地管理后台。
- `NEWAPI_BASE_URL`、`NEWAPI_TOKEN`、`NEWAPI_MODEL`：OpenAI-compatible 模型接口。
- `AI_TAVERN_BASE_URL`、`AI_TAVERN_HANDLE`、`AI_TAVERN_PASSWORD`：SillyTavern 集成。
- `SPEAKER_*`、`MI_*`、`XIAOAI_*`：小爱 ingress/speaker 集成。
- `DISPLAY_URL`：为真实 Android 设备构建 WebView 壳时设置。

## 验证命令

```bash
npm ci
find src public services -name '*.js' -print0 | xargs -0 -n1 node --check
```

Android 壳需要本机 Android SDK 和 Java 17：

```bash
bash scripts/android-gradle-build.sh :app:assembleDebug
```

## 仓库结构

| 路径 | 说明 |
|---|---|
| `src/` | 主桥服务、编排、客户端、运行时配置 |
| `public/` | 管理后台、登录页、显示端 HUD |
| `services/xiaoai-ingress/` | 可选小爱轮询/输入服务 |
| `services/xiaoai-speaker/` | 可选小爱播报服务 |
| `android-shell/` | 面向投影/电视的 Android WebView 壳 |
| `runtime/config/runtime.example.json` | 可公开的运行时配置示例 |

## 更多文档

| 主题 | 中文 | English |
|---|---|---|
| 部署 | [docs/DEPLOYMENT.zh-CN.md](docs/DEPLOYMENT.zh-CN.md) | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| 集成 | [docs/INTEGRATION.zh-CN.md](docs/INTEGRATION.zh-CN.md) | [docs/INTEGRATION.md](docs/INTEGRATION.md) |
| 使用/API 示例 | [docs/USAGE_EXAMPLES.zh-CN.md](docs/USAGE_EXAMPLES.zh-CN.md) | [docs/USAGE_EXAMPLES.md](docs/USAGE_EXAMPLES.md) |
| 截图 | [docs/SCREENSHOTS.zh-CN.md](docs/SCREENSHOTS.zh-CN.md) | [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) |
| AI 接手 | [docs/AI_HANDOFF.zh-CN.md](docs/AI_HANDOFF.zh-CN.md) | [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) |
| 路线图 | [docs/ROADMAP.zh-CN.md](docs/ROADMAP.zh-CN.md) | [docs/ROADMAP.md](docs/ROADMAP.md) |
| 更新日志 | [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md) | [CHANGELOG.md](CHANGELOG.md) |

## AI 辅助开发说明

这个公开版由 Codex 使用 GPT-5.4 和 GPT-5.5 辅助整理完成。源码、文档和公开前清理都经过面向公开分享的复核，但本项目是社区项目，不是 OpenAI 官方产品。

## 隐私和密钥

不要提交真实 `.env`、运行状态、模型 token、小米账号、SillyTavern 凭据、cookies、会话、本地网络地址、生成 APK、日志或私人跑团内容。

## License

MIT
