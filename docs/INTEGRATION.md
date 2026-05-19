# Integration Guide

**Language:** English | [中文](INTEGRATION.zh-CN.md)

## SillyTavern

Set these values in `.env`:

```bash
AI_TAVERN_BASE_URL=http://localhost:8000
AI_TAVERN_HANDLE=
AI_TAVERN_PASSWORD=
AI_TAVERN_MODE=auto
AI_TAVERN_CHAT_SOURCE=openai
AI_TAVERN_MODEL=
AI_TAVERN_HEADERS_JSON=
```

If SillyTavern is unavailable or login fails, the bridge can fall back to the built-in mock narrator.

## OpenAI-Compatible Model Endpoint

```bash
NEWAPI_BASE_URL=http://localhost:8000/v1
NEWAPI_TOKEN=
NEWAPI_MODEL=gpt-5.5
```

Use your own endpoint and key. Do not commit real tokens.

## XiaoAi Input

The optional `services/xiaoai-ingress` service can poll a XiaoAi-compatible source and forward matching text to:

```text
POST /api/voice
```

Expected public-safe test payload:

```json
{
  "text": "小爱同学，酒馆，开始跑团",
  "source": "manual-test"
}
```

## XiaoAi Speaker Output

The optional `services/xiaoai-speaker` service exposes:

- `GET /health`
- `POST /speak`

Keep Xiaomi credentials and device IDs in `.env` or private runtime files only.
