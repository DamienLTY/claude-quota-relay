// install.js --sans-redemarrage : un proxy vivant n'est PAS redemarre (T-a250, DR-1524). Le compte factice est indispensable :
// restartProxyIfRunning ne tourne que si hasToken, et sans compte ce test passerait aussi sur l'ancien code. Run: node test/sans-redemarrage.test.js
const assert = require("assert");
const fs = require("fs"), os = require("os"), p = require("path"), cp = require("child_process");

const INSTALLER = p.join(__dirname, "..", "src", "install.js");
const FAKE = "sk-ant-oat01-FAKE-TEST-TOKEN-not-real-000000";
const CFG = fs.mkdtempSync(p.join(os.tmpdir(), "cqr-sr-"));
const IDIR = p.join(CFG, "claude-quota-relay");
fs.mkdirSync(IDIR, { recursive: true });
fs.writeFileSync(p.join(IDIR, "tokens.json"), JSON.stringify({ port: 9998, tokens: [{ name: "a", token: FAKE, enabled: true }] }));
fs.writeFileSync(p.join(CFG, "settings.json"), JSON.stringify({ env: {} }));
const OFFLINE = { CQR_UPSTREAM_HOST: "127.0.0.1", CQR_UPSTREAM_PORT: "9", CQR_UPSTREAM_HTTP: "1" }; // aucune sonde reseau reelle
const install = (...extra) => cp.spawnSync(process.execPath, [INSTALLER, "--no-interactive", "--config-dir", CFG, ...extra], { encoding: "utf8", windowsHide: true, env: Object.assign({}, process.env, { CQR_SKIP_PATH_REGISTER: "1" }, OFFLINE) });
const pid = () => { try { return fs.readFileSync(p.join(IDIR, "proxy.pid"), "utf8").trim(); } catch (e) { return null; } };

assert.strictEqual(install().status, 0, "installation de depart");
const proxy = cp.spawn(process.execPath, [p.join(IDIR, "proxy.js")], { stdio: "ignore", windowsHide: true, env: Object.assign({}, process.env, OFFLINE) });
try {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { up = pid() === String(proxy.pid); if (!up) cp.spawnSync(process.execPath, ["-e", "setTimeout(()=>{},150)"], { windowsHide: true }); }
  assert.ok(up, "le proxy jetable ecrit son proxy.pid");
  const r = install("--sans-redemarrage");
  assert.strictEqual(r.status, 0, "install OK : " + r.stderr);
  assert.strictEqual(pid(), String(proxy.pid), "proxy.pid inchange : le proxy n'a pas ete redemarre");
  assert.doesNotThrow(() => process.kill(proxy.pid, 0), "le proxy jetable est toujours vivant");
  assert.ok(/proxy non redémarré/.test(r.stdout), "dit que le proxy n'est pas redemarre : " + r.stdout);
  assert.ok(!/redémarré sur le nouveau code/.test(r.stdout), "aucun faux 'redemarre'");
} finally {
  try { process.kill(proxy.pid); } catch (e) { /* deja arrete */ }
  try { const q = parseInt(pid(), 10); if (q && q !== proxy.pid) process.kill(q); } catch (e) { /* aucun autre proxy */ }
}
fs.rmSync(CFG, { recursive: true, force: true, maxRetries: 3 });
console.log("PASS — install.js --sans-redemarrage laisse le proxy en service");
