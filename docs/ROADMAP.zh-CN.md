# 路线图

**语言：** [English](ROADMAP.md) | 中文

## 已经足够使用

- 本地主桥服务。
- 投影/电视显示端 HUD。
- SillyTavern 适配和 mock 回退。
- OpenAI-compatible 模型流式路径。
- 可选小爱 ingress/speaker 服务骨架。
- Android WebView 壳。

## 需要本地补全

- 真实模型 endpoint 和 key。
- 如果启用鉴权，需要真实 SillyTavern 地址和账号。
- 如果启用语音输入/输出，需要小爱账号和设备配置。
- 暴露到更大局域网或互联网前，补强鉴权和限速。
- 使用公开安全数据补截图或演示录屏。

## 建议改进

- 增加自动化测试。
- 增加 Docker healthcheck。
- 增加 WebSocket 集成测试。
- 增加首次运行设置向导。
- 补 release APK 构建说明，但不要提交生成二进制。
