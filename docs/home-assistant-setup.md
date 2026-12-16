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
        • tools: every exposed device, "AC control", "Read details", "Recognize song", "Weather report", "Play music", "TV control"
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
   Also copy the folder [`esphome/components/voice_assistant`](../esphome/components/voice_assistant) to
   `/config/esphome/components/voice_assistant` on HA (Samba / File editor / Studio Code Server app) – a patched
   copy of ESPHome's component that plays long replies only once they're complete (see Troubleshooting).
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
| Front button | short press: push-to-talk / stop · hold ~1 s: recognise the song playing |
| Side button | mute / unmute the wake word |
| Screen | animated face per state (ready, listening, thinking, replying, error, muted, offline), song mode (equalizer while listening, then a title + artist card for 30 s), status bar with Wi-Fi bars, state and battery % (⚡ when charging) |
| HA entities | Stick speaker (media player, volume), Battery, Battery voltage, Charging, WiFi signal, Mic analog/digital gain, Mic peak/RMS level, Mute wake word |
| Errors | technical error replies ("Generic error talking to API…") are not read out – the stick shows the error face and HA speaks *"משהו השתבש ולא הצלחתי לבצע את הפקודה. אפשר לראות את השגיאה בלוגים."* |

## 10. Song recognition – "what song is playing?"

Hold the stick's **front button ~1 s** (or say *"Okay Nabu, איזה שיר מתנגן?"*): the stick listens to the music for
~8 s, Shazam identifies it, the screen shows the **title and artist** (Hebrew included) and the stick says
*"השיר הוא … של …"*. Free, no account or API key.

```
 hold button / "איזה שיר מתנגן?" (→ tool recognize_song → ESPHome action recognize_song)
     │ stick sets its Assistant select to "זיהוי שיר", streams ~8 s of music (no silence detection)
     ▼
 Pipeline "זיהוי שיר"
   1. Speech-to-text ...... Song recognition (Shazam)  → "שיר: <title> | אמן: <artist>"
   2. Conversation agent .. "Song announcer" (built into the integration, no AI) → "השיר הוא <title> של <artist>"
   3. Text-to-speech ...... Google Translate, iw
     ▼
 stick shows the song card for 30 s and switches its Assistant back to "עוזר עברית"
```

1. **Install the integration** – copy [`custom_components/song_recognition`](../custom_components/song_recognition)
   to `/config/custom_components/song_recognition` on HA (Samba / File editor / Studio Code Server app),
   or HACS → ⋮ → Custom repositories → this repo (Integration). Restart HA.
2. **Add integration** *Song Recognition (Shazam)* → listen time **8 s** (raise to 10–12 if it misses songs).
   This creates the STT engine, the **Song announcer** conversation agent and the sensor **Last recognized song**
   (attributes: title, artist, album, year, cover art, Shazam link, audio level, last error).
3. **Song announcer** – nothing to set up: it's part of the integration. Don't use Claude here – the stick
   continues the same conversation across both pipelines and Anthropic rejects the main agent's history
   (`Invalid signature in thinking block … bound to a different conversation`).
4. **Pipeline** – Settings → Voice assistants → Add assistant **`זיהוי שיר`** (exactly this name – the stick
   selects it by name): language Hebrew, conversation agent **Song announcer**,
   speech-to-text **Song recognition (Shazam)**, text-to-speech Google Translate **iw**.
   Keep the stick's own **Assistant** = `עוזר עברית`.
5. **Voice trigger (optional)** – create the script from
   [`home-assistant/recognize-song.yaml`](../home-assistant/recognize-song.yaml) and expose it; the main
   instructions ([`claude-instructions-he.md`](../home-assistant/claude-instructions-he.md)) already tell Claude to use it.
6. **Flash** the updated YAML. Check the substitutions `assistant_select` (the stick's *Assistant* select,
   usually `select.stick_voice_assistant`), `main_pipeline`, `song_pipeline` match yours.

Automations can use the sensor or the `song_recognition_result` event (e.g. log every song, show the cover on a
dashboard).

## 11. Weather and what to wear

Say *"Okay Nabu, מה מזג האוויר?"*, *"כמה מעלות בחוץ?"*, *"מה ללבוש היום?"*, *"צריך מטרייה מחר?"* or
*"יהיה קר הערב?"* – or about any other place: *"מה מזג האוויר ברקפת?"*, *"מה ללבוש מחר בירושלים?"*,
*"כמה מעלות בפריז?"*. Claude calls one tool, gets the current weather, the forecast for the hours you'll be out and a
clothing hint, and answers e.g. *"עכשיו 14 מעלות ומרגיש כמו 10, וב-15:00 צפוי גשם – קח סווטשירט וג'קט ומטרייה."*
Free, no API key: home = HA's own weather entity (Met.no); another place = Open-Meteo (geocoding by name +
forecast) through two `rest_command`s.

```
 "מה ללבוש ברקפת?" → Claude → tool weather_report (when = now | today | tonight | tomorrow,
                                                  location = "" | "רקפת / Rakefet")
     │ location ""  → weather.get_forecasts (hourly + daily) on weather.forecast_home
     │ location set → rest_command.weather_geocode (Hebrew name, then English) → weather_open_meteo
     ▼
 current temp / feels-like / humidity / wind / UV, min–max and feels-like for the window,
 rain mm + rain hours, conditions in Hebrew, compact hourly list, clothing_hint
```

1. **Weather entity** – Settings → Entities → search `weather.`. Onboarding usually created
   `weather.forecast_home` (Met.no). If there is none: Add integration **Meteorologisk institutt (Met.no)**.
2. **Script** – create it from [`home-assistant/weather-report.yaml`](../home-assistant/weather-report.yaml)
   (English alias → id `script.weather_report`). If your entity has another id, change `weather_entity` at the top.
3. **Other places** – add the two REST commands from
   [`home-assistant/weather-rest-commands.yaml`](../home-assistant/weather-rest-commands.yaml) to
   `/config/configuration.yaml` (under an existing `rest_command:` if you have one), Settings → Tools → YAML →
   *Check configuration*, then restart HA. Test: Settings → Tools → Actions → *RESTful Command: weather_geocode*
   with `name: רקפת`.
4. **Expose** the script *Weather report* (Voice assistants → Expose). The weather entity itself need not be exposed.
5. **Instructions** – paste the updated block from
   [`claude-instructions-he.md`](../home-assistant/claude-instructions-he.md) into the Claude agent.
6. Wait a few minutes or restart HA so the conversation picks up the new tool.

Places: Hebrew names find more places than English ones (Open-Meteo found `רקפת` but not `Rakefet`), so Claude
sends both – `"רקפת / Rakefet"` – and the script tries the Hebrew one first; places in Israel win when a name
matches several. Times are always Israel time, also for places abroad.

Windows: `now` = the next 6 hours, `today` = until midnight, `tonight` = 18:00–06:00, `tomorrow` = 07:00–22:00.
The clothing hint uses the **coldest feels-like** temperature in the window (Steadman apparent temperature –
humidity and wind included), on an Israeli scale: ≥28 light clothes · 23 short sleeves · 19 short sleeves + a thin
layer · 15 long sleeves / sweatshirt · 11 sweatshirt + jacket · 6 warm coat · below that coat, hat and scarf. It adds
umbrella (rain ≥0.5 mm or ≥40 %), layers (feels-like range ≥7°), a windproof coat (wind ≥30 km/h) and hat +
sunscreen (UV ≥6 around midday). Tune the numbers in the script to your taste.

## 12. Typing to the stick – the chat app

A page in HA's sidebar (also in the HA phone app) for writing commands instead of saying them. The text enters the
same pipeline the stick uses, just after speech-to-text – same Claude agent, same tools, same Hebrew answers.

1. Copy [`home-assistant/www/stick-chat-card.js`](../home-assistant/www/stick-chat-card.js) to
   `/config/www/stick-chat-card.js` on HA. If the `www` folder didn't exist, create it and **restart HA** once.
2. Settings → Dashboards → ⋮ → **Resources** → Add resource: `/local/stick-chat-card.js?v=1`, *JavaScript module*.
   (Or open `http://<HA>:8123/config/lovelace/resources` directly.) Raise `?v=` whenever you replace the file.
3. Settings → Dashboards → **Add dashboard** → from scratch, title `סטיק`, show in sidebar. Open it → ✏️ → ⋮ →
   **Raw configuration editor** → paste [`home-assistant/stick-chat-dashboard.yaml`](../home-assistant/stick-chat-dashboard.yaml).

- **השמע בסטיק** – also speaks each answer on the stick (off by default, remembered per browser).
- The small line under an answer shows which tools the AI used, e.g. `ac_control 22`.
- *"איזה שיר מתנגן?"* starts the stick's song mode; the result appears in the chat too.
- History is kept in the browser only (last 100 messages). Voice conversations are not shown here.

## 13. Playing music – Apple Music on the Sonos

*"תשמיע שיר של עידן רייכל"*, *"תעצור את המוזיקה"*, *"שיר הבא"*, *"תנמיך ל-20"*. Claude calls `play_music`;
Music Assistant finds the music in Apple Music and plays it on the living-room Sonos.

1. Install **Music Assistant**, add Apple Music in it, and add its integration in HA.
2. Create the script from [`home-assistant/play-music.yaml`](../home-assistant/play-music.yaml) and expose it.
   It finds the Music Assistant living-room player by itself; `player_override` picks another.
3. Un-expose the *Living Room* media players, so the AI uses only this tool.
4. Paste the updated instructions into the Claude agent. Wait a few minutes or restart HA.

Apple's sign-in expires after 180 days – authenticate again in Music Assistant.

## 14. Turning on the LG TV

*"תדליק את הטלוויזיה"* / *"תכבה את הטלוויזיה"*. The LG webOS integration can't reach a TV that is off, so an
automation wakes it with Wake-on-LAN. No change to the stick or to Claude's instructions.

1. On the TV, allow waking over the network. 2025+ models: Settings → Support → IP control settings → **Wake on LAN**;
   2017+ models: Settings → General → Mobile TV On → **Turn On Via WiFi**.
2. Add integration **Wake on LAN** with the TV's MAC address. Turn the TV off and press its button – the TV must wake.
3. Create an **automation** (not a script) from [`home-assistant/lg-tv-turn-on.yaml`](../home-assistant/lg-tv-turn-on.yaml)
   with your MAC address and TV entity id. Now the TV's own power button in HA turns it on too.
4. Expose the TV's media player entity with the alias **טלוויזיה**, then wait a few minutes or restart HA.
   If another TV entity is exposed (e.g. a streaming box), give it a clearly different alias.
   (Using §15? Then un-expose it again – TV control replaces it.)

## 15. StingTV and channels – "TV control"

*"תשים קשת 12"*, *"תעביר לספורט 5"*, *"ערוץ הבא"*, *"תפתח יוטיוב"*, *"תגביר את הטלוויזיה"*. One sentence does the whole
flow, also when everything is off. Needs §14 and the **Android TV Remote** integration for the Mi Box.

```
 "תשים קשת 12" → Claude → tool tv_control "channel 12" → answers "מעביר לקשת 12" at once
     └ background script tv_flow: LG on → Mi Box input → wake box → open StingTV → keys 1, 2
```

1. **Check that StingTV accepts number keys.** Open a live channel in StingTV, then Settings → Tools → Actions →
   *Remote: Send command*, target the Mi Box remote, YAML mode, `command: ["1", "2"]` → it must move to channel 12.
   If it only shows the number, set `keys_after_number: [DPAD_CENTER]` in tv-flow.
2. **Opening StingTV needs ADB.** Android TV Remote can't launch apps by package name since a Google Play Store change.
   On the Mi Box: Settings → Device Preferences → About → press *Build* 7 times → Developer options → **USB debugging** on.
   In HA: add integration **Android Debug Bridge** with the box's IP, port 5555; on the TV tick *Always allow* → OK.
   Check from the Mi Box home screen: *Media player: Select source* on the new entity, `source: il.co.stingtv.atv`.
3. Create the script from [`home-assistant/tv-flow.yaml`](../home-assistant/tv-flow.yaml) (id `tv_flow`, **not** exposed),
   then [`home-assistant/tv-control.yaml`](../home-assistant/tv-control.yaml) (id `tv_control`, **exposed**).
4. Un-expose the LG TV and Mi Box entities, so the AI uses only this tool.
5. Paste the updated instructions into the Claude agent. Wait a few minutes or restart HA.

- The TV and the box are found by integration; with more than one of either, fill the `*_override` variables in both scripts.
- The TV input is picked by name (*Mi Box* / *Xiaomi* / *Android*). If yours is called e.g. `HDMI 1`, set `hdmi_source`.
- Volume is the LG TV's own volume; "louder" / "quieter" = 3 steps.
- Channel numbers come from StingTV's online guide (16/12/2026) and live in the `channels` list of tv-control.

## 16. Test

Settings → Voice assistants → `עוזר עברית` → ⋮ → **Debug** shows every run (transcript, tool calls, errors).
Script traces (Scripts → script → ⋮ → Traces → *Changed variables*) show exactly what a tool received.

- "Okay Nabu, תדליק את המזגן" → "תוריד ל-22" → "מאוורר על גבוה" → "תכבה את המזגן"
- "מה שיעורי הבית של <שם> מאתמול?" / "מה המערכת של <שם> ביום ראשון?"
- Play a song near the stick → hold the front button ~1 s, or "Okay Nabu, איזה שיר מתנגן?"
- "מה מזג האוויר?" / "מה ללבוש היום?" / "צריך מטרייה מחר?" / "יהיה קר הערב?" / "מה מזג האוויר ברקפת?"
- With the TV off: "תדליק את הטלוויזיה"
- With everything off: "תשים קשת 12" → "ערוץ הבא" → "תעביר לספורט 5" → "תכבה את הטלוויזיה"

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
| Song: always "לא הצלחתי לזהות" | Look at *Last recognized song* → `audio_level_dbfs`: below about −45 the mic hears too little (raise *Mic analog gain*, bring the stick closer); near 0 it clips. Turn on *Save the last clip* in the integration options and listen to `/config/song_recognition_last.wav`. Raise the listen time |
| Song: "שירות זיהוי השירים לא זמין" / `Shazam recognition failed` in the log | HA can't reach Shazam (internet) or Shazam changed its unofficial API – update `shazamio` (bump the version in `manifest.json`) |
| Song: the stick answers with the normal assistant | The *Assistant* select wasn't switched: the pipeline name must be exactly `זיהוי שיר`, `assistant_select` must be the right entity, and "Allow the device to perform Home Assistant actions" must be on (§1.7) |
| Song: the stick stays on the song pipeline | It switches back after each run and after reconnecting; if needed, set the stick's Assistant back to `עוזר עברית` by hand |
| Song pipeline: `Anthropic API error … Invalid signature in thinking block` | The song pipeline uses a Claude agent – switch its conversation agent to **Song announcer** (§10.4) |
| Stick speaks nothing, log `ESP_ERR_HTTP_CONNECT` on `Response URL: http://<old IP>:8123/…` | HA's IP changed. Settings → System → Network → Home Assistant URL → Local network = the new IP, then **restart HA**. Reserve the Pi's IP in the router |
| Integration won't load: `Requirements for song_recognition not found` | HA couldn't install `shazamio` – check the log for the pip error; restart HA once more after a network hiccup |
| LG TV can't be turned on / shows "unavailable" when off | The Wake-on-LAN automation is missing, disabled or has the wrong entity id (§14) |
| Saving the TV automation: `triggers: This option isn't supported here` | It was pasted into a script – create it under **Automations** (§14) |
| TV: the stick says "מעביר…" but nothing happens | Scripts → *TV flow* → ⋮ → Traces shows the step it stopped at (§15) |
| TV: StingTV opens but the channel doesn't change | The number was sent too early – raise `app_load_seconds`; or StingTV opened on a menu – set `keys_before_number` (§15) |
| TV: StingTV itself doesn't open | The *Android Debug Bridge* integration is missing or not authorised on the box (§15.2). More than one ADB device: set `adb_override` in tv-flow |
| TV: "The Mi Box is offline" | The box is off or off the network. Some Xiaomi boxes can't be woken by HA after being switched off – let it sleep instead |
| Tuya smart lock unavailable | HA's Tuya integration doesn't support locks – see community "Tuya Lock Bridge" / "Tuya-BLE" (HACS) |
| Spoken reply is the whole English error | Flash the latest firmware and enable "Allow the device to perform Home Assistant actions" (§1.7) |
| Weather: "משהו השתבש" / tool returns `Weather entity … is not available` | Wrong entity id – set `weather_entity` in the script to your `weather.…` entity (Settings → Entities) |
| Chat app: `Custom element doesn't exist: stick-chat-card` | The resource isn't loaded – open `http://<HA>:8123/local/stick-chat-card.js`; 404 = wrong folder, or restart HA after creating `www`. Then hard-refresh the browser |
| Chat app: "לא נמצא עוזר בשם …" | `pipeline:` in the dashboard must match the assistant's name exactly (§5) |
| Weather: Claude answers from its own knowledge / says it has no weather | Script not exposed, or the old tool list is cached – expose *Weather report*, wait a few minutes or restart HA, re-paste the instructions |
| Weather: only daily numbers, no hours | Your weather provider has no hourly forecast – the script falls back to the daily forecast automatically |
| Stick reboots on long spoken replies (weather, a joke…), log `CRASH DETECTED … Abort` with `multi_heap` / `tlsf` asserts (`wifi_malloc`, `lwip mem_free`) | HA streams long LLM replies to the stick while still generating them, and that streaming path corrupted the heap (short replies and `tts.speak` were fine). The patched `voice_assistant` in `esphome/components` waits for the finished file – copy it to `/config/esphome/components/voice_assistant` and flash (§1.4) |
| Weather in a place: "לא מצאתי את המקום" | Open-Meteo's geocoding doesn't know that name – say a nearby town, or check Settings → Tools → Actions → *RESTful Command: weather_geocode* with the Hebrew name |
| Weather in a place: "משהו השתבש" / `Action rest_command.weather_geocode not found` | The REST commands aren't loaded – add `weather-rest-commands.yaml` to `configuration.yaml` and restart HA |
