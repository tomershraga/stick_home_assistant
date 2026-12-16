# Stick Voice – a Hebrew voice assistant on an M5StickS3 for Home Assistant

Say **"Okay Nabu… תדליק את המזגן על 22"** to a tiny M5StickS3 and Home Assistant does it and answers in Hebrew –
or ask about the kids' homework and timetable from Mashov – ask what the weather is and what to wear – or hold the button while music plays to find out which song it is.

- **On the stick (ESPHome):** on-device wake word, push-to-talk, animated face per state, Wi-Fi and battery
  indicators, media-player playback, short Hebrew message instead of technical errors.
- **In Home Assistant:** Hebrew Whisper speech-to-text, **Claude Haiku** as the conversation agent with control of
  all exposed devices, Hebrew text-to-speech, and two generic tools: **AC control** and **Read details**.
- **Open-ended:** new devices need no code – expose them with a Hebrew alias. New data sources (any entity with
  data in attributes) just need the `voice_details` label.

## Repository layout

| Path | What |
|---|---|
| [`esphome/m5stick-s3-voice.yaml`](esphome/m5stick-s3-voice.yaml) | ESPHome firmware for the M5StickS3 |
| [`esphome/secrets.yaml.example`](esphome/secrets.yaml.example) | Secrets template (real `secrets.yaml` is git-ignored) |
| [`docs/home-assistant-setup.md`](docs/home-assistant-setup.md) | **Full setup guide + troubleshooting** |
| [`home-assistant/claude-instructions-he.md`](home-assistant/claude-instructions-he.md) | Hebrew instructions for the Claude agent |
| [`home-assistant/ac-control.yaml`](home-assistant/ac-control.yaml) | AC control tool + "remember last mode" automation |
| [`home-assistant/read-details.yaml`](home-assistant/read-details.yaml) | Read details tool (attributes of labelled entities, Mashov timetable summary) |
| [`custom_components/song_recognition`](custom_components/song_recognition) | HA integration: Shazam song recognition as a speech-to-text engine + *Last recognized song* sensor |
| [`home-assistant/recognize-song.yaml`](home-assistant/recognize-song.yaml) | Recognize song voice tool (starts the stick's song mode) |
| [`home-assistant/weather-report.yaml`](home-assistant/weather-report.yaml) | Weather report voice tool – weather now / today / tonight / tomorrow + what to wear, at home or in any named place |
| [`home-assistant/play-music.yaml`](home-assistant/play-music.yaml) | Play music voice tool – Apple Music on the Sonos through Music Assistant |
| [`home-assistant/lg-tv-turn-on.yaml`](home-assistant/lg-tv-turn-on.yaml) | Automation that wakes the LG TV (Wake-on-LAN), so HA and the assistant can turn it on |
| [`home-assistant/tv-control.yaml`](home-assistant/tv-control.yaml) | TV control voice tool – LG TV, Mi Box, StingTV channels, YouTube / Netflix |
| [`home-assistant/tv-flow.yaml`](home-assistant/tv-flow.yaml) | Background half of TV control: TV on → Mi Box → app → channel number |
| [`home-assistant/weather-rest-commands.yaml`](home-assistant/weather-rest-commands.yaml) | Open-Meteo REST commands (geocoding + forecast) for weather in other places |
| [`home-assistant/www/stick-chat-card.js`](home-assistant/www/stick-chat-card.js) | Chat app: type commands to the stick's assistant and read the answers |
| [`home-assistant/stick-chat-dashboard.yaml`](home-assistant/stick-chat-dashboard.yaml) | Full-page dashboard for the chat app |
| [`home-assistant/song-announcer-instructions-he.md`](home-assistant/song-announcer-instructions-he.md) | Instructions for the song pipeline's Claude agent |
| `home-assistant/archive/` | Earlier AC approaches (fixed sentences / fixed settings), kept for reference |

## Hardware notes (M5StickS3)

From M5Stack's own libraries (M5Unified / M5GFX):
- ES8311 codec on I2C `0x18` (SDA G47 / SCL G48); I2S MCLK G18, BCLK G17, LRCK G15; ESP **reads the mic on G16**
  and **writes the speaker on G14**.
- The **M5PM1 PMIC** (I2C `0x6E`) powers the LCD/codec rail (GPIO2), enables the speaker amp (GPIO3), reports
  battery voltage (`0x22/0x23`, mV) and charge status (GPIO0, low = charging).
- The codec needs a short delay after the rail is powered, or ESPHome marks it failed (mic = noise).
- Mic and speaker share one I2S bus – the wake word is paused while the stick speaks.
- LCD: ST7789 135×240, offset 52/40, SPI CLK G40 / MOSI G39 / CS G41 / DC G45 / RST G21, backlight G38.
