"""'Speech-to-text' engine that recognises the song playing (Shazam)."""

from __future__ import annotations

import asyncio
from array import array
from collections.abc import AsyncIterable
import io
import logging
import math
import sys
import time
from typing import Any
import wave

from aiohttp_retry import ExponentialRetry
from shazamio import Shazam
from shazamio.client import HTTPClient

from homeassistant.components.stt import (
    AudioBitRates,
    AudioChannels,
    AudioCodecs,
    AudioFormats,
    AudioSampleRates,
    SpeechMetadata,
    SpeechResult,
    SpeechResultState,
    SpeechToTextEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import (
    CONF_LISTEN_SECONDS,
    CONF_SAVE_CLIP,
    DEFAULT_LISTEN_SECONDS,
    DOMAIN,
    EVENT_RESULT,
    LAST_CLIP_FILE,
    SIGNAL_RESULT,
    TEXT_ARTIST_SEP,
    TEXT_ERROR,
    TEXT_NOT_FOUND,
    TEXT_PREFIX,
)

_LOGGER = logging.getLogger(__name__)

# Music has no language, but a pipeline only offers STT engines that list its
# language – so list the common ones (Hebrew as both "he" and the old "iw").
LANGUAGES = [
    "he", "iw", "en", "ar", "ru", "fr", "de", "es", "it", "pt", "nl", "pl", "uk",
    "tr", "el", "sv", "da", "nb", "no", "fi", "cs", "hu", "ro", "ja", "ko", "zh", "hi",
]

MIN_AUDIO_SECONDS = 2.0
SHAZAM_TIMEOUT = 15
# shazamio's default retries a busy/rate-limited Shazam up to 20 times with waits
# of up to 60 s – the answer then comes very late or not at all. Retry once, fast,
# and never on 429 ("too many requests"): retrying only extends the block.
RETRY = ExponentialRetry(
    attempts=2, start_timeout=0.5, max_timeout=2, statuses={500, 502, 503, 504}
)


def device_info(entry: ConfigEntry) -> DeviceInfo:
    """One service device that groups the STT engine and the sensor."""
    return DeviceInfo(
        identifiers={(DOMAIN, entry.entry_id)},
        name="Song Recognition",
        manufacturer="Shazam (via shazamio)",
        entry_type=DeviceEntryType.SERVICE,
    )


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the STT entity."""
    async_add_entities([SongRecognitionSTT(hass, entry)])


def _to_wav(pcm: bytes, rate: int, width: int, channels: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(width)
        wav.setframerate(rate)
        wav.writeframes(pcm)
    return buf.getvalue()


def _level_dbfs(pcm: bytes) -> float | None:
    """RMS level of 16-bit PCM in dBFS (silence ≈ -70, loud music ≈ -15)."""
    samples = array("h")
    samples.frombytes(pcm[: len(pcm) - len(pcm) % 2])
    if sys.byteorder != "little":
        samples.byteswap()
    if not samples:
        return None
    rms = math.sqrt(sum(s * s for s in samples) / len(samples))
    return round(20 * math.log10(rms / 32768), 1) if rms > 0 else -96.0


def _parse(out: dict[str, Any] | None) -> dict[str, Any] | None:
    """Pick the useful fields out of Shazam's answer."""
    track = (out or {}).get("track") or {}
    title = (track.get("title") or "").strip()
    if not title:
        return None
    result: dict[str, Any] = {
        "title": title,
        "artist": (track.get("subtitle") or "").strip(),
        "cover_art": (track.get("images") or {}).get("coverart"),
        "shazam_url": track.get("url"),
        "album": None,
        "year": None,
        "genre": (track.get("genres") or {}).get("primary"),
    }
    for section in track.get("sections") or []:
        for item in section.get("metadata") or []:
            name = (item.get("title") or "").lower()
            if name == "album":
                result["album"] = item.get("text")
            elif name == "released":
                result["year"] = item.get("text")
    return result


class SongRecognitionSTT(SpeechToTextEntity):
    """Returns the song name instead of a transcript."""

    _attr_has_entity_name = True
    _attr_name = "Song recognition (Shazam)"
    _attr_icon = "mdi:music-circle"

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self._entry = entry
        self._attr_unique_id = f"{entry.entry_id}_stt"
        self._attr_device_info = device_info(entry)
        self._shazam = Shazam(http_client=HTTPClient(retry_options=RETRY))

    @property
    def supported_languages(self) -> list[str]:
        return LANGUAGES

    @property
    def supported_formats(self) -> list[AudioFormats]:
        return [AudioFormats.WAV]

    @property
    def supported_codecs(self) -> list[AudioCodecs]:
        return [AudioCodecs.PCM]

    @property
    def supported_bit_rates(self) -> list[AudioBitRates]:
        return [AudioBitRates.BITRATE_16]

    @property
    def supported_sample_rates(self) -> list[AudioSampleRates]:
        return [AudioSampleRates.SAMPLERATE_16000]

    @property
    def supported_channels(self) -> list[AudioChannels]:
        return [AudioChannels.CHANNEL_MONO]

    async def async_process_audio_stream(
        self, metadata: SpeechMetadata, stream: AsyncIterable[bytes]
    ) -> SpeechResult:
        """Collect a few seconds of music, then ask Shazam."""
        options = self._entry.options
        seconds = int(options.get(CONF_LISTEN_SECONDS, DEFAULT_LISTEN_SECONDS))
        rate = int(metadata.sample_rate)
        width = int(metadata.bit_rate) // 8
        channels = int(metadata.channel)
        bytes_per_second = rate * width * channels
        wanted = bytes_per_second * seconds

        # Stop reading after `seconds` of audio: the pipeline then moves on even
        # though music never "stops talking" for the voice-activity detector.
        pcm = bytearray()
        started = time.monotonic()
        try:
            async with asyncio.timeout(seconds + 5):
                async for chunk in stream:
                    pcm.extend(chunk)
                    if len(pcm) >= wanted:
                        break
        except TimeoutError:
            _LOGGER.debug("Audio stream was slow; using what arrived")

        capture_time = round(time.monotonic() - started, 1)
        heard = len(pcm) / bytes_per_second
        level = _level_dbfs(bytes(pcm))
        _LOGGER.debug("Captured %.1f s of audio, level %s dBFS", heard, level)

        if options.get(CONF_SAVE_CLIP):
            wav_for_file = _to_wav(bytes(pcm), rate, width, channels)
            path = self.hass.config.path(LAST_CLIP_FILE)
            await self.hass.async_add_executor_job(_write_file, path, wav_for_file)

        info: dict[str, Any] | None = None
        shazam_time: float | None = None
        failed = False
        error_text: str | None = None
        if heard < MIN_AUDIO_SECONDS:
            _LOGGER.warning("Only %.1f s of audio arrived – too short to recognise", heard)
        else:
            t0 = time.monotonic()
            try:
                async with asyncio.timeout(SHAZAM_TIMEOUT):
                    out = await self._shazam.recognize(
                        _to_wav(bytes(pcm), rate, width, channels)
                    )
                info = _parse(out)
                if not isinstance(out, dict) or (
                    "matches" not in out and "track" not in out
                ):
                    # Not a normal answer (e.g. rate limit / error body)
                    failed = True
                    error_text = f"Unexpected answer: {str(out)[:200]}"
                    _LOGGER.warning("Shazam: %s", error_text)
            except TimeoutError:
                failed = True
                error_text = f"Shazam did not answer within {SHAZAM_TIMEOUT} s"
                _LOGGER.warning(error_text)
            except Exception as err:  # noqa: BLE001 – network / service / decode errors
                _LOGGER.exception("Shazam recognition failed")
                failed = True
                error_text = f"{type(err).__name__}: {err}"[:250]
            shazam_time = round(time.monotonic() - t0, 1)
            _LOGGER.debug("Shazam answered in %.1f s", shazam_time)

        if info:
            text = f"{TEXT_PREFIX} {info['title']}{TEXT_ARTIST_SEP}{info['artist']}"
            _LOGGER.info("Recognised: %s – %s", info["title"], info["artist"])
        else:
            text = TEXT_ERROR if failed else TEXT_NOT_FOUND
            if not failed:
                _LOGGER.info("No match (audio level %s dBFS, %.1f s)", level, heard)

        payload = {
            "recognized": bool(info),
            "error": failed,
            "error_message": error_text,
            "audio_seconds": round(heard, 1),
            "audio_level_dbfs": level,
            "capture_time_s": capture_time,
            "shazam_time_s": shazam_time,
            "time": dt_util.now().isoformat(),
            **(info or {}),
        }
        async_dispatcher_send(self.hass, SIGNAL_RESULT, payload)
        self.hass.bus.async_fire(EVENT_RESULT, payload)

        return SpeechResult(text, SpeechResultState.SUCCESS)


def _write_file(path: str, data: bytes) -> None:
    with open(path, "wb") as f:
        f.write(data)
