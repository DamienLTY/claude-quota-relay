// T-a8 : un relais vivant mais lent a repondre (> 800 ms) ne doit pas faire lancer un 2e relais par ensure-proxy.js.
// Faux serveur local sur un port libre (jamais 8787/8788) qui repond a /__proxy_health apres 1,2 s ; faux proxy.js = marqueur.
// Contre-epreuve : CQR_SRC = ancien src. Run: node test/ping-lent.test.js
const assert = require("assert");
const fs = require("fs"), os = require("os"), p = require("path"), http = require("http"), cp = require("child_process");
const SRC = process.env.CQR_SRC || p.join(__dirname, "..", "src");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const idir = fs.mkdtempSync(p.join(os.tmpdir(), "cqr-pinglent-"));
  fs.copyFileSync(p.join(SRC, "ensure-proxy.js"), p.join(idir, "ensure-proxy.js"));
  fs.writeFileSync(p.join(idir, "proxy.js"), 'require("fs").writeFileSync(require("path").join(__dirname, "lance.marqueur"), String(process.pid));');
  const srv = http.createServer((q, r) => { setTimeout(() => { r.statusCode = 200; r.end("ok"); }, 1200); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  fs.writeFileSync(p.join(idir, "tokens.json"), JSON.stringify({ port, tokens: [{ name: "c1", token: "sk-ant-" + "oat01-FAUX-" + "A".repeat(30), enabled: true }] }));
  const env = Object.assign({}, process.env, { CQR_SKIP_PATH_REGISTER: "1", CQR_NO_POPUP: "1" });
  const r = cp.spawnSync(process.execPath, [p.join(idir, "ensure-proxy.js")], { encoding: "utf8", timeout: 30000, windowsHide: true, env });
  await sleep(800);
  const lance = fs.existsSync(p.join(idir, "lance.marqueur"));
  srv.close(); srv.closeAllConnections && srv.closeAllConnections();
  try { fs.rmSync(idir, { recursive: true, force: true }); } catch (e) {}
  assert.strictEqual(r.status, 0, "ensure-proxy sort en 0");
  assert.ok(!lance, "relais lent mais vivant : aucun 2e relais lance");
  console.log("PASS — T-a8 ensure-proxy.js : relais lent (1,2 s) = pas de 2e relais");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
