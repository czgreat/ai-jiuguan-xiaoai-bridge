# 集成说明

**语言：** [English](INTEGRATION.md) | 中文

## SillyTavern

在 `.env` 中设置：

```bash
AI_TAVERN_BASE_URL=http://localhost:8000
AI_TAVERN_HANDLE=
AI_TAVERN_PASSWORD=
AI_TAVERN_MODE=auto
AI_TAVERN_CHAT_SOURCE=openai
AI_TAVERN_MODEL=
AI_TAVERN_HEADERS_JSON=
```

如果 SillyTavern 不可达或登录失败，主桥可以回退到内置 mock narrator。

## OpenAI-Compatible 模型接口

```bash
NEWAPI_BASE_URL=http://localhost:8000/v1
NEWAPI_TOKEN=
NEWAPI_MODEL=gpt-5.5
```

请使用你自己的 endpoint 和 key，不要提交真实 token。

## 小爱输入

可选的 `services/xiaoai-ingress` 服务可以轮询小爱兼容来源，并把匹配文本转发到：

```text
POST /api/voice
```

公开安全的测试 payload：

```json
{
  "text": "小爱同学，酒馆，开始跑团",
  "source": "manual-test"
}
```

## 小爱播报输出

可选的 `services/xiaoai-speaker` 服务暴露：

- `GET /health`
- `POST /speak`

小米账号和设备 ID 只放在 `.env` 或私有 runtime 文件里。
