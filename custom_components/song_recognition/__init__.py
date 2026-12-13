"""Song Recognition (Shazam).

Adds a speech-to-text engine that does not transcribe speech: it listens to the
music in the audio stream, identifies it with Shazam and returns
"שיר: <title> | אמן: <artist>". Put it in its own Assist pipeline and any voice
satellite (e.g. the M5StickS3) can recognise songs. Also adds a
"Last recognized song" sensor and fires the `song_recognition_result` event.
"""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant

PLATFORMS: list[Platform] = [Platform.STT, Platform.SENSOR, Platform.CONVERSATION]


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up from a config entry."""
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_reload))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def _async_reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload when the options change."""
    await hass.config_entries.async_reload(entry.entry_id)
