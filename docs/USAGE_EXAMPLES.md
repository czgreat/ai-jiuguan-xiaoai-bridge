# Usage and API Examples

**Language:** English | [中文](USAGE_EXAMPLES.zh-CN.md)

## Health

```bash
curl http://localhost:29121/api/health
```

## Send a Voice Command

```bash
curl -X POST http://localhost:29121/api/voice \
  -H "Content-Type: application/json" \
  -d '{"text":"小爱同学，酒馆，开始跑团","source":"manual-test"}'
```

## Read Current State

```bash
curl http://localhost:29121/api/state
```

Use synthetic or public demo data in issues and screenshots.
