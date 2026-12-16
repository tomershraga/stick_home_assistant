/*
 * Stick Chat – type commands to the stick's voice assistant and read the answers.
 *
 * A Home Assistant dashboard card. No build step, no dependencies, nothing leaves HA:
 * the text goes into the same Assist pipeline the stick uses, just after speech-to-text.
 *
 * Install: copy to /config/www/stick-chat-card.js and add the dashboard resource
 * /local/stick-chat-card.js (type: JavaScript module). See docs/home-assistant-setup.md §12.
 */
const VERSION = "1.0.0";

const DEFAULTS = {
  title: "סטיק",
  // Assist pipeline, by name (or id). Missing → HA's preferred pipeline.
  pipeline: "עוזר עברית",
  // The stick. Commands run "as" this device, so its area is known to the assistant.
  satellite: "assist_satellite.stick_voice_assist_satellite",
  battery: "sensor.stick_voice_battery",
  // Used when "speak on the stick" is on.
  tts_entity: "tts.google_translate_iw_com",
  speaker: "media_player.stick_voice_stick_speaker",
  speak_default: false,
  // "איזה שיר מתנגן?" – the stick listens, the result arrives on this sensor.
  song_sensor: "sensor.living_room_song_recognition_last_recognized_song",
  show_tools: true,
  suggestions: [
    "מה מזג האוויר?",
    "מה ללבוש היום?",
    "תדליק את המזגן",
    "תכבה את המזגן",
    "איזה שיר מתנגן?",
  ],
};

const HISTORY_KEY = "stick-chat-history-v1";
const SPEAK_KEY = "stick-chat-speak-v1";
const HISTORY_MAX = 100;
const SONG_WAIT_MS = 45000;

const SATELLITE_STATE = {
  idle: "מוכן",
  listening: "מקשיב",
  processing: "חושב",
  responding: "עונה",
  unavailable: "לא מחובר",
  unknown: "לא ידוע",
};

// Same test the firmware uses to keep technical errors from being read aloud.
const looksTechnical = (t) =>
  /error|sorry, i had a problem|unexpected|traceback/i.test(t);

const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      /* private mode / storage full – the chat still works */
    }
  },
};

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const icon = (name) => {
  const i = document.createElement("ha-icon");
  i.setAttribute("icon", name);
  return i;
};

const CSS = `
  :host { display: block; --stick: var(--stick-chat-accent, #81c784); }
  ha-card {
    display: flex; flex-direction: column; overflow: hidden; direction: rtl;
    height: var(--stick-chat-height, 560px); box-sizing: border-box;
  }
  header {
    display: flex; align-items: center; gap: 10px; padding: 12px 16px;
    border-bottom: 1px solid var(--divider-color);
  }
  .who { flex: 1; min-width: 0; }
  .name { font-size: 18px; font-weight: 500; color: var(--primary-text-color); }
  .state { font-size: 13px; color: var(--secondary-text-color); }
  .dot {
    display: inline-block; width: 8px; height: 8px; border-radius: 50%;
    background: var(--stick); margin-inline-end: 6px;
  }
  .dot.off { background: var(--error-color, #db4437); }
  button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; }
  button:focus-visible, textarea:focus-visible { outline: 2px solid var(--stick); outline-offset: 2px; }
  .tool {
    display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 12px;
    border-radius: 20px; color: var(--secondary-text-color); font-size: 13px; --mdc-icon-size: 20px;
  }
  .tool[aria-pressed="true"] {
    background: color-mix(in srgb, var(--stick) 25%, transparent); color: var(--primary-text-color);
  }
  .log { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  .empty { margin: auto; text-align: center; color: var(--secondary-text-color); line-height: 1.6; }
  .msg { max-width: 82%; display: flex; flex-direction: column; gap: 4px; }
  .msg.user { align-self: flex-start; }
  .msg.bot { align-self: flex-end; align-items: flex-end; }
  .bubble {
    padding: 10px 14px; border-radius: 16px; line-height: 1.45; font-size: 15px;
    white-space: pre-wrap; overflow-wrap: anywhere; color: var(--primary-text-color);
  }
  .user .bubble {
    background: color-mix(in srgb, var(--stick) 28%, transparent); border-start-start-radius: 4px;
  }
  .bot .bubble { background: var(--secondary-background-color); border-end-end-radius: 4px; }
  .bot.error .bubble { background: color-mix(in srgb, var(--error-color, #db4437) 20%, transparent); }
  .meta { font-size: 12px; color: var(--secondary-text-color); padding: 0 6px; overflow-wrap: anywhere; }
  .typing { display: inline-flex; gap: 4px; padding: 5px 0; }
  .typing i {
    width: 7px; height: 7px; border-radius: 50%; background: var(--secondary-text-color);
    animation: blink 1.2s infinite;
  }
  .typing i:nth-child(2) { animation-delay: .2s; }
  .typing i:nth-child(3) { animation-delay: .4s; }
  @keyframes blink { 0%, 60%, 100% { opacity: .25 } 30% { opacity: 1 } }
  @media (prefers-reduced-motion: reduce) { .typing i { animation: none; opacity: .6 } }
  .chips { display: flex; gap: 8px; overflow-x: auto; padding: 8px 16px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chips:empty { display: none; }
  .chip {
    flex: none; min-height: 36px; padding: 0 14px; border-radius: 18px; font-size: 14px;
    border: 1px solid var(--divider-color); color: var(--primary-text-color);
  }
  .chip:disabled { opacity: .5; cursor: default; }
  form { display: flex; align-items: flex-end; gap: 8px; padding: 8px 16px 16px; }
  textarea {
    flex: 1; min-width: 0; resize: none; box-sizing: border-box; height: 44px; max-height: 120px;
    padding: 11px 16px; border-radius: 22px; border: 1px solid var(--divider-color);
    background: var(--secondary-background-color); color: var(--primary-text-color);
    font: inherit; font-size: 16px; line-height: 20px;
  }
  .send {
    flex: none; width: 44px; height: 44px; border-radius: 50%; background: var(--stick);
    color: #10240f; display: grid; place-items: center;
  }
  .send.ready ha-icon { transform: scaleX(-1); }
`;

class StickChatCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._messages = [];
    this._run = null;
    this._conversationId = null;
  }

  static getStubConfig() {
    return {};
  }

  setConfig(config) {
    if (config.suggestions && !Array.isArray(config.suggestions)) {
      throw new Error("suggestions must be a list");
    }
    this._config = { ...DEFAULTS, ...config };
    this._speak = store.get(SPEAK_KEY, this._config.speak_default);
    this._messages = store.get(HISTORY_KEY, []);
    if (!Array.isArray(this._messages)) this._messages = [];
    this._pipelineId = undefined;
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    this._renderHeader();
    if (this._song) this._checkSong();
  }

  getCardSize() {
    return 10;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  disconnectedCallback() {
    // Leaving the page doesn't cancel a command that is already running in HA,
    // and its answer is still saved to the history.
    this._resize?.disconnect();
  }

  connectedCallback() {
    if (!this._config) return;
    if (!this._run && !this._song) {
      // Another copy of the card (popup / full page) may have added messages.
      this._messages = store.get(HISTORY_KEY, this._messages);
      this._renderLog();
    }
    this._fit();
    this._resize = new ResizeObserver(() => this._fit());
    this._resize.observe(document.documentElement);
    this._scroll();
  }

  // ── UI ────────────────────────────────────────────────────────────────────

  _build() {
    const c = this._config;
    this._stateEl = el("div", { className: "state" });
    this._speakBtn = el("button", {
      className: "tool",
      type: "button",
      title: "הקרא את התשובות גם ברמקול של הסטיק",
      onclick: () => {
        this._speak = !this._speak;
        store.set(SPEAK_KEY, this._speak);
        this._renderSpeak();
      },
    });
    const clear = el(
      "button",
      {
        className: "tool",
        type: "button",
        title: "שיחה חדשה",
        onclick: () => this._clear(),
      },
      icon("mdi:delete-sweep-outline"),
    );
    clear.setAttribute("aria-label", "שיחה חדשה");

    this._log = el("div", { className: "log" });
    this._log.setAttribute("role", "log");
    this._log.setAttribute("aria-live", "polite");

    this._chips = el(
      "div",
      { className: "chips" },
      ...(c.suggestions || []).map((text) =>
        el("button", {
          className: "chip",
          type: "button",
          textContent: text,
          onclick: () => this._send(text),
        }),
      ),
    );

    this._input = el("textarea", { rows: 1, placeholder: "כתוב פקודה או שאלה…", dir: "rtl" });
    this._input.setAttribute("aria-label", "פקודה לסטיק");
    this._input.setAttribute("enterkeyhint", "send");
    this._input.addEventListener("input", () => this._growInput());
    this._input.addEventListener("keydown", (ev) => {
      ev.stopPropagation(); // keep HA's one-letter shortcuts out of the way
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        this._submit();
      }
    });
    this._sendBtn = el("button", { className: "send", type: "submit" });

    const form = el("form", {}, this._input, this._sendBtn);
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (this._run) this._stop();
      else this._submit();
    });

    const card = document.createElement("ha-card");
    card.append(
      el(
        "header",
        {},
        el("div", { className: "who" }, el("div", { className: "name", textContent: c.title }), this._stateEl),
        this._speakBtn,
        clear,
      ),
      this._log,
      this._chips,
      form,
    );
    this.shadowRoot.replaceChildren(el("style", { textContent: CSS }), card);
    this._renderSpeak();
    this._renderBusy();
    this._renderLog();
    if (this._hass) this._renderHeader();
    if (this.isConnected) this._fit();
  }

  // Full-page ("panel") views: fill the screen. Otherwise use `height` or 560px.
  _fit() {
    const h = this._config.height;
    if (h) {
      this.style.setProperty("--stick-chat-height", typeof h === "number" ? `${h}px` : h);
      return;
    }
    const inPanel = this.closest("hui-panel-view") || this.getRootNode().host?.closest?.("hui-panel-view");
    if (!inPanel) return;
    this.style.setProperty(
      "--stick-chat-height",
      "calc(100dvh - var(--header-height, 56px) - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))",
    );
  }

  _renderHeader() {
    const s = this._hass.states;
    const state = s[this._config.satellite]?.state ?? "unavailable";
    const battery = s[this._config.battery]?.state;
    const key = `${state}|${battery}`;
    if (key === this._headerKey && this._stateEl.childNodes.length) return;
    this._headerKey = key;
    let text = SATELLITE_STATE[state] ?? state;
    if (state !== "unavailable" && battery && !isNaN(battery)) text += ` · סוללה ${Math.round(battery)}%`;
    this._stateEl.replaceChildren(
      el("span", { className: state === "unavailable" ? "dot off" : "dot" }),
      text,
    );
  }

  _renderSpeak() {
    this._speakBtn.setAttribute("aria-pressed", String(!!this._speak));
    this._speakBtn.replaceChildren(
      icon(this._speak ? "mdi:volume-high" : "mdi:volume-off"),
      "השמע בסטיק",
    );
  }

  _renderBusy() {
    const busy = !!this._run;
    this._sendBtn.replaceChildren(icon(busy ? "mdi:stop" : "mdi:send-variant"));
    this._sendBtn.classList.toggle("ready", !busy);
    this._sendBtn.setAttribute("aria-label", busy ? "עצור" : "שלח");
    for (const chip of this._chips.children) chip.disabled = busy;
  }

  _renderLog() {
    if (!this._messages.length) {
      this._log.replaceChildren(
        el("div", { className: "empty", textContent: "כתוב לסטיק כמו שהיית מדבר איתו.\nהתשובה תופיע כאן." }),
      );
      this._log.firstChild.style.whiteSpace = "pre-line";
      return;
    }
    this._log.replaceChildren(...this._messages.map((m) => this._messageEl(m)));
    this._scroll();
  }

  _messageEl(m) {
    const bubble = el("div", { className: "bubble", dir: "auto" });
    if (m.pending && !m.text) {
      bubble.append(el("span", { className: "typing" }, el("i"), el("i"), el("i")));
      bubble.setAttribute("aria-label", "חושב");
    } else {
      bubble.textContent = m.text;
    }
    const node = el("div", { className: `msg ${m.role}${m.error ? " error" : ""}` }, bubble);
    if (this._config.show_tools && m.tools?.length) {
      node.append(el("div", { className: "meta", dir: "ltr", textContent: m.tools.join("  ·  ") }));
    }
    return node;
  }

  _update(m) {
    const i = this._messages.indexOf(m);
    const old = this._log.children[i];
    if (i >= 0 && old) old.replaceWith(this._messageEl(m));
    this._scroll();
  }

  _scroll() {
    requestAnimationFrame(() => {
      if (this._log) this._log.scrollTop = this._log.scrollHeight;
    });
  }

  _growInput() {
    this._input.dir = this._input.value ? "auto" : "rtl"; // "auto" would flip the placeholder
    this._input.style.height = "44px";
    this._input.style.height = `${Math.min(this._input.scrollHeight + 2, 120)}px`;
  }

  // ── Chat ──────────────────────────────────────────────────────────────────

  _submit() {
    const text = this._input.value.trim();
    if (!text || this._run) return;
    this._input.value = "";
    this._growInput();
    this._send(text);
  }

  _clear() {
    if (this._run) this._stop();
    this._endSong();
    this._messages = [];
    this._conversationId = null;
    this._save();
    this._renderLog();
  }

  _save() {
    store.set(
      HISTORY_KEY,
      this._messages.filter((m) => !m.pending).slice(-HISTORY_MAX),
    );
  }

  async _findPipeline() {
    if (this._pipelineId !== undefined) return this._pipelineId;
    const { pipelines } = await this._hass.callWS({ type: "assist_pipeline/pipeline/list" });
    const want = this._config.pipeline;
    const found = pipelines.find((p) => p.id === want || p.name === want);
    if (want && !found) {
      throw new Error(
        `לא נמצא עוזר בשם "${want}". קיימים: ${pipelines.map((p) => p.name).join(", ")}`,
      );
    }
    this._pipelineId = found?.id ?? null;
    return this._pipelineId;
  }

  async _send(text) {
    if (this._run || !this._hass) return;
    const answer = { role: "bot", text: "", tools: [], pending: true };
    this._messages.push({ role: "user", text }, answer);
    this._save();
    this._renderLog();

    const conn = this._hass.connection;
    const run = { answer, done: false, unsub: null, song: this._hass.states[this._config.song_sensor] };
    this._run = run;
    this._renderBusy();

    run.finish = (patch = {}) => {
      if (run.done) return;
      run.done = true;
      conn.removeEventListener("disconnected", run.onDrop);
      run.unsub?.().catch(() => {});
      Object.assign(answer, patch, { pending: false });
      answer.text = answer.text.trim();
      if (!answer.text) Object.assign(answer, { text: "לא התקבלה תשובה.", error: true });
      if (this._run === run) this._run = null;
      this._save();
      this._renderBusy();
      this._update(answer);
      if (answer.tools.some((t) => t.includes("recognize_song"))) {
        // The stick's microphone is listening to the music now – never talk over it.
        this._waitForSong(run.song);
      } else if (!answer.error && !answer.stopped) {
        this._speakAnswer(answer.text);
      }
    };
    run.onDrop = () =>
      run.finish({ text: "החיבור ל-Home Assistant נותק. ייתכן שהפקודה בכל זאת בוצעה.", error: true });
    conn.addEventListener("disconnected", run.onDrop);

    try {
      const pipeline = await this._findPipeline();
      if (run.done) return;
      const msg = {
        type: "assist_pipeline/run",
        start_stage: "intent",
        end_stage: "intent",
        input: { text },
        conversation_id: this._conversationId,
      };
      if (pipeline) msg.pipeline = pipeline;
      const device = this._hass.entities?.[this._config.satellite]?.device_id;
      if (device) msg.device_id = device;
      // resubscribe: false – otherwise a reconnect would send the command a second time.
      const unsub = await conn.subscribeMessage((ev) => this._onEvent(run, ev), msg, { resubscribe: false });
      if (run.done) unsub().catch(() => {});
      else run.unsub = unsub;
    } catch (err) {
      run.finish({ text: err?.message || String(err), error: true });
    }
  }

  _onEvent(run, ev) {
    if (run.done) return;
    const { answer } = run;
    if (ev.type === "intent-progress") {
      const delta = ev.data?.chat_log_delta;
      if (!delta) return;
      if (delta.role === "assistant") run.fresh = true; // a new message, e.g. after a tool call
      if (delta.role === "tool_result") return;
      if (delta.content) {
        answer.text = run.fresh ? delta.content : answer.text + delta.content;
        run.fresh = false;
      }
      for (const call of delta.tool_calls || []) {
        const args = Object.values(call.tool_args || {}).filter((v) => v !== "" && v != null);
        answer.tools.push(
          [call.tool_name, ...args.map((v) => (typeof v === "object" ? JSON.stringify(v) : v))].join(" "),
        );
      }
      this._update(answer);
    } else if (ev.type === "intent-end") {
      const out = ev.data.intent_output;
      this._conversationId = out.conversation_id ?? null;
      const speech = out.response?.speech?.plain?.speech;
      if (speech) answer.text = speech;
      answer.error = out.response?.response_type === "error";
    } else if (ev.type === "error") {
      run.finish({ text: ev.data?.message || "משהו השתבש.", error: true });
    } else if (ev.type === "run-end") {
      run.finish();
    }
  }

  _waitForSong(before) {
    this._endSong();
    if (!before) return; // no song sensor – the result is only on the stick
    const message = { role: "bot", text: "", pending: true };
    this._messages.push(message);
    this._renderLog();
    const timer = setTimeout(
      () => this._endSong("לא התקבלה תוצאה מהסטיק. בדוק שהוא מחובר ונסה שוב."),
      SONG_WAIT_MS,
    );
    this._song = { before, message, timer };
    this._checkSong();
  }

  _checkSong() {
    const now = this._hass.states[this._config.song_sensor];
    if (!now || now.last_updated === this._song.before.last_updated) return;
    if (now.attributes.last_attempt_recognized) this._endSong(`🎵 ${now.state}`, false);
    else this._endSong("לא הצלחתי לזהות את השיר.");
  }

  _endSong(text, error = true) {
    if (!this._song) return;
    const { message, timer } = this._song;
    this._song = null;
    clearTimeout(timer);
    if (!text) {
      this._messages = this._messages.filter((m) => m !== message);
    } else {
      Object.assign(message, { text, error, pending: false });
      this._save();
    }
    this._renderLog();
  }

  _stop() {
    this._run?.finish({
      text: "הופסק. פעולות שכבר נשלחו למכשירים לא בוטלו.",
      stopped: true,
    });
  }

  async _speakAnswer(text) {
    if (!this._speak || looksTechnical(text)) return;
    const { tts_entity, speaker, satellite } = this._config;
    const note = (msg) => {
      this._messages.push({ role: "bot", text: msg, error: true });
      this._save();
      this._renderLog();
    };
    if ((this._hass.states[speaker]?.state ?? "unavailable") === "unavailable") {
      note("הסטיק לא מחובר, אז התשובה לא הושמעה.");
      return;
    }
    // Mic and speaker share one bus on the stick: don't talk over someone using it.
    if (["listening", "processing", "responding"].includes(this._hass.states[satellite]?.state)) return;
    try {
      await this._hass.callService("tts", "speak", {
        entity_id: tts_entity,
        media_player_entity_id: speaker,
        message: text,
      });
    } catch (err) {
      note(`ההשמעה בסטיק נכשלה: ${err?.message || err}`);
    }
  }
}

if (!customElements.get("stick-chat-card")) {
  customElements.define("stick-chat-card", StickChatCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "stick-chat-card",
    name: "Stick Chat",
    description: "כתיבת פקודות לעוזר של הסטיק וקבלת תשובות",
  });
  console.info(`stick-chat-card ${VERSION}`);
}
