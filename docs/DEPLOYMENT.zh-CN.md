# 部署说明

**语言：** [English](DEPLOYMENT.md) | 中文

## 本地开发

```bash
npm install
cp .env.example .env
npm start
```

管理后台：`http://localhost:29121/`，投影显示端：`http://localhost:29121/display`。

## Docker

```bash
cp .env.example .env
cp docker-compose.example.yml docker-compose.yml
docker compose up --build
```

启用小爱 ingress/speaker 服务前，请先检查 `.env` 里的所有值。

## 手工服务部署

1. 安装 Node.js 20 或更新版本。
2. 执行 `npm ci` 安装依赖。
3. 复制 `.env.example` 为 `.env`。
4. 替换后台、模型、Tavern 和小爱相关占位值。
5. 执行 `npm start`。
6. 如果暴露到可信局域网以外，请先增加 HTTPS、更强鉴权和限速。

## Android 壳

安装 Java 17 和 Android SDK 后运行：

```bash
bash scripts/android-gradle-build.sh :app:assembleDebug
```

真实设备构建时覆盖显示端地址：

```bash
cd android-shell
./gradlew :app:assembleDebug -PdisplayUrl=http://你的主机:29121/display
```

## 生产检查清单

- 替换 `ADMIN_PASSWORD`。
- `.env`、运行状态、模型 token、小米凭据、Tavern 凭据、cookies、日志和生成 APK 不要进 Git。
- 服务可被其他设备访问前，增加限速和更强鉴权。
- 如需保留跑团状态，请备份 `runtime/`。
