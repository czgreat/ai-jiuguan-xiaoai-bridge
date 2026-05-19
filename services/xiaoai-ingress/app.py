import asyncio
import json
import os
import time
from dataclasses import dataclass
from pathlib import Path

from aiohttp import ClientSession, ClientTimeout
from miservice import MiAccount, MiNAService

LATEST_ASK_API = (
    "https://userprofile.mina.mi.com/device_profile/v2/conversation"
    "?source=dialogu&hardware={hardware}&timestamp={timestamp}&limit=2"
)


def env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def log(message: str) -> None:
    print(f"[xiaoai-ingress] {message}", flush=True)


@dataclass
class DeviceInfo:
    did: str
    device_id: str
    hardware: str
    name: str


class XiaoAiIngressService:
    def __init__(self) -> None:
        self.bridge_url = env("BRIDGE_URL", "http://jiuguan-bridge:29121/api/voice")
        self.mi_user = env("MI_USER")
        self.mi_pass = env("MI_PASS")
        self.mi_did = env("MI_DID")
        self.mi_hardware = env("MI_HARDWARE", "OH2P")
        self.prefix_filter = env("XIAOAI_PREFIX_FILTER", "酒馆")
        self.poll_interval_sec = max(float(env("XIAOAI_POLL_INTERVAL_SEC", "2")), 1.0)
        self.token_path = Path(env("MI_TOKEN_PATH", "/data/.mi.token"))
        self.auth_json_path = Path(env("XIAOAI_AUTH_JSON_PATH", "/data/auth.json"))
        self.setting_json_path = Path(env("XIAOAI_SETTING_JSON_PATH", "/data/setting.json"))

        self.device_info: DeviceInfo | None = None
        self.last_timestamp = 0

    def load_auth_token(self):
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

    async def login(self) -> DeviceInfo:
        self.token_path.parent.mkdir(parents=True, exist_ok=True)
        async with ClientSession(timeout=ClientTimeout(total=20)) as session:
            account = MiAccount(session, self.mi_user, self.mi_pass, str(self.token_path))
            token = self.load_auth_token()
            if token:
                account.token = token
            await account.login("micoapi")
            mina = MiNAService(account)

            device_from_setting = self.load_device_from_setting()
            if device_from_setting:
                did, item = device_from_setting
                self.device_info = DeviceInfo(
                    did=did,
                    device_id=str(item.get("device_id") or item.get("deviceID") or "").strip(),
                    hardware=str(item.get("hardware") or self.mi_hardware).strip(),
                    name=str(item.get("name") or item.get("alias") or did).strip(),
                )
            else:
                hardware_data = await mina.device_list()

                for item in hardware_data:
                    current_did = str(item.get("miotDID", "")).strip()
                    current_hardware = str(item.get("hardware", "")).strip()
                    if self.mi_did and current_did == self.mi_did:
                        self.device_info = DeviceInfo(
                            did=current_did,
                            device_id=str(item.get("deviceID", "")).strip(),
                            hardware=current_hardware,
                            name=str(item.get("alias") or item.get("name") or current_did).strip(),
                        )
                        break
                    if not self.mi_did and current_hardware == self.mi_hardware:
                        self.device_info = DeviceInfo(
                            did=current_did,
                            device_id=str(item.get("deviceID", "")).strip(),
                            hardware=current_hardware,
                            name=str(item.get("alias") or item.get("name") or current_did).strip(),
                        )
                        break

        if not self.device_info:
            raise RuntimeError(
                f"Cannot find target device. MI_DID={self.mi_did or '-'} MI_HARDWARE={self.mi_hardware}"
            )

        log(
            f"login ok device={self.device_info.name} did={self.device_info.did} "
            f"hardware={self.device_info.hardware}"
        )
        return self.device_info

    def build_cookie_header(self, device_id: str) -> str:
        token_data = json.loads(self.token_path.read_text(encoding="utf-8"))
        user_id = token_data.get("userId")
        service_token = token_data.get("micoapi", [None, None])[1]
        if not user_id or not service_token:
            raise RuntimeError("micoapi token missing from token file")
        return f"deviceId={device_id}; serviceToken={service_token}; userId={user_id}"

    async def fetch_latest_record(self, session: ClientSession) -> dict | None:
        assert self.device_info is not None
        url = LATEST_ASK_API.format(
            hardware=self.device_info.hardware,
            timestamp=str(int(time.time() * 1000)),
        )
        cookie_header = self.build_cookie_header(self.device_info.device_id)
        response = await session.get(
            url,
            headers={"Cookie": cookie_header},
            cookies={"deviceId": self.device_info.device_id},
        )
        if response.status == 401:
            raise RuntimeError("conversation api unauthorized")
        response.raise_for_status()
        data = await response.json()
        payload = data.get("data")
        if not payload:
            return None
        records = json.loads(payload).get("records") or []
        if not records:
            return None
        record = records[0]
        record["did"] = self.device_info.did
        return record

    async def forward_to_bridge(self, session: ClientSession, text: str) -> None:
        payload = {
            "text": text,
            "source": "xiaoai-ingress",
        }
        async with session.post(self.bridge_url, json=payload) as response:
            if response.status >= 400:
                body = await response.text()
                raise RuntimeError(f"bridge push failed: {response.status} {body}")

    async def run(self) -> None:
        while True:
            try:
                if not self.device_info:
                    await self.login()

                timeout = ClientTimeout(total=20)
                async with ClientSession(timeout=timeout) as session:
                    while True:
                        record = await self.fetch_latest_record(session)
                        if record:
                            timestamp = int(record.get("time") or 0)
                            query = str(record.get("query") or "").strip()
                            if timestamp > self.last_timestamp and query:
                                self.last_timestamp = timestamp
                                if self.prefix_filter and self.prefix_filter not in query:
                                    log(f"skip query without prefix: {query}")
                                else:
                                    log(f"forward query: {query}")
                                    await self.forward_to_bridge(session, query)
                        await asyncio.sleep(self.poll_interval_sec)
            except Exception as error:
                log(f"loop error: {error}")
                self.device_info = None
                await asyncio.sleep(5)


async def main() -> None:
    service = XiaoAiIngressService()
    await service.run()


if __name__ == "__main__":
    asyncio.run(main())
