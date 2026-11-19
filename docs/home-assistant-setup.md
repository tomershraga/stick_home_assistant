# Home Assistant setup – Hebrew voice pipeline with Claude

This is the "brain" side. The stick only listens and plays audio; everything below lives in
Home Assistant (`http://homeassistant.local:8123`). Once it's set up, new devices only need to be
**exposed** to Assist (step 7). No firmware changes needed.

```
 M5StickS3 ──wake word "Okay Nabu" (on device)
     │  audio
     ▼
 Home Assistant Assist pipeline
   1. Speech-to-text ...... Whisper via Groq/OpenAI (language: he)
   2. Conversation agent .. Claude (Anthropic integration) + "Control Home Assistant"
   3. Action .............. climate.turn_on / light.turn_off / …  (any exposed entity)
   4. Text-to-speech ...... Hebrew voice (Google Translate / HA Cloud / OpenAI)
     │  audio reply
     ▼
 M5StickS3 speaker
```

## 0. What you need

| Item | Where | Cost |
|---|---|---|
| Home Assistant 2025.11 or newer | Settings → About | – |
| ESPHome Device Builder add-on | Settings → Add-ons → Add-on store | free |
| HACS | <https://hacs.xyz> | free |
| Anthropic API key | <https://console.anthropic.com> → API keys | pay per use, separate from a Claude.ai subscription |
| Speech-to-text key: **Groq** (has a free tier) or OpenAI | <https://console.groq.com> / <https://platform.openai.com> | free tier / cents |

Set a small monthly spend limit in the Anthropic and OpenAI consoles. Short home commands use very few tokens.

## 1. Flash the stick

1. In Home Assistant, open **ESPHome Device Builder → + New device → Continue → Skip** (or "Empty configuration"), name it `m5stick-s3-voice`.
2. **Edit** the new device and replace its contents with [`esphome/m5stick-s3-voice.yaml`](../esphome/m5stick-s3-voice.yaml).
3. Open **Secrets** (top-right in ESPHome Builder) and add the keys from
   [`esphome/secrets.yaml.example`](../esphome/secrets.yaml.example) with your real values.
   For `api_encryption_key`, generate one:
   `python3 -c "import secrets,base64;print(base64.b64encode(secrets.token_bytes(32)).decode())"`
4. **Install → Manual download → Factory format** (the first compile on a Raspberry Pi can take 20–40 min).
5. Connect the stick with USB-C to your computer, open <https://web.esphome.io> in Chrome/Edge,
   click **Connect** and **Install** the downloaded `.bin`.
   If it doesn't show up, **hold the power button** while plugging in to enter download mode.
6. After it reboots and joins Wi-Fi, Home Assistant shows **"New device discovered"**. Click **Configure**,
   paste the same API encryption key, and assign it to an area (e.g. *Living room*).

Later updates are wireless: ESPHome Builder → **Install → Wirelessly**.

## 2. Speech-to-text in Hebrew (Whisper in the cloud)

Running Whisper locally on a Raspberry Pi is too slow and too inaccurate for Hebrew, so use a cloud API:

1. HACS → ⋮ → **Custom repositories** → add `https://github.com/fabio-garavini/ha-openai-whisper-stt-api`, type *Integration*.
2. Install **OpenAI Whisper Cloud** and **restart Home Assistant**.
3. Settings → Devices & services → **Add integration** → *Whisper Cloud*:
   - Source: **GroqCloud** with model `whisper-large-v3` (free up to 8 hours of audio per day; `whisper-large-v3-turbo` is faster but slightly less accurate),
     or **OpenAI** with `gpt-4o-transcribe` / `whisper-1`
   - API key: your Groq/OpenAI key
   - Language: **he**

## 3. Claude as the conversation agent

1. Settings → Devices & services → **Add integration** → **Anthropic** → paste your API key.
2. Open the integration → **Add conversation agent** (or *Configure* the default one):
   - **Model:** choose a fast, cheap model (the latest *Haiku* is ideal for home commands; *Sonnet* if you want smarter answers)
   - **Control Home Assistant:** ✅ **Assist**. This lets Claude call your devices.
   - **Instructions:** paste the block from [`home-assistant/claude-instructions-he.md`](../home-assistant/claude-instructions-he.md)
3. Save.

## 4. Hebrew text-to-speech

Pick one:
- **Google Translate TTS** (free, built in): Add integration → *Google Translate text-to-speech* → language **he**.
- **Home Assistant Cloud** (Nabu Casa subscription): voice *he-IL* (Hila/Avri), more natural.
- **OpenAI TTS** via HACS: natural voice, pay per use.

## 5. Create the Hebrew voice assistant (pipeline)

Settings → **Voice assistants → Add assistant**:

| Field | Value |
|---|---|
| Name | `עוזר עברית` |
| Language | **Hebrew** (if it isn't listed, any language works: Claude handles Hebrew either way) |
| Conversation agent | **Claude** (your Anthropic agent) |
| Prefer handling commands locally | Try **on** (instant for simple commands HA's built-in Hebrew sentences know). If it misunderstands you, turn it **off** so everything goes to Claude |
| Speech-to-text | **Whisper Cloud**, language *he* |
| Text-to-speech | your Hebrew TTS, language *he* |

Click **⋮ → Set as preferred** if you want it everywhere.

## 6. Point the stick at the pipeline

Settings → Devices & services → ESPHome → **Stick Voice** → under *Configuration* set
**Assistant** = `עוזר עברית`. Leave the wake word as *Okay Nabu* (or *Hey Jarvis*).

## 7. Expose devices (this is how it "learns" new devices)

Settings → **Voice assistants → Expose** tab:
1. **+ Expose entities** → select the AC (`climate.…`) and anything else you want to control by voice.
2. Click the AC → **Aliases** → add Hebrew names: `מזגן`, `המזגן`, `מזגן בסלון`.
   Do the same for other devices (`אור בסלון`, `דוד`, `תריס`…).
3. Put devices in **areas**. Then "תדליק את המזגן בסלון" works, and so does "תכבה הכל במטבח".

New device tomorrow? Expose it plus give it a Hebrew alias, and it's done.

## 8. Test

1. **Text first:** open the Assist dialog (💬 icon, top-right of the dashboard), choose `עוזר עברית` and type:
   `תפתח את המזגן על 23`. The AC should turn on and Claude should answer in Hebrew.
2. **Voice:** say **"Okay Nabu"** → the screen turns blue (*Listening*) → say `תפתח את המזגן`.
   Orange = thinking, green = replying, red = error.
   Or press the **front button** to talk without a wake word. The **side button** mutes the wake word.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Wrong / empty transcription | Settings → Voice assistants → `עוזר עברית` → ⋮ → **Debug**: check the STT text. Make sure the Whisper language is `he`. Speak 20–50 cm from the stick |
| Wake word not detected | Device page → raise volume/noise settings, or lower `gain_factor` if it triggers randomly. Check logs (ESPHome Builder → Logs) for `micro_wake_word` |
| No sound from the speaker | In the logs look for `pm1` warnings. Try `use_mclk: false` under `audio_dac`. The amp is enabled only while a reply plays |
| Mic records silence | Change `channel: left` → `right` under `microphone` |
| Screen blank | Look for `pm1 read … failed` in the logs (the LCD power rail is switched on by the PMIC at boot) |
| Screen upside-down/shifted | Change `rotation: 90` → `270` under `display` |
| Claude says it can't control the device | The entity isn't exposed (step 7), or *Control Home Assistant* isn't set to *Assist* (step 3) |

## Idea for later: AC by infrared

The StickS3 has an **IR transmitter** (G46). If your AC isn't in Home Assistant yet, ESPHome's
`climate_ir` platforms (e.g. `heatpumpir`, `coolix`, `daikin`…) can turn the stick itself into the
AC remote. It then shows up in Home Assistant as a normal `climate` entity that Claude can control.
