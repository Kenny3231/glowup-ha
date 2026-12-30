#!/usr/bin/env node
// Client + CLI minimal pour l'API locale de GlowUp TV (Node 18+, aucune dépendance).
//   GLOWUP_HOST=192.168.1.50 GLOWUP_TOKEN=... node tools/glowup.mjs info
import { pathToFileURL } from "node:url";

export class GlowUpError extends Error {
  constructor(status, body) {
    super(body?.detail || body?.error || `HTTP ${status}`);
    this.status = status;
    this.code = body?.error;
  }
}

export class GlowUp {
  constructor(host, token, port = 8765) {
    this.base = `http://${host.includes(":") ? `[${host}]` : host}:${port}/api/v1`;
    this.token = token;
  }

  async #req(method, path, body) {
    const headers = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(this.base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new GlowUpError(res.status, data);
    return data;
  }

  health = () => this.#req("GET", "/health");
  pair = (code, client = "glowup-js") => this.#req("POST", "/pair", { code, client });
  info = () => this.#req("GET", "/info");
  apps = () => this.#req("GET", "/apps");
  toast = (text, icon, seconds) =>
    this.#req("POST", "/actions/toast", {
      text,
      ...(icon ? { icon } : {}),
      ...(seconds !== undefined ? { seconds } : {}),
    });
  launch = (pkg) => this.#req("POST", "/actions/launch", { package: pkg });
  home = () => this.#req("POST", "/actions/home", {});
}

const HELP = `glowup.mjs <commande> [args]   (env : GLOWUP_HOST, GLOWUP_TOKEN, GLOWUP_PORT)
  pair <code>                      échange le code de la TV contre un token
  health | info | apps             état et applications lançables
  toast "texte" [icône] [secondes] notification sur l'accueil (0 à 30 s)
  launch <package> | home          lance une app / revient à l'accueil`;

async function main([cmd, ...a]) {
  const host = process.env.GLOWUP_HOST;
  if (!cmd || cmd === "help" || !host) return console.log(HELP + (host ? "" : "\n\n⚠ GLOWUP_HOST non défini"));
  const tv = new GlowUp(host, process.env.GLOWUP_TOKEN, Number(process.env.GLOWUP_PORT) || 8765);
  const out = (v) => console.log(JSON.stringify(v, null, 2));
  const cmds = {
    pair: async () => out(await tv.pair(a[0])),
    health: async () => out(await tv.health()),
    info: async () => out(await tv.info()),
    apps: async () => out(await tv.apps()),
    toast: async () => out(await tv.toast(a[0], a[1], a[2] === undefined ? undefined : Number(a[2]))),
    launch: async () => out(await tv.launch(a[0])),
    home: async () => out(await tv.home()),
  };
  if (!cmds[cmd]) throw new Error(`Commande inconnue : ${cmd}`);
  await cmds[cmd]();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
