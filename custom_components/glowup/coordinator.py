"""Coordinator: poll GET /info every 60 s for connectivity and version."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import GlowUpAuthError, GlowUpClient, GlowUpError
from .const import DOMAIN, SCAN_INTERVAL

_LOGGER = logging.getLogger(__name__)


class GlowUpCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, client: GlowUpClient) -> None:
        super().__init__(hass, _LOGGER, name=DOMAIN, update_interval=SCAN_INTERVAL, config_entry=entry)
        self.client = client

    async def _async_update_data(self) -> dict[str, Any]:
        # The coordinator logs the first failure and the recovery only, so a TV that is off does not spam.
        try:
            info = await self.client.info()
        except GlowUpAuthError as err:
            raise ConfigEntryAuthFailed from err
        except GlowUpError as err:
            raise UpdateFailed(f"TV unreachable: {err}") from err
        return {"info": info}
