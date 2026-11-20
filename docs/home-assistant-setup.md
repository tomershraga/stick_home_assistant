# Setup guide – Hebrew voice assistant on an M5StickS3 + Home Assistant

The stick listens for a wake word, streams your speech to Home Assistant (HA), and plays the answer.
Everything "smart" lives in HA: Hebrew speech-to-text, **Claude** as the conversation agent, and
Hebrew text-to-speech. New devices need **no code** – expose them in HA and give them a Hebrew alias.

```
 M5StickS3 ── "Okay Nabu" (detected on the stick)
     │ audio
     ▼
 Home Assistant – Assist pipeline "עוזר עברית"
   1. Speech-to-text ...... Whisper (Groq, language he)
   2. Conversation agent .. Claude Haiku 5.5 (Anthropic) + Device control
        • tools: every exposed device, "AC control", "Read details"
   3. Text-to-speech ...... Google Translate (language iw = Hebrew)
     │ reply (FLAC file)
     ▼
 M5StickS3 media player → speaker, animated face on the screen
```

> HA 2026 naming: **Apps** = what used to be "Add-ons"; **Settings → Tools** = what used to be "Developer tools".

---

## 0. What you need

| Item | Where | Cost |
|---|---|---|
| Home Assistant 2026.x | Settings → About | – |
| ESPHome Device Builder app | Settings → Apps → Install app | free |
| HACS | <https://hacs.xyz> | free |
| Anthropic API key (Claude) | <https://platform.claude.com> → Settings → API keys | prepaid credits; ≈ $0.001 per command with Haiku 5.5 |
| Groq API key (speech-to-text only) | <https://console.groq.com> | free tier is enough for STT |

Why these choices (learned the hard way):
- **Claude Haiku 5.5** as the agent: reliable tool calls in Hebrew and no tight per-minute token cap.
  Groq's free tier (8K tokens/minute) is too small for this setup – a single request is ~8–10K tokens.
  Gemini's free tier ran out of daily quota and its default models get retired.
- **Google Translate TTS**, not Gemini TTS: Gemini TTS free tier is ~10 requests/day.
- **Whisper on Groq** for STT: local Whisper on a Raspberry Pi is too slow/weak for Hebrew.

---

## 1. Flash the stick

1. Install the **ESPHome Device Builder** app (Settings → Apps → Install app), turn on *Show in sidebar*, Start.
2. ESPHome Builder → **+ New device** → empty ESP32-S3 device named `m5stick-s3-voice`.
3. Open its YAML editor and paste [`esphome/m5stick-s3-voice.yaml`](../esphome/m5stick-s3-voice.yaml).
4. ESPHome Builder → **Secrets**: add the keys from [`esphome/secrets.yaml.example`](../esphome/secrets.yaml.example).
5. First install over USB: **Install → Manual download → Factory format**, then <https://web.esphome.io> (Chrome/Edge).
   **Download mode:** with USB connected, hold the **side button ~2 s until the green LED blinks**, then pick the
   (new) port in the Connect dialog. Use a data USB-C cable. Later updates: **Install → Wirelessly**.
6. HA → Settings → Devices & services → **ESPHome – m5stick-s3-voice → Add**, paste the API encryption key.
7. On that ESPHome device: **Configure → Allow the device to perform Home Assistant actions** (needed for the
   short Hebrew error message, see §9).
8. Check the two entity ids in the YAML `substitutions` (`tts_entity`, `speaker_entity`) match yours
   (Settings → Entities).

## 2. Speech-to-text (Hebrew)

1. HACS → ⋮ → Custom repositories → `https://github.com/fabio-garavini/ha-openai-whisper-stt-api` (Integration)
   → install **OpenAI Whisper Cloud** → restart HA.
2. Add integration **Whisper Cloud** → source **GroqCloud**, model `whisper-large-v3`, your Groq key, language **he**.

## 3. Text-to-speech (Hebrew)

Add integration **Google Translate text-to-speech** → language **`iw`** (Google's old code for Hebrew – there is
no `he` in its list).

## 4. Conversation agent – Claude

1. platform.claude.com → Billing → Buy credits (leave auto-reload off = hard spending cap) → API keys → Create key.
2. HA → Add integration **Anthropic** → paste the key.
3. Agent settings:
   - **Model:** Claude Haiku 5.5
   - **AI tools:** ✅ **Device control** only. ❌ *Home Assistant* – it "only works for administrators, not voice
     assistant devices" and makes every request fail with `Error getting LLM API … Unauthorized`.
   - **Instructions:** paste the block from [`home-assistant/claude-instructions-he.md`](../home-assistant/claude-instructions-he.md).

## 5. The voice pipeline

Settings → Voice assistants → **Add assistant** `עוזר עברית`:

| Field | Value |
|---|---|
| Language | Hebrew |
| Conversation agent | Claude (Anthropic) |
| Prefer handling commands locally | **OFF** – HA's built-in sentences would bypass the AC tool |
| Speech-to-text | Whisper Cloud, he |
| Text-to-speech | Google Translate, **iw** |

Then on the stick's device page set **Assistant** = `עוזר עברית`.

## 6. The AC (Switcher Breeze IR remote)

The Breeze is an IR remote: every command re-sends the full state (power + mode + temperature + fan), HA can't
read the real state, and HA's generic "turn on" switches it to **Auto**, where no temperature can be set.
HA also gives the AI no "change mode" command. One tool fixes all of it:
[`home-assistant/ac-control.yaml`](../home-assistant/ac-control.yaml) (steps are in the file header):

1. Helper **Text** `ac_last_mode`, value `cool`.
2. Script **AC control** – the English alias gives it the id `ac_control`. Replace `climate.ac` with your AC.
   It takes ONE text field `command`: `"on"`, `"off"`, `"22"`, `"heat 26"`, `"fan_high"`…
3. Automation **remember last mode** (same file) – so "on" restores the last mode, not Auto.
4. Voice assistants → Expose: expose **AC control**; leave the AC climate entity itself **un-exposed**, so the
   AI can't use the generic commands on it.

## 7. Reading detailed data (Mashov homework & timetable, …) – "Read details"

The AI sees an entity's *state* but not its *attributes*, and Mashov keeps the real data in attributes.
[`home-assistant/read-details.yaml`](../home-assistant/read-details.yaml) is one general tool for that:

1. Settings → Areas, labels & zones → Labels → create **`voice_details`**.
2. Add that label to every entity the AI may read (each child's Mashov *Homework* and *Timetable* sensors).
   They do not need to be exposed.
3. Create the script **Read details** (id `read_details`) and expose it.
4. It takes ONE text field `query`: `"list"`, then `"<entity_id> <attribute>"`
   (also accepts `entity` + `attribute`). For Mashov timetables it returns a compact
   `timetable_by_day` summary instead of ~8K chars of JSON, plus today's date and weekday.

## 8. Other devices

Voice assistants → **Expose**: add lights, shutters, plugs… and give each a Hebrew **alias** and an **area**.
No scripts needed – Claude controls them with HA's built-in tools.

## 9. The stick

| | |
|---|---|
| "Okay Nabu" / "Hey Jarvis" | start listening |
| Front button | push-to-talk / stop |
| Side button | mute / unmute the wake word |
| Screen | animated face per state (ready, listening, thinking, replying, error, muted, offline), status bar with Wi-Fi bars, state and battery % (⚡ when charging) |
| HA entities | Stick speaker (media player, volume), Battery, Battery voltage, Charging, WiFi signal, Mic analog/digital gain, Mic peak/RMS level, Mute wake word |
| Errors | technical error replies ("Generic error talking to API…") are not read out – the stick shows the error face and HA speaks *"משהו השתבש ולא הצלחתי לבצע את הפקודה. אפשר לראות את השגיאה בלוגים."* |

## 10. Test

Settings → Voice assistants → `עוזר עברית` → ⋮ → **Debug** shows every run (transcript, tool calls, errors).
Script traces (Scripts → script → ⋮ → Traces → *Changed variables*) show exactly what a tool received.

- "Okay Nabu, תדליק את המזגן" → "תוריד ל-22" → "מאוורר על גבוה" → "תכבה את המזגן"
- "מה שיעורי הבית של <שם> מאתמול?" / "מה המערכת של <שם> ביום ראשון?"

---

## Troubleshooting (everything we hit while building this)

| Symptom | Cause / fix |
|---|---|
| web.esphome.io: connection fails after ~30 s | Not in download mode – hold the side button ~2 s until the green LED blinks, re-pick the port |
| Screen "Offline – waiting for Home Assistant" | Device not added in HA yet (§1.6), or Wi-Fi wrong (2.4 GHz only) – look for the "Stick-Voice Fallback" AP |
| Whisper always returns the same word ("תודה."), listening never ends | Mic records noise. Logs: the I2C scan must show the codec at **0x18** (`ES8311 found … chip ID 0x83`). Then tune *Mic analog gain* while watching *Mic RMS level* (quiet ≈ −70…−50 dB, speech ≈ −30…−15) |
| Crash / reboot loop after changing audio settings | Keep `use_mclk: true` and 16-bit I2S (BCLK clocking + 32-bit crashed on the device) |
| `Parent bus is busy` | Mic and speaker share one I2S bus; the config stops the wake word while playing. Use the latest YAML |
| No reply audio, `Media reader encountered an error: ESP_FAIL` | HA couldn't create the TTS file – check Settings → System → Logs for `tts` errors (e.g. Gemini TTS `429 RESOURCE_EXHAUSTED`). Use Google Translate TTS |
| Reply too quiet / distorted | *Stick speaker* volume in HA (mapped onto the ES8311 DAC, ~−32…+16 dB) |
| `Error getting LLM API … Unauthorized` / "Error preparing LLM API" | Uncheck **Home Assistant** under AI tools, keep only Device control (§4) |
| AI tool names like `script__unknown_3` | Script was saved with a Hebrew title. Settings → Entities → the script → ⚙️ → set Entity ID to `ac_control` / `read_details`. Delete old duplicate scripts |
| Tool gets old field names / returns only the list | HA keeps the tool definitions for the whole conversation – wait a few minutes or restart HA after changing a script |
| `Tool call validation failed … expected string, but got null` | Optional fields + a model that sends nulls (gpt-oss on Groq). The tools now use one required text field |
| `413 … tokens per minute (TPM): Limit 8000` (Groq) | Request bigger than the free tier allows – use Claude (§4) |
| AC turns on in Auto / temperature "not supported in current mode" | Generic turn-on → `heat_cool`. Use the AC control tool, keep the AC entity un-exposed, set `ac_last_mode` to `cool` |
| AC says it changed but nothing happens | IR remote: check the change works from the Switcher app first (remote profile / line of sight) |
| Tuya smart lock unavailable | HA's Tuya integration doesn't support locks – see community "Tuya Lock Bridge" / "Tuya-BLE" (HACS) |
| Spoken reply is the whole English error | Flash the latest firmware and enable "Allow the device to perform Home Assistant actions" (§1.7) |
