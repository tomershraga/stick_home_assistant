# Stick Voice – a Hebrew voice assistant on M5StickS3 for Home Assistant

Say **"Okay Nabu… תפתח את המזגן"** to a tiny M5StickS3 and Home Assistant turns on the AC,
then answers you in Hebrew.

- **On the stick (ESPHome):** wake word detection on-device, mic streaming, speaker playback, status screen, two buttons.
- **In Home Assistant:** Hebrew speech-to-text (Whisper), **Claude** as the conversation agent with control
  of all *exposed* entities, Hebrew text-to-speech.
- **Open-ended:** new devices or commands need no code. Expose the entity in Home Assistant and give it a Hebrew alias.

## Repository layout

| Path | What |
|---|---|
| [`esphome/m5stick-s3-voice.yaml`](esphome/m5stick-s3-voice.yaml) | ESPHome firmware for the M5StickS3 |
| [`esphome/secrets.yaml.example`](esphome/secrets.yaml.example) | Secrets template (the real `secrets.yaml` is git-ignored) |
| [`docs/home-assistant-setup.md`](docs/home-assistant-setup.md) | Step-by-step: flashing + Hebrew Assist pipeline with Claude |
| [`home-assistant/claude-instructions-he.md`](home-assistant/claude-instructions-he.md) | Hebrew system instructions for the Claude agent |

## Quick start

1. Get an **Anthropic API key** and a **Groq** (free tier) or **OpenAI** key for speech-to-text.
2. Flash the stick from Home Assistant's ESPHome Device Builder using `esphome/m5stick-s3-voice.yaml`.
3. Follow [`docs/home-assistant-setup.md`](docs/home-assistant-setup.md) to build the Hebrew pipeline and expose your AC.

## Stick controls

| | |
|---|---|
| "Okay Nabu" / "Hey Jarvis" | Start listening |
| Front button (A) | Push-to-talk / stop |
| Side button (B) | Mute / unmute wake word |
| Screen colour | dark = ready · blue = listening · orange = thinking · green = replying · red = error/offline · grey = muted |

## Hardware notes

Pin and register details come from M5Stack's own libraries (M5Unified / M5GFX). They're documented at the
top of the YAML. Two StickS3-specific details that generic ESP32-S3 configs get wrong:

- The LCD's power rail and the speaker amplifier are switched by the **M5PM1 PMIC** (I2C `0x6E`, GPIO2 and GPIO3),
  not by ESP32 pins. The config powers the rail at boot and turns the amp on only while a reply plays.
- ES8311 data lines: the ESP32 **reads the mic on G16** and **writes the speaker on G14**.

Status: the config validates against ESPHome 2026.11. First on-device test pending, so see Troubleshooting in the setup guide.
