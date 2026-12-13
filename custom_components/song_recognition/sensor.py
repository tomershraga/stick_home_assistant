"""'Last recognized song' sensor."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from .const import SIGNAL_RESULT
from .stt import device_info

ATTRS = (
    "title", "artist", "album", "year", "genre", "cover_art", "shazam_url",
    "time", "audio_seconds", "audio_level_dbfs", "last_attempt_recognized",
    "last_error", "capture_time_s", "shazam_time_s",
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    async_add_entities([LastSongSensor(entry)])


class LastSongSensor(SensorEntity, RestoreEntity):
    """State = "<title> – <artist>" of the last song recognised."""

    _attr_has_entity_name = True
    _attr_name = "Last recognized song"
    _attr_icon = "mdi:music-note"

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_last_song"
        self._attr_device_info = device_info(entry)
        self._attrs: dict[str, Any] = {}

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        if (last := await self.async_get_last_state()) is not None:
            if last.state not in ("unknown", "unavailable"):
                self._attr_native_value = last.state
            self._attrs = {k: v for k, v in last.attributes.items() if k in ATTRS}
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_RESULT, self._handle_result)
        )

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return self._attrs

    @property
    def entity_picture(self) -> str | None:
        return self._attrs.get("cover_art")

    @callback
    def _handle_result(self, payload: dict[str, Any]) -> None:
        # Keep the last *recognised* song as the state; always record the attempt.
        self._attrs["last_attempt_recognized"] = payload["recognized"]
        self._attrs["audio_seconds"] = payload["audio_seconds"]
        self._attrs["audio_level_dbfs"] = payload["audio_level_dbfs"]
        self._attrs["last_error"] = payload.get("error_message")
        self._attrs["capture_time_s"] = payload.get("capture_time_s")
        self._attrs["shazam_time_s"] = payload.get("shazam_time_s")
        if payload["recognized"]:
            for key in ATTRS:
                if key in payload:
                    self._attrs[key] = payload[key]
            artist = payload.get("artist")
            value = f"{payload['title']} – {artist}" if artist else payload["title"]
            self._attr_native_value = value[:255]
        self.async_write_ha_state()
