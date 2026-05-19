import json
import os
import random
import string
from pathlib import Path

from aiohttp import web, ClientSession, ClientTimeout
from miservice import MiAccount, MiIOService, MiNAService, miio_command


def env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def log(message: str) -> None:
    print(f"[xiaoai-speaker] {message}", flush=True)


TTS_COMMAND = {
    "OH2P": "7-3",
    "OH2": "5-3",
    "LX06": "5-1",
    "S12": "5-1",
    "L15A": "7-3",
    "LX5A": "5-1",
    "LX05": "5-1",
    "X10A": "7-3",
    "L17A": "7-3",
    "L06A": "5-1",
    "LX01": "5-1",
    "L05B": "5-3",
    "L05C": "5-3",
    "L09A": "3-1",
}

MINA_FIRST_HARDWARE = {
    "OH2P",
}


class XiaoAiSpeakerService:
    def __init__(self) -> None:
        self.mi_user = env("MI_USER")
        self.mi_pass = env("MI_PASS")
        self.mi_did = env("MI_DID")
        self.mi_hardware = env("MI_HARDWARE", "OH2P")
        self.auth_json_path = Path(env("XIAOAI_AUTH_JSON_PATH", "/data/auth.json"))
        self.setting_json_path = Path(env("XIAOAI_SETTING_JSON_PATH", "/data/setting.json"))
        self.token_path = Path(env("MI_TOKEN_PATH", "/data/.mi.token"))
        self.listen_host = env("SPEAKER_HOST", "0.0.0.0")
        self.listen_port = int(env("SPEAKER_PORT", "29122"))
        self.xiaomusic_base_url = env("XIAOMUSIC_BASE_URL")

        self.account = None
        self.mina_service = None
        self.miio_service = None
        self.device_id = ""
        self.did = ""
        self.hardware = self.mi_hardware
        self.name = ""
        self.source = ""

    def load_auth_json(self):
        if not self.auth_json_path.exists():
            return {}
        return json.loads(self.auth_json_path.read_text(encoding="utf-8"))

    def load_auth_token(self):
        if self.token_path.exists():
            try:
                data = json.loads(self.token_path.read_text(encoding="utf-8"))
                if data.get("userId") and data.get("micoapi"):
                    return data
            except Exception:
                pass
        if not self.auth_json_path.exists():
            return None
        data = json.loads(self.auth_json_path.read_text(encoding="utf-8"))
        required = ("passToken", "userId", "deviceId")
        if not all(data.get(key) for key in required):
            return None
        return {
            "passToken": data["passToken"],
            "userId": data["userId"],
            "deviceId": data["deviceId"],
        }

    def load_device_from_setting(self):
        if not self.setting_json_path.exists():
            return None
        data = json.loads(self.setting_json_path.read_text(encoding="utf-8"))
        devices = data.get("devices") or {}
        if self.mi_did and self.mi_did in devices:
            item = devices[self.mi_did]
            return self.mi_did, item
        for did, item in devices.items():
            if (item.get("hardware") or "").strip() == self.mi_hardware:
                return did, item
        return None

    async def ensure_ready(self):
        if self.miio_service and self.mina_service and self.did:
            return

        timeout = ClientTimeout(total=20)
        session = ClientSession(timeout=timeout)
        account = MiAccount(session, self.mi_user, self.mi_pass, str(self.token_path))
        token = self.load_auth_token()
        if token:
            account.token = token
        if not (token and token.get("micoapi")):
            await account.login("micoapi")
        self.account = account
        self.mina_service = MiNAService(account)
        self.miio_service = MiIOService(account)

        device_from_setting = self.load_device_from_setting()
        if device_from_setting:
            did, item = device_from_setting
            self.did = did
            self.device_id = str(item.get("device_id") or item.get("deviceID") or "").strip()
            self.hardware = str(item.get("hardware") or self.mi_hardware).strip()
            self.name = str(item.get("name") or item.get("alias") or did).strip()
            self.source = "历史 xiaomusic 配置"
        else:
            hardware_data = await self.mina_service.device_list()
            for item in hardware_data:
                current_did = str(item.get("miotDID", "")).strip()
                current_hardware = str(item.get("hardware", "")).strip()
                if self.mi_did and current_did == self.mi_did:
                    self.did = current_did
                    self.device_id = str(item.get("deviceID", "")).strip()
                    self.hardware = current_hardware
                    self.name = str(item.get("alias") or item.get("name") or current_did).strip()
                    self.source = "小米账号在线设备列表"
                    break
                if not self.mi_did and current_hardware == self.mi_hardware:
                    self.did = current_did
                    self.device_id = str(item.get("deviceID", "")).strip()
                    self.hardware = current_hardware
                    self.name = str(item.get("alias") or item.get("name") or current_did).strip()
                    self.source = "小米账号在线设备列表"
                    break

        if not self.did or not self.device_id:
            raise RuntimeError("Cannot resolve target speaker device")

        log(f"ready did={self.did} hardware={self.hardware} device_id={self.device_id}")

    async def raw_mina_text_to_speech(self, text: str):
        auth = self.load_auth_json()
        user_id = auth.get("userId")
        service_token = auth.get("serviceToken")
        user_agent = auth.get(
            "ua",
            "MiHome/6.0.103 (com.xiaomi.mihome; build:6.0.103.1; iOS 14.4.0) "
            "Alamofire/6.0.103 MICO/iOSApp/appStore/6.0.103",
        )
        if not user_id or not service_token:
            raise RuntimeError("auth.json missing userId/serviceToken for raw micoapi")

        request_id = "app_ios_" + "".join(
            random.choice(string.ascii_letters + string.digits) for _ in range(30)
        )
        payload = {
            "deviceId": self.device_id,
            "message": json.dumps({"text": text}, ensure_ascii=False),
            "method": "text_to_speech",
            "path": "mibrain",
            "requestId": request_id,
        }
        cookies = {
            "userId": user_id,
            "serviceToken": service_token,
        }
        headers = {
            "User-Agent": user_agent,
        }
        timeout = ClientTimeout(total=20)
        async with ClientSession(timeout=timeout) as session:
            async with session.post(
                "https://api2.mina.mi.com/remote/ubus",
                data=payload,
                cookies=cookies,
                headers=headers,
            ) as response:
                data = await response.json(content_type=None)
                if response.status != 200 or data.get("code") != 0:
                    raise RuntimeError(f"raw ubus failed: status={response.status} body={data}")
                return data

    async def health(self, _request):
        try:
            await self.ensure_ready()
            return web.json_response(
                {
                    "ok": True,
                    "did": self.did,
                    "hardware": self.hardware,
                    "name": self.name,
                    "source": self.source,
                    "reason": "",
                }
            )
        except Exception as error:
            return web.json_response({"ok": False, "reason": str(error)}, status=500)

    async def xiaomusic_playtts(self, text: str, did: str):
        if not self.xiaomusic_base_url:
            raise RuntimeError("XIAOMUSIC_BASE_URL is empty")
        timeout = ClientTimeout(total=20)
        async with ClientSession(timeout=timeout) as session:
            async with session.get(
                f"{self.xiaomusic_base_url}/playtts",
                params={
                    "text": text,
                    "did": did,
                },
            ) as response:
                data = await response.json(content_type=None)
                if response.status != 200 or data.get("ret") != "OK":
                    raise RuntimeError(f"xiaomusic playtts failed: status={response.status} body={data}")
                return data

    async def speak(self, request):
        payload = await request.json()
        text = str(payload.get("text") or "").strip()
        did_override = str(payload.get("did") or "").strip()
        if not text:
            return web.json_response({"ok": False, "error": "text is required"}, status=400)

        await self.ensure_ready()
        did = did_override or self.did
        hardware = self.hardware
        command = TTS_COMMAND.get(hardware)

        if hardware in MINA_FIRST_HARDWARE:
            try:
                await self.mina_service.text_to_speech(self.device_id, text)
                return web.json_response(
                    {
                        "ok": True,
                        "mode": "mina-tts",
                        "did": did,
                        "hardware": hardware,
                        "text": text,
                    }
                )
            except Exception as error:
                log(f"mina tts failed, fallback chain continue: {error}")

        if command:
            text_for_command = text.replace(" ", ",")
            try:
                await miio_command(self.miio_service, did, f"{command} {text_for_command}")
                return web.json_response(
                    {
                        "ok": True,
                        "mode": "miio-command",
                        "command": command,
                        "did": did,
                        "hardware": hardware,
                        "text": text,
                    }
                )
            except Exception as error:
                log(f"miio command failed, fallback to mina tts: {error}")

        try:
            await self.raw_mina_text_to_speech(text)
        except Exception as error:
            log(f"raw mina tts failed, fallback to miservice mina: {error}")
            try:
                await self.mina_service.text_to_speech(self.device_id, text)
            except Exception as error2:
                if not self.xiaomusic_base_url:
                    raise
                log(f"miservice mina tts failed, fallback to xiaomusic: {error2}")
                await self.xiaomusic_playtts(text, did)

        return web.json_response(
            {
                "ok": True,
                "mode": "fallback-tts",
                "did": did,
                "hardware": hardware,
                "text": text,
            }
        )

    def app(self):
        app = web.Application()
        app.router.add_get("/health", self.health)
        app.router.add_post("/speak", self.speak)
        return app


def main():
    service = XiaoAiSpeakerService()
    web.run_app(service.app(), host=service.listen_host, port=service.listen_port)


if __name__ == "__main__":
    main()
