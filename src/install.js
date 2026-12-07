#!/usr/bin/env node
/*
 * claude-quota-relay — installer (cross-platform: macOS / Linux / Windows).
 *
 * What it does (idempotent, safe to re-run):
 *   1. Copies proxy.js / cli.js / ensure-proxy.js into <claude-config>/claude-quota-relay/
 *   2. Creates tokens.json (interactive token entry, or placeholders if non-interactive)
 *   3. Patches <claude-config>/settings.json:
 *        - env: ANTHROPIC_BASE_URL + the timeouts that make the "hold until reset" behaviour work
 *          (only when at least one real account exists -- J7B-020, DR-271; cli.js wires it at the first account)
 *        - env: ANTHROPIC_AUTH_TOKEN = first real token (Claude Code needs a token to start;
 *               the proxy rewrites the Authorization header per request anyway)
 *        - hooks.SessionStart: starts the proxy automatically on every session (portable autostart)
 *   4. Backs up settings.json before touching it.
 *
 * Flags: --port <n>   --no-interactive   --config-dir <path>   --sans-redemarrage
 *
 * Get your per-account tokens with:  claude setup-token   (run once per Claude subscription/account)
 */
"use strict";
const fs = require("fs");
const os = require("os");
const p = require("path");
const readline = require("readline");
const lib = require("./lib.js");
const setupPath = require("./setup-path.js");

// Minimal, NO_COLOR-aware console styling for a clean install experience.
const COLOR = !process.env.NO_COLOR;
const c = (code, s) => (COLOR ? "\x1b[" + code + "m" + s + "\x1b[0m" : s);
const bold = (s) => c(1, s), dim = (s) => c(90, s), green = (s) => c(32, s), yellow = (s) => c(33, s);
function section(title) { console.log("\n" + bold(title)); }
function ok(s) { console.log("  " + green("✓") + " " + s); }
function info(s) { console.log("  " + dim("· " + s)); }
function warn(s) { console.log("  " + yellow("!") + " " + s); }
// Jamais l'URL entiere : elle peut porter un mot de passe (http://user:mdp@hote), cf. proxy.js.
function hostOnly(u) { try { return new URL(u).host || "(adresse illisible)"; } catch (_) { return "(adresse illisible)"; } }

const SRC_DIR = __dirname; // repo/src
const REPO_ROOT = p.dirname(SRC_DIR);
const EXAMPLE_TOKENS = p.join(REPO_ROOT, "config", "tokens.example.json");
const { COPY_FILES } = require("./fichiers");

// Default workflow guard: warn (ask) before a Workflow when the freshest account is >=50% (5h),
// because the Workflow tool's per-agent stall can't be extended by the relay.
const WORKFLOW_GUARD_DEFAULT = { enabled: true, mode: "ask", percent: 50 };

// Default auto-compaction config: ON (native context-editing, 0 token). It only acts ON a
// switch/resume, so normal single-account use is untouched. dynamicThreshold is OPT-IN (the
// static per-model thresholds below are the switch points; the dynamic one is too aggressive
// once compaction shrinks the request anyway).
const COMPACTION_DEFAULT = {
  enabled: true, dryRun: false, mode: "native", dynamicThreshold: false,
  thresholds: { fable: 85, opus: 89, sonnet: 90, haiku: 95, default: 88 },
  keepToolUses: 10, triggerTokens: 2000, compactBeforeResume: true, compactionCooldownMs: 600000,
  // Plancher d'effacement : null = aucun (defaut de l'API). Voir buildEdit() dans compaction.js.
  clearAtLeast: null,
  // Memoire reinjectee seulement quand elle a change dans la session. false = a chaque tour.
  memoryDedup: true,
  memoryFile: ".cqr-memory.md", archiveDir: ".cqr-archive",
};

// Credits d'usage supplementaire ("extra usage") : OFF par defaut, volontairement. Ils peuvent
// etre FACTURES selon l'offre -> on ne depense jamais l'argent de quelqu'un sans accord explicite.
// `cqr credits on` les autorise ; ils ne servent alors qu'en dernier recours (plus aucun forfait).
const OVERAGE_DEFAULT = { use: false, maxPercent: 100 };
let LIVE_POLL_MIGRATED = false; // signale, en fin d'install, que la sonde continue a ete coupee

// Timeouts : voir lib.TIMEOUTS (posees par lib.brancherSettings, seulement quand un compte existe).
const STATUSLINE_REFRESH_S = 10; // la statusline tourne toutes les 10 s, meme pendant ces tentatives : elle sert de gardien du relais

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const NO_INTERACTIVE = process.argv.includes("--no-interactive") || !process.stdin.isTTY;
const CONFIG_DIR = arg("--config-dir", process.env.CLAUDE_CONFIG_DIR || p.join(os.homedir(), ".claude"));
const PORT_EXPLICIT = process.argv.includes("--port");
let PORT = String(arg("--port", "8787"));
const INSTALL_DIR = p.join(CONFIG_DIR, "claude-quota-relay");
const SETTINGS = p.join(CONFIG_DIR, "settings.json");

// One-shot prompt (open+ask+close) so it never conflicts with captureSetupToken's own readline.
function prompt1(q) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (a) => { rl.close(); res((a || "").trim()); });
  });
}

async function collectTokens() {
  const example = JSON.parse(fs.readFileSync(EXAMPLE_TOKENS, "utf8"));
  example.port = Number(PORT);
  if (NO_INTERACTIVE) {
    info("mode non-interactif : tokens.json créé avec des emplacements vides");
    info("à remplir plus tard avec : cqr login <nom> (navigateur) ou cqr set <nom> <token> (coller)");
    info("ou en éditant directement " + p.join(INSTALL_DIR, "tokens.json") + ", puis : cqr sync-env");
    return example;
  }
  section("Comptes");
  console.log("  Vous pouvez faire tourner autant de comptes Claude que vous voulez (2, 3, 5...). Pour");
  console.log("  chacun, vous vous connecterez via votre navigateur (token récupéré automatiquement) ou");
  console.log("  collerez un token que vous avez déjà — au choix, compte par compte.\n");
  let n = parseInt(await prompt1("  Combien de comptes voulez-vous faire tourner ? [2] "), 10);
  if (!Number.isFinite(n) || n < 1) n = 2;

  const tokens = [];
  for (let i = 0; i < n; i++) {
    console.log("\n  " + bold("Compte " + (i + 1) + "/" + n));
    const name = (await prompt1(`  Nom [account-${i + 1}]: `)) || `account-${i + 1}`;
    const how = (await prompt1("  Connexion automatique par navigateur, ou coller un token vous-même ? [auto/paste] [auto]: ")).toLowerCase();
    let tok;
    if (how.startsWith("p")) {
      tok = await lib.pasteTokenManually("  Collez le token pour '" + name + "' (obtenu via : claude setup-token) — sk-ant-oat01-...: ");
    } else {
      if (i > 0) await prompt1("  Déconnectez-vous du compte précédent dans votre navigateur, puis appuyez sur Entrée pour continuer... ");
      tok = await lib.captureSetupToken(); // runs `claude setup-token`, captures the token (paste fallback)
    }
    if (tok) { ok("token récupéré pour '" + name + "' (" + lib.mask(tok) + ")"); tokens.push({ name, token: tok, enabled: true }); }
    else { warn("'" + name + "' ignoré — ajoutez-le plus tard avec : cqr login " + name + " (ou cqr set " + name + " <token>)"); tokens.push({ name, token: "PASTE_TOKEN_FROM_claude_setup-token", enabled: true }); }
  }
  example.tokens = tokens;
  return example;
}

function firstRealToken(conf) {
  const t = (conf.tokens || []).find((x) => x && x.token && !/^(PASTE|REMPLACE|<)/i.test(x.token));
  return t ? t.token : null;
}

function patchSettings(conf) {
  let settings = {};
  let backupName = null;
  if (fs.existsSync(SETTINGS)) {
    const raw = fs.readFileSync(SETTINGS, "utf8").replace(/^﻿/, "");
    try { settings = JSON.parse(raw); } catch (e) { throw new Error("settings.json n'est pas un JSON valide — corrigez-le ou déplacez-le, puis relancez.\n  " + e.message); }
    const bak = SETTINGS + ".bak-" + Date.now();
    fs.writeFileSync(bak, raw, { mode: 0o600 }); // le jeton y est en clair
    backupName = p.basename(bak);
    try { require("./retention.js").garderSauvegardes(p.dirname(SETTINGS)); } catch (e) { console.error("  ! anciennes sauvegardes de settings.json non rangées : " + e.message); }   // T-a12 : 3 gardées, le reste à la corbeille
  }
  settings.env = settings.env || {};
  // J7B-020 / DR-271 : sans compte, cqr est installe mais pas branche (ni adresse locale, ni delais) ; cli.js le branche au
  // premier compte (lib.brancherPremierCompte). Une valeur deja presente n'est pas touchee : on la signale seulement.
  const tok = firstRealToken(conf);
  if (tok) lib.brancherSettings(settings, PORT);
  const staleBaseUrl = !tok && settings.env.ANTHROPIC_BASE_URL ? settings.env.ANTHROPIC_BASE_URL : null;
  // DR-048 : CLAUDE_CODE_GATEWAY_HINT_HEADERS est posee par lib.brancherSettings, donc seulement avec un compte.
  if (tok) settings.env.ANTHROPIC_AUTH_TOKEN = tok;
  // Reseau d'entreprise : si cette variable est deja presente (ex. api.anthropic.com bloque,
  // l'utilisateur passe par son propre relais), on ne la touche pas -- le proxy la lira lui-meme
  // au demarrage (voir resolveUpstream dans proxy.js). On informe juste que c'est detecte.
  const targetApiUrl = settings.env.ANTHROPIC_TARGET_API_URL || null;

  settings.hooks = settings.hooks || {};
  let hooksAdded = 0;
  // Register a command hook once (keyed by the script filename in its command).
  function registerHook(event, matcher, script) {
    settings.hooks[event] = settings.hooks[event] || [];
    if (JSON.stringify(settings.hooks[event]).includes(script)) return;
    const entry = { hooks: [{ type: "command", command: 'node "' + p.join(INSTALL_DIR, script) + '"' }] };
    if (matcher) entry.matcher = matcher;
    settings.hooks[event].push(entry);
    hooksAdded++;
  }
  registerHook("SessionStart", "startup|resume|clear", "ensure-proxy.js");          // proxy autostart
  registerHook("SessionStart", "startup|resume|clear", "memory-hook.js");           // rebuild + inject project memory
  registerHook("UserPromptSubmit", null, "memory-hook.js");                        // re-inject memory (de-duplicated)
  registerHook("PreCompact", null, "memory-hook.js");                              // rebuild memory before any compaction
  registerHook("PreToolUse", "Workflow", "cqr-workflow-guard.js");                 // workflow quota guard

  const sl = setupStatusline(settings);

  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2), { mode: 0o600 }); // le jeton y est en clair
  try { fs.chmodSync(SETTINGS, 0o600); } catch (e) { /* Windows ou FS sans modes : sans effet */ }
  return { hasToken: !!tok, backupName, hooksAdded, statusline: sl, targetApiUrl, staleBaseUrl };
}

// Add our quota status line. If the user already has one, WRAP it (save the original so our
// wrapper can call it + uninstall can restore it). Idempotent: never wraps twice.
function setupStatusline(settings) {
  const slPath = p.join(INSTALL_DIR, "statusline.json");
  const cur = settings.statusLine;
  const curCmd = (cur && (typeof cur === "string" ? cur : cur.command)) || "";
  if (curCmd.includes("cqr-statusline.js")) {
    // Installation anterieure a DR-012 : elle n'a pas la cadence. Une cadence posee a la main reste.
    if (typeof cur === "object" && cur.refreshInterval == null) cur.refreshInterval = STATUSLINE_REFRESH_S;
    return "kept";
  }
  const original = cur ? (typeof cur === "string" ? { type: "command", command: cur } : cur) : null;
  fs.writeFileSync(slPath, JSON.stringify({ original }, null, 2));
  settings.statusLine = { type: "command", command: 'node "' + p.join(INSTALL_DIR, "cqr-statusline.js") + '"', refreshInterval: STATUSLINE_REFRESH_S };
  return original ? "wrapped" : "added";
}

// Le proxy tourne peut-etre DEJA, avec l'ANCIEN code : copier les fichiers ne suffit pas, un
// process Node garde en memoire la version chargee a son demarrage. Sans ce redemarrage, une mise
// a jour reste sans effet (piege reel vecu sur un 2e PC : credits invisibles, requetes retenues,
// alors que les fichiers etaient bien a jour). On redemarre donc AUTOMATIQUEMENT s'il tourne.
// Renvoie true (redemarre), false (echec) ou null (aucun proxy en cours -> rien a faire).
function restartProxyIfRunning() {
  const pidFile = p.join(INSTALL_DIR, "proxy.pid");
  let pid = null;
  try { pid = parseInt(fs.readFileSync(pidFile, "utf8").trim(), 10); } catch (e) { return null; }
  if (!pid) return null;
  try { process.kill(pid, 0); } catch (e) { if (e.code !== "EPERM") return null; } // pas vivant -> rien
  const r = require("child_process").spawnSync(process.execPath, [p.join(INSTALL_DIR, "cli.js"), "restart"], { encoding: "utf8", windowsHide: true });
  return r.status === 0;
}

// Reponse "oui" a la question de reactivation (vide = oui : on recommande ON).
function wantsReactivate(answer) {
  const a = String(answer || "").trim().toLowerCase();
  return a === "" || a.startsWith("o") || a.startsWith("y");
}
// Credits d'usage supplementaire : de l'ARGENT peut etre en jeu -> vide = NON (l'inverse de
// la compaction, qui est gratuite). Il faut un "oui" explicite.
function wantsCredits(answer) {
  const a = String(answer || "").trim().toLowerCase();
  return a.startsWith("o") || a.startsWith("y");
}

async function main() {
  console.log(bold("claude-quota-relay") + dim("  —  installeur"));
  info(CONFIG_DIR + "  (port " + PORT + ")");

  fs.mkdirSync(INSTALL_DIR, { recursive: true });
  for (const f of COPY_FILES) fs.copyFileSync(p.join(SRC_DIR, f), p.join(INSTALL_DIR, f));
  // package.json (a la racine du depot, pas dans src/) : le relais y lit sa version pour sa ligne de demarrage (DR-012)
  fs.copyFileSync(p.join(REPO_ROOT, "package.json"), p.join(INSTALL_DIR, "package.json"));
  // DR-016 : /auth-use <n> remplace les /auth-1, /auth-2 poses a la main (figes a 2 comptes) ; on ne retire que les notres.
  const CMD_DIR = p.join(CONFIG_DIR, "commands");
  fs.mkdirSync(CMD_DIR, { recursive: true });
  // DR-019 : toutes les commandes /auth* du depot (l'autre PC n'avait pas /auth-auto, posee a la main ici)
  for (const f of fs.readdirSync(p.join(REPO_ROOT, "commands"))) fs.copyFileSync(p.join(REPO_ROOT, "commands", f), p.join(CMD_DIR, f));
  for (const old of ["auth-1.md", "auth-2.md"]) {
    const f = p.join(CMD_DIR, old);
    try { if (fs.readFileSync(f, "utf8").includes("claude-quota-relay")) fs.unlinkSync(f); } catch (e) {} // absente : rien a retirer
  }

  const tokensPath = lib.confPath(INSTALL_DIR); // ~/.etabli/cles/cqr-tokens.json s'il existe, sinon tokens.json (DR-220, repli DR-226 permanent)
  let conf, tokensLine;
  if (fs.existsSync(tokensPath)) {
    conf = JSON.parse(fs.readFileSync(tokensPath, "utf8"));
    // keep the user's custom port unless --port was explicitly passed
    if (PORT_EXPLICIT) conf.port = Number(PORT); else if (conf.port) PORT = String(conf.port); else conf.port = Number(PORT);
    // backfill any missing compaction/guard defaults (older configs gain new keys)
    conf.compaction = Object.assign({}, COMPACTION_DEFAULT, conf.compaction || {});
    conf.workflowGuard = Object.assign({}, WORKFLOW_GUARD_DEFAULT, conf.workflowGuard || {});
    conf.overage = Object.assign({}, OVERAGE_DEFAULT, conf.overage || {}); // ne reactive jamais tout seul
    // Migration de la sonde continue : 45000 etait l'ANCIEN defaut, pas un choix. On l'aligne sur
    // le nouveau (coupee : la barre d'etat est redessinee a chaque echange, pas en continu). Une
    // valeur choisie par l'utilisateur (autre que 45000) est laissee telle quelle.
    if (conf.livePollMs === 45000) { conf.livePollMs = 0; LIVE_POLL_MIGRATED = true; }
    // Migration : la compaction entre comptes est OFF (choix explicite, ou install d'avant qu'elle
    // devienne ON par defaut). On NE FORCE JAMAIS -> on DEMANDE. Non-interactif : on laisse tel quel
    // (le message final dit comment l'activer). Une config SANS bloc compaction a ete backfillee a
    // enabled:true juste au-dessus -> ne matche pas ici, donc pas de question inutile aux neufs.
    if (conf.compaction.enabled === false && !NO_INTERACTIVE) {
      const ans = await prompt1("\n  " + bold("Le compactage entre comptes est actuellement DÉSACTIVÉ sur ce PC.") +
        "\n  Le réactiver ? Il réduit les tokens à chaque changement de compte (natif Anthropic, 0 token). [O/n] ");
      if (wantsReactivate(ans)) { conf.compaction.enabled = true; conf.compaction.dryRun = false; }
    }
    lib.writeConf(tokensPath, conf);
    tokensLine = (conf.tokens || []).length + " compte(s), conservés";
  } else {
    conf = await collectTokens();
    conf.compaction = Object.assign({}, COMPACTION_DEFAULT, conf.compaction || {});
    conf.workflowGuard = Object.assign({}, WORKFLOW_GUARD_DEFAULT, conf.workflowGuard || {});
    conf.overage = Object.assign({}, OVERAGE_DEFAULT, conf.overage || {});
    lib.writeConf(tokensPath, conf);
    tokensLine = (conf.tokens || []).length + " compte(s), configurés";
  }

  // Crédits d'usage supplémentaire : proposés UNE seule fois (puis `overage.asked` empêche de
  // reposer la question à chaque mise à jour), défaut NON — ils peuvent être facturés, donc jamais
  // activés sans un oui explicite. Non-interactif : rien n'est demandé ni activé.
  if (!conf.overage.use && !conf.overage.asked && !NO_INTERACTIVE) {
    const ans = await prompt1("\n  " + bold("Utiliser vos crédits d'usage supplémentaire (« extra usage ») ?") +
      "\n  Quand PLUS AUCUN compte n'a de forfait, le relais continue sur les crédits au lieu d'attendre le" +
      "\n  reset — ils couvrent aussi la limite hebdomadaire (sinon : plusieurs jours d'attente)." +
      "\n  " + yellow("Selon votre offre Anthropic, ces crédits peuvent être facturés.") + " Modifiable après : cqr credits on|off. [o/N] ");
    conf.overage.asked = true;
    if (wantsCredits(ans)) conf.overage.use = true;
    lib.writeConf(tokensPath, conf);
  }

  const res = patchSettings(conf);
  // CQR_SKIP_PATH_REGISTER=1 is a test seam: writes the wrapper scripts but never touches the
  // real registry / shell rc file (used by the automated test suite; never set this yourself).
  const alias = setupPath.ensureAlias(INSTALL_DIR, process.env.CQR_SKIP_PATH_REGISTER ? { skipRegister: true } : undefined);

  section("Installation");
  ok("fichiers du proxy copiés (" + COPY_FILES.length + ")");
  ok("comptes : " + tokensLine);
  if (res.backupName) info("settings.json sauvegardé -> " + res.backupName);
  if (res.hasToken) ok("Claude Code configuré : routage, timeouts" + (res.hooksAdded ? ", hooks" : "") + " (tout automatique)");
  else ok("Claude Code configuré : " + (res.hooksAdded ? "hooks" : "hooks déjà en place") + ", sans routage (aucun compte : cqr installé, éteint)");
  if (res.staleBaseUrl) warn("settings.json contient déjà ANTHROPIC_BASE_URL = " + res.staleBaseUrl + " alors qu'aucun compte n'est configuré : laissé tel quel, mais Claude Code pointera sur un port muet tant que vous n'avez pas ajouté de compte (cqr add)");
  ok("statusline " + (res.statusline === "kept" ? "déjà en place" : res.statusline === "wrapped" ? "ajoutée (la vôtre est conservée)" : "ajoutée"));
  ok("commande `cqr` " + (alias.skipped ? "scripts prêts" : alias.changed ? "ajoutée à votre PATH" : "déjà disponible"));
  // --sans-redemarrage (install/cqr-etape.js, T-a250) : seuls des fichiers de hooks ont change, le proxy en service ne les charge pas.
  const restarted = res.hasToken && !process.argv.includes("--sans-redemarrage") ? restartProxyIfRunning() : null; // sans compte : eteint, rien a relancer
  if (res.hasToken && process.argv.includes("--sans-redemarrage")) info("proxy non redémarré : ses fichiers n'ont pas changé");
  if (restarted === true) ok("proxy redémarré sur le nouveau code (sinon il aurait continué avec l'ancien)");
  else if (restarted === false) warn("le proxy tournait mais n'a pas pu redémarrer — faites-le à la main : cqr restart");
  if (res.targetApiUrl) ok("réseau d'entreprise détecté (ANTHROPIC_TARGET_API_URL = " + hostOnly(res.targetApiUrl) + ") — le proxy passera automatiquement par là");

  section("Prochaines étapes");
  if (!res.hasToken) {
    console.log("  1. " + bold("Redémarrez Claude Code") + ", puis lancez : " + bold("cqr login <nom>") + " pour chaque compte.");
    info("cqr installé, éteint : il démarrera au premier compte (cqr add)");
  } else {
    console.log("  1. " + bold("Redémarrez Claude Code") + " (nécessaire pour prendre en compte les nouveaux réglages).");
  }
  if (alias.changed) console.log("  2. Ouvrez un " + bold("nouveau terminal") + " et lancez : " + bold("cqr status"));
  else console.log("  2. Lancez : " + bold("cqr status"));
  console.log("");
  if (conf.compaction && conf.compaction.enabled) info("l'auto-compaction est ACTIVE (réduit les tokens à chaque changement de compte, 0 token) — réglages : cqr compact, pour la couper : cqr compact off");
  else info("l'auto-compaction est DÉSACTIVÉE sur ce PC — pour l'activer : cqr compact on");
  if (LIVE_POLL_MIGRATED) info("la vérification de quota en continu (toutes les 45 s) est coupée : la barre d'état est redessinée par Claude Code à chaque échange, pas en continu. Les quotas sont mesurés à chaque requête et pendant une attente. Pour revenir au mode continu : cqr live 120");
  if (conf.overage && conf.overage.use) info("les crédits d'usage supplémentaire sont AUTORISÉS (utilisés seulement quand plus aucun compte n'a de forfait) — état : cqr credits");
  else info("crédits d'usage supplémentaire : NON utilisés (le proxy attend le reset). Si Anthropic vous en a donné, `cqr credits on` permet de continuer à travailler même quota hebdomadaire épuisé — voir : cqr credits");
}

if (require.main === module) main().catch((e) => { console.error("\nÉchec de l'installation : " + e.message); process.exit(1); });

module.exports = { wantsReactivate, wantsCredits };
