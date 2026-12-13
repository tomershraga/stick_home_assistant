"""'Song announcer' conversation agent – no AI, no cost.

Turns the song engine's text ("שיר: <title> | אמן: <artist>") into the spoken
answer "השיר הוא <title> של <artist>". Use it as the conversation agent of the
"זיהוי שיר" pipeline. It ignores the conversation history, so it never trips
over the main agent's history when the stick reuses the same conversation.
"""

from __future__ import annotations

from typing import Literal

from homeassistant.components import conversation
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import MATCH_ALL
from homeassistant.core import HomeAssistant
from homeassistant.helpers import intent
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import TEXT_ARTIST_SEP, TEXT_ERROR, TEXT_NOT_FOUND, TEXT_PREFIX
from .stt import device_info

SAY_FOUND = "השיר הוא {title} של {artist}"
SAY_FOUND_NO_ARTIST = "השיר הוא {title}"
SAY_NOT_FOUND = "לא הצלחתי לזהות את השיר. נסו לקרב אותי לרמקול ולנסות שוב."
SAY_ERROR = "שירות זיהוי השירים לא זמין כרגע. נסו שוב בעוד רגע."


def build_answer(text: str) -> str:
    """Spoken answer for the song engine's text."""
    text = (text or "").strip()
    if text.startswith(TEXT_ERROR[:8]) and "שגיאה" in text:
        return SAY_ERROR
    if text == TEXT_NOT_FOUND or not text.startswith(TEXT_PREFIX):
        return SAY_NOT_FOUND
    body = text[len(TEXT_PREFIX):]
    title, sep, artist = body.partition(TEXT_ARTIST_SEP.strip())
    title, artist = title.strip(), artist.strip()
    if not title:
        return SAY_NOT_FOUND
    if sep and artist:
        return SAY_FOUND.format(title=title, artist=artist)
    return SAY_FOUND_NO_ARTIST.format(title=title)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    async_add_entities([SongAnnouncer(entry)])


class SongAnnouncer(conversation.ConversationEntity):
    """Announces the recognised song."""

    _attr_has_entity_name = True
    _attr_name = "Song announcer"
    _attr_icon = "mdi:account-music"

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_announcer"
        self._attr_device_info = device_info(entry)

    @property
    def supported_languages(self) -> list[str] | Literal["*"]:
        return MATCH_ALL

    async def _async_handle_message(
        self,
        user_input: conversation.ConversationInput,
        chat_log: conversation.ChatLog,
    ) -> conversation.ConversationResult:
        answer = build_answer(user_input.text)
        chat_log.async_add_assistant_content_without_tools(
            conversation.AssistantContent(agent_id=self.entity_id, content=answer)
        )
        response = intent.IntentResponse(language=user_input.language)
        response.async_set_speech(answer)
        return conversation.ConversationResult(
            response=response,
            conversation_id=chat_log.conversation_id,
            continue_conversation=False,
        )
