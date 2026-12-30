"""GlowUp TV integration: connectivity, app launching, home, and toast notifications."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.const import CONF_HOST, CONF_PORT, CONF_TOKEN, Platform
from homeassistant.core import (
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
)
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.loader import async_get_integration

from .api import GlowUpClient, GlowUpError
from .const import DOMAIN
from .coordinator import GlowUpCoordinator

PLATFORMS = [Platform.BINARY_SENSOR, Platform.SENSOR]

TARGET = {vol.Optional("device_id"): vol.All(cv.ensure_list, [cv.string]), vol.Optional("config_entry_id"): cv.string}
TOAST = vol.Schema(
    {
        **TARGET,
        vol.Required("text"): cv.string,
        vol.Optional("icon"): cv.string,
        vol.Optional("seconds"): vol.All(vol.Coerce(int), vol.Range(min=0, max=30)),
    }
)
LAUNCH = vol.Schema({**TARGET, vol.Required("package"): cv.string})
TARGET_ONLY = vol.Schema(TARGET)

CARD_URL = f"/{DOMAIN}/glowup-card.js"


async def _register_card(hass: HomeAssistant) -> None:
    """Serve the Lovelace card from the integration and load it on every dashboard (no manual resource)."""
    if hass.data.get(f"{DOMAIN}_card"):
        return
    hass.data[f"{DOMAIN}_card"] = True
    path = Path(__file__).parent / "www" / "glowup-card.js"
    await hass.http.async_register_static_paths([StaticPathConfig(CARD_URL, str(path), False)])
    version = (await async_get_integration(hass, DOMAIN)).version
    add_extra_js_url(hass, f"{CARD_URL}?v={version}")


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    await _register_card(hass)
    client = GlowUpClient(async_get_clientsession(hass), entry.data[CONF_HOST], entry.data[CONF_PORT], entry.data[CONF_TOKEN])
    coordinator = GlowUpCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    _register_services(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


def _targets(hass: HomeAssistant, call: ServiceCall) -> list[GlowUpCoordinator]:
    """Explicit target, else every configured TV (so a single TV needs no target)."""
    ids: set[str] = set()
    if entry_id := call.data.get("config_entry_id"):
        ids.add(entry_id)
    reg = dr.async_get(hass)
    for dev_id in call.data.get("device_id", []):
        if device := reg.async_get(dev_id):
            ids.update(device.config_entries)
    entries = [
        e
        for e in hass.config_entries.async_entries(DOMAIN)
        if e.state is ConfigEntryState.LOADED and (not ids or e.entry_id in ids)
    ]
    if not entries:
        raise HomeAssistantError("No GlowUp TV matches this call")
    return [e.runtime_data for e in entries]


async def _each(hass: HomeAssistant, call: ServiceCall, fn) -> None:
    for coord in _targets(hass, call):
        try:
            await fn(coord)
        except GlowUpError as err:
            raise HomeAssistantError(str(err)) from err


def _register_services(hass: HomeAssistant) -> None:
    if hass.services.has_service(DOMAIN, "toast"):
        return

    async def toast(call: ServiceCall) -> None:
        await _each(hass, call, lambda c: c.client.toast(call.data["text"], call.data.get("icon"), call.data.get("seconds")))

    async def launch_app(call: ServiceCall) -> None:
        await _each(hass, call, lambda c: c.client.launch(call.data["package"]))

    async def go_home(call: ServiceCall) -> None:
        await _each(hass, call, lambda c: c.client.home())

    async def get_data(call: ServiceCall) -> ServiceResponse:
        """Read TV info and launchable apps (used by the Lovelace card)."""
        tvs = []
        for c in _targets(hass, call):
            tv: dict[str, Any] = {"entry_id": c.config_entry.entry_id, "title": c.config_entry.title, "errors": {}}
            for key, fn in (("info", c.client.info), ("apps", c.client.apps)):
                try:
                    tv[key] = await fn()
                except GlowUpError as err:
                    tv[key] = None
                    tv["errors"][key] = str(err)
            tvs.append(tv)
        return {"tvs": tvs}

    hass.services.async_register(DOMAIN, "get_data", get_data, schema=TARGET_ONLY, supports_response=SupportsResponse.ONLY)
    for name, fn, schema in (
        ("toast", toast, TOAST),
        ("launch_app", launch_app, LAUNCH),
        ("go_home", go_home, TARGET_ONLY),
    ):
        hass.services.async_register(DOMAIN, name, fn, schema=schema)
