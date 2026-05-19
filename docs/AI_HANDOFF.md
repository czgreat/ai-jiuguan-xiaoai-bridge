# AI Handoff Guide

**Language:** English | [中文](AI_HANDOFF.zh-CN.md)

When handing this repository to an AI coding assistant:

1. Read `README.md`, `docs/DEPLOYMENT.md`, and `docs/INTEGRATION.md`.
2. Keep changes small and public-safe.
3. Do not add real `.env` values, tokens, Xiaomi credentials, Tavern credentials, runtime state, local IP addresses, or APK artifacts.
4. Update English and Chinese docs together.
5. Run the documented validation commands or explain why they were skipped.

Good first tasks:

- Add tests for command parsing and dice behavior.
- Split large UI/server modules if they become difficult to review.
- Add public-safe screenshots with synthetic data.
- Add more adapter examples for non-XiaoAi voice sources.
