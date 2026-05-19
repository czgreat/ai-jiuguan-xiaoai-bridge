# 使用和 API 示例

**语言：** [English](USAGE_EXAMPLES.md) | 中文

## 健康检查

```bash
curl http://localhost:29121/api/health
```

## 发送语音命令

```bash
curl -X POST http://localhost:29121/api/voice \
  -H "Content-Type: application/json" \
  -d '{"text":"小爱同学，酒馆，开始跑团","source":"manual-test"}'
```

## 读取当前状态

```bash
curl http://localhost:29121/api/state
```

issue 和截图里只使用合成数据或公开演示数据。
