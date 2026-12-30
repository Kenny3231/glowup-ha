"""Unit tests for the minimal GlowUp TV API client."""
from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path
from typing import Any

import aiohttp
import pytest

_ROOT = Path(__file__).resolve().parents[1] / "custom_components" / "glowup"


def _load_api():
    """Load api.py directly without requiring homeassistant installed in the test venv."""
    import sys
    import types

    pkg = types.ModuleType("custom_components.glowup")
    pkg.__path__ = [str(_ROOT)]
    sys.modules.setdefault("custom_components", types.ModuleType("custom_components"))
    sys.modules["custom_components.glowup"] = pkg

    const_spec = importlib.util.spec_from_file_location("custom_components.glowup.const", _ROOT / "const.py")
    const_mod = importlib.util.module_from_spec(const_spec)
    sys.modules["custom_components.glowup.const"] = const_mod
    const_spec.loader.exec_module(const_mod)

    api_spec = importlib.util.spec_from_file_location("custom_components.glowup.api", _ROOT / "api.py")
    api_mod = importlib.util.module_from_spec(api_spec)
    sys.modules["custom_components.glowup.api"] = api_mod
    api_spec.loader.exec_module(api_mod)
    return api_mod


api = _load_api()


class _FakeResponse:
    def __init__(self, status: int, data: Any) -> None:
        self.status = status
        self._data = data

    async def json(self, content_type=None):
        if isinstance(self._data, Exception):
            raise self._data
        return self._data

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _FakeSession:
    def __init__(self, response: _FakeResponse | Exception) -> None:
        self._response = response
        self.calls: list[dict[str, Any]] = []

    def request(self, method: str, url: str, **kwargs):
        self.calls.append({"method": method, "url": url, **kwargs})
        if isinstance(self._response, Exception):
            raise self._response
        return self._response


def test_ipv6_base_url():
    client = api.GlowUpClient(_FakeSession(_FakeResponse(200, {"ok": True})), "fe80::1", 8765, "tok")
    assert client._base == "http://[fe80::1]:8765/api/v1"


def test_health_and_pair_no_auth():
    session = _FakeSession(_FakeResponse(200, {"ok": True}))
    client = api.GlowUpClient(session, "192.168.1.50", 8765, "secret")
    assert asyncio.run(client.health()) is True
    assert session.calls[0]["headers"] == {}

    session2 = _FakeSession(_FakeResponse(200, {"token": "abc"}))
    client2 = api.GlowUpClient(session2, "192.168.1.50", 8765)
    assert asyncio.run(client2.pair("123456")) == "abc"
    assert session2.calls[0]["json"] == {"code": "123456", "client": "home-assistant"}


def test_toast_handles_zero_and_positive_seconds():
    session = _FakeSession(_FakeResponse(200, {"id": "n1", "shown": True}))
    client = api.GlowUpClient(session, "192.168.1.50", 8765, "tok")
    asyncio.run(client.toast("Hello", "mdi:bell", 0))
    assert session.calls[0]["json"] == {"text": "Hello", "icon": "mdi:bell", "seconds": 0}
    assert session.calls[0]["headers"]["Authorization"] == "Bearer tok"

    asyncio.run(client.toast("Short"))
    assert session.calls[1]["json"] == {"text": "Short"}


def test_launch_home_and_apps():
    session = _FakeSession(_FakeResponse(200, {"apps": [{"package": "a.b", "label": "App"}]}))
    client = api.GlowUpClient(session, "192.168.1.50", 8765, "tok")
    assert asyncio.run(client.apps()) == [{"package": "a.b", "label": "App"}]

    asyncio.run(client.launch("a.b"))
    assert session.calls[1]["url"].endswith("/actions/launch")
    assert session.calls[1]["json"] == {"package": "a.b"}

    asyncio.run(client.home())
    assert session.calls[2]["url"].endswith("/actions/home")


def test_errors():
    client = api.GlowUpClient(_FakeSession(_FakeResponse(401, {})), "192.168.1.50", 8765, "bad")
    with pytest.raises(api.GlowUpAuthError):
        asyncio.run(client.info())

    client2 = api.GlowUpClient(_FakeSession(_FakeResponse(409, {"error": "blocked_by_android", "detail": "blocked"})), "192.168.1.50", 8765, "tok")
    with pytest.raises(api.GlowUpError) as exc:
        asyncio.run(client2.home())
    assert exc.value.status == 409
    assert exc.value.error == "blocked_by_android"

    client3 = api.GlowUpClient(_FakeSession(aiohttp.ClientError("down")), "192.168.1.50", 8765, "tok")
    with pytest.raises(api.GlowUpConnectionError):
        asyncio.run(client3.info())
