# Deployment Guide

**Language:** English | [中文](DEPLOYMENT.zh-CN.md)

## Local Development

```bash
npm install
cp .env.example .env
npm start
```

Open `http://localhost:29121/` for the admin UI and `http://localhost:29121/display` for the projector HUD.

## Docker

```bash
cp .env.example .env
cp docker-compose.example.yml docker-compose.yml
docker compose up --build
```

Review all `.env` values before enabling XiaoAi ingress/speaker services.

## Manual Service Setup

1. Install Node.js 20 or newer.
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env`.
4. Replace admin, model, Tavern, and XiaoAi placeholder values.
5. Start with `npm start`.
6. Put the service behind HTTPS and stronger auth before exposing it beyond a trusted LAN.

## Android Shell

Install Java 17 and Android SDK, then run:

```bash
bash scripts/android-gradle-build.sh :app:assembleDebug
```

For a real device, override the display URL:

```bash
cd android-shell
./gradlew :app:assembleDebug -PdisplayUrl=http://YOUR_HOST:29121/display
```

## Production Checklist

- Replace `ADMIN_PASSWORD`.
- Keep `.env`, runtime state, model tokens, Xiaomi credentials, Tavern credentials, cookies, logs, and generated APKs outside Git.
- Enable rate limits and stronger auth if reachable from other devices.
- Back up `runtime/` if you want to preserve session state.
