/* Carte Lovelace GlowUp TV : état, applications lançables, accueil et messages (toast).
 *
 * Chargée automatiquement par l'intégration (aucune ressource à ajouter). L'éditeur visuel active ou non chaque section.
 * Les données (infos, apps) viennent du service glowup.get_data.
 *
 *   type: custom:glowup-card
 *   title: Salon                  # facultatif
 *   device_id: abcdef…            # facultatif (plusieurs TV)
 *   show_status: true             # toutes les sections ci-dessous : true par défaut, false pour les masquer
 *   show_apps: true
 *   show_toast: true
 */
const SECTIONS = {
  show_status: "État de la TV",
  show_apps: "Applications lançables",
  show_toast: "Envoyer un message (toast)",
};

const CSS = `
:host{display:block}
ha-card{padding:16px;background:#080C1A;color:#EEF2FA;border:1px solid rgba(255,255,255,.16);border-radius:18px;font-family:Outfit,system-ui,sans-serif}
.head{display:flex;justify-content:space-between;align-items:center;gap:8px}
h2{margin:0;font:300 26px Fraunces,Georgia,serif}
h3{margin:18px 0 6px;font-size:13px;font-weight:500;color:#C9D2E3;text-transform:uppercase;letter-spacing:.06em}
.st{display:flex;align-items:center;gap:8px;color:#C9D2E3;font-size:14px;margin-top:4px}
.dot{width:10px;height:10px;border-radius:50%;background:#8896B0;flex:none}
.dot.on{background:#7FD1B9}.dot.off{background:#FF6B6B}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
button,input{font:inherit;color:#EEF2FA;background:#03060F;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:8px 12px;min-height:40px}
button{cursor:pointer}
button:hover{border-color:#7FD8FF}
button:focus-visible,input:focus-visible{outline:2px solid #7FD8FF;outline-offset:2px}
input{flex:1 1 140px;min-width:0}
input.sm{flex:0 0 80px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-top:8px}
.grid button{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.msg{min-height:18px;font-size:13px;color:#C9D2E3;margin-top:12px}
.msg.err{color:#FF6B6B}
.hide{display:none}
`;

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(Boolean));
  return e;
};

class GlowUpCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("glowup-card-editor");
  }

  static getStubConfig() {
    return { title: "GlowUp TV" };
  }

  setConfig(config) {
    this._config = config;
    this._built = false;
    this._data = null;
    this._loaded = false;
  }

  getCardSize() {
    return 4;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._paintStatus();
    if (!this._loaded) {
      this._loaded = true;
      this._load();
    }
  }

  _on(key) {
    return this._config[key] !== false;
  }

  _ents() {
    const mine = Object.entries(this._hass.entities || {})
      .filter(([, e]) => e.platform === "glowup" && (!this._config.device_id || e.device_id === this._config.device_id))
      .map(([id, e]) => ({ id, dev: e.device_id }));
    const of = (d) => mine.find((m) => m.id.startsWith(d + "."));
    return { online: of("binary_sensor"), version: of("sensor") };
  }

  _target() {
    const dev = this._config.device_id || this._ents().online?.dev;
    return dev ? { device_id: dev } : {};
  }

  async _load() {
    try {
      const res = await this._hass.callWS({
        type: "call_service",
        domain: "glowup",
        service: "get_data",
        service_data: this._target(),
        return_response: true,
      });
      this._data = res.response?.tvs?.[0] || null;
      this._say(this._data ? "" : "Aucune TV GlowUp trouvée.", !this._data);
      const errs = Object.entries(this._data?.errors || {});
      if (errs.length) this._say(errs.map(([k, v]) => `${k} : ${v}`).join(" · "), true);
    } catch (e) {
      this._data = null;
      this._say(`Lecture impossible : ${e.message || e.code || e}`, true);
    }
    this._paint();
  }

  async _glow(service, data, okText) {
    try {
      await this._hass.callService("glowup", service, { ...this._target(), ...data });
      this._say(okText);
    } catch (e) {
      this._say(e.message || String(e), true);
    }
  }

  _say(text, err = false) {
    const m = this.shadowRoot?.querySelector(".msg");
    if (!m) return;
    m.textContent = text;
    m.className = "msg" + (err ? " err" : "");
  }

  _build() {
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    root.innerHTML = "";
    const cfg = this._config;
    const q = {};
    const sec = (key, title, ...kids) => el("div", { class: this._on(key) ? "" : "hide" }, el("h3", { text: title }), kids);

    q.dot = el("span", { class: "dot" });
    q.status = el("span");
    const refresh = el("button", { type: "button", "aria-label": "Rafraîchir", text: "↻", onclick: () => this._load() });
    const head = el("div", { class: "head" }, el("h2", { text: cfg.title || "GlowUp TV" }), refresh);
    const status = el("div", { class: this._on("show_status") ? "st" : "hide" }, q.dot, q.status);

    q.search = el("input", { placeholder: "Filtrer les apps", "aria-label": "Filtrer les apps", oninput: () => this._paintApps() });
    q.apps = el("div", { class: "grid" });
    const home = el("button", { type: "button", text: "Accueil", onclick: () => this._glow("go_home", {}, "Retour à l'accueil.") });

    q.tText = el("input", { placeholder: "Texte", "aria-label": "Texte du message" });
    q.tIcon = el("input", { placeholder: "mdi:bell", "aria-label": "Icône", style: "flex:0 1 130px" });
    q.tSec = el("input", { class: "sm", type: "number", min: "0", max: "30", value: "6", "aria-label": "Secondes", title: "0 = persistant" });
    const tSend = el("button", {
      type: "button",
      text: "Envoyer",
      onclick: () => {
        const text = q.tText.value.trim();
        if (!text) return this._say("Écris un texte.", true);
        const secVal = q.tSec.value === "" ? 6 : Number(q.tSec.value);
        const data = { text, seconds: Number.isFinite(secVal) ? secVal : 6 };
        if (q.tIcon.value.trim()) data.icon = q.tIcon.value.trim();
        this._glow("toast", data, "Message envoyé.");
      },
    });

    root.append(
      el("style", { text: CSS }),
      el(
        "ha-card",
        {},
        head,
        status,
        sec("show_apps", "Applications", el("div", { class: "row" }, q.search, home), q.apps),
        sec("show_toast", "Message (toast)", el("div", { class: "row" }, q.tText, q.tIcon, q.tSec, tSend)),
        el("div", { class: "msg", role: "status" })
      )
    );
    this._q = q;
    this._built = true;
  }

  _paintStatus() {
    if (!this._built) return;
    const h = this._hass, e = this._ents(), q = this._q;
    const online = e.online ? h.states[e.online.id]?.state : this._data ? "on" : undefined;
    const version = (e.version && h.states[e.version.id]?.state) || this._data?.info?.version;
    q.dot.className = "dot " + (online === "on" ? "on" : online === "off" ? "off" : "");
    q.status.textContent = !e.online && !this._data
      ? "Aucune entité GlowUp trouvée"
      : `${online === "off" ? "Hors ligne" : "En ligne"}${version && !["unknown", "unavailable"].includes(version) ? ` · launcher ${version}` : ""}`;
  }

  _paint() {
    if (!this._built) return;
    this._paintStatus();
    this._paintApps();
  }

  _paintApps() {
    const q = this._q, f = q.search.value.trim().toLowerCase();
    q.apps.innerHTML = "";
    const apps = (this._data?.apps || []).filter((a) => !f || `${a.label} ${a.package}`.toLowerCase().includes(f));
    for (const a of apps) {
      q.apps.append(el("button", { type: "button", text: a.label || a.package, title: a.package, onclick: () => this._glow("launch_app", { package: a.package }, `${a.label || a.package} lancée.`) }));
    }
    if (!apps.length) q.apps.append(el("span", { class: "st", text: this._data ? "Aucune app" : "…" }));
  }
}

class GlowUpCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
  }

  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => ({ title: "Titre", device_id: "TV (si plusieurs)", ...SECTIONS }[s.name] || s.name);
      this._form.addEventListener("value-changed", (e) => {
        const config = { ...this._config, ...e.detail.value };
        for (const k of ["title", "device_id"]) if (!config[k]) delete config[k];
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.append(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = [
      { name: "title", selector: { text: {} } },
      { name: "device_id", selector: { device: { integration: "glowup" } } },
      ...Object.keys(SECTIONS).map((name) => ({ name, selector: { boolean: {} } })),
    ];
    this._form.data = { ...Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, true])), ...this._config };
  }
}

customElements.define("glowup-card", GlowUpCard);
customElements.define("glowup-card-editor", GlowUpCardEditor);
window.customCards = window.customCards || [];
window.customCards.push({ type: "glowup-card", name: "GlowUp TV", description: "État, applications, accueil et messages (toast) de la TV GlowUp" });
