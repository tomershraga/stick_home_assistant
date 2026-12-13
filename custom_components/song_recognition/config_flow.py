"""Config flow for Song Recognition (Shazam). No account or API key needed."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
)

from .const import (
    CONF_LISTEN_SECONDS,
    CONF_SAVE_CLIP,
    DEFAULT_LISTEN_SECONDS,
    DOMAIN,
    MAX_LISTEN_SECONDS,
    MIN_LISTEN_SECONDS,
)


def _schema(options: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(
                CONF_LISTEN_SECONDS,
                default=options.get(CONF_LISTEN_SECONDS, DEFAULT_LISTEN_SECONDS),
            ): NumberSelector(
                NumberSelectorConfig(
                    min=MIN_LISTEN_SECONDS,
                    max=MAX_LISTEN_SECONDS,
                    step=1,
                    unit_of_measurement="s",
                    mode=NumberSelectorMode.SLIDER,
                )
            ),
            vol.Required(
                CONF_SAVE_CLIP, default=options.get(CONF_SAVE_CLIP, False)
            ): BooleanSelector(),
        }
    )


def _clean(user_input: dict[str, Any]) -> dict[str, Any]:
    return {
        CONF_LISTEN_SECONDS: int(user_input[CONF_LISTEN_SECONDS]),
        CONF_SAVE_CLIP: bool(user_input[CONF_SAVE_CLIP]),
    }


class SongRecognitionConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle the setup dialog."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """First (and only) step."""
        if user_input is not None:
            return self.async_create_entry(
                title="Song Recognition (Shazam)", data={}, options=_clean(user_input)
            )
        return self.async_show_form(step_id="user", data_schema=_schema({}))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Options (Configure button)."""
        return SongRecognitionOptionsFlow()


class SongRecognitionOptionsFlow(OptionsFlow):
    """Change listen time / clip saving later."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(data=_clean(user_input))
        return self.async_show_form(
            step_id="init", data_schema=_schema(dict(self.config_entry.options))
        )
