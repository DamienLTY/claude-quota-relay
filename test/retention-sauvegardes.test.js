// T-a12 / DR-847 : l'installeur et le desinstalleur gardent les 3 dernieres settings.json.bak-* ; les plus anciennes vont a la
// corbeille de Claude (~/.corbeille-claude/AAAA-MM-JJ/HHMMSS-<pid>-<n>-sauvegardes-cqr/ + ORIGINE.txt), jamais effacees.
// Profil jetable (HOME/USERPROFILE), contenu factice. Run: node test/retention-sauvegardes.test.js
const assert = require("assert");
const fs = require("fs"), os = require("os"), p = require("path"), cp = require("child_process");
const FAKE = "sk-ant-oat01-FAKE-TEST-TOKEN-not-real-000000";

const corbeille = (home) => {
  const r = p.join(home, ".corbeille-claude"), out = [];
  if (!fs.existsSync(r)) return out;
  for (const j of fs.readdirSync(r)) for (const l of fs.readdirSync(p.join(r, j))) for (const n of fs.readdirSync(p.join(r, j, l))) if (n !== "ORIGINE.txt") out.push(n);
  return out;
};

for (const [script, args] of [["install.js", ["--no-interactive"]], ["uninstall.js", []]]) {
  const T = fs.mkdtempSync(p.join(os.tmpdir(), "cqr-retention-"));
  const HOME = p.join(T, "home"), CFG = p.join(HOME, ".claude"), IDIR = p.join(CFG, "claude-quota-relay");
  fs.mkdirSync(IDIR, { recursive: true });
  fs.writeFileSync(p.join(CFG, "settings.json"), JSON.stringify({ env: { ANTHROPIC_AUTH_TOKEN: FAKE } }));
  fs.writeFileSync(p.join(IDIR, "tokens.json"), JSON.stringify({ port: 8787, tokens: [{ name: "a", token: FAKE, enabled: true }] }));
  for (let i = 1; i <= 5; i++) fs.writeFileSync(p.join(CFG, "settings.json.bak-" + (1700000000000 + i)), "factice " + i);
  const env = Object.assign({}, process.env, { HOME, USERPROFILE: HOME, CQR_SKIP_PATH_REGISTER: "1" });
  const r = cp.spawnSync(process.execPath, [p.join(__dirname, "..", "src", script), ...args, "--config-dir", CFG], { encoding: "utf8", env, windowsHide: true });
  assert.strictEqual(r.status, 0, script + " : " + (r.stderr || ""));
  const baks = fs.readdirSync(CFG).filter((n) => n.startsWith("settings.json.bak-"));
  assert.strictEqual(baks.length, 3, script + " : 3 copies restent, trouve " + baks.length);
  for (const n of ["bak-1700000000001", "bak-1700000000002", "bak-1700000000003"]) assert.ok(!baks.some((b) => b.endsWith(n)), script + " : " + n + " devrait etre parti");
  const c = corbeille(HOME);
  assert.strictEqual(c.length, 3, script + " : 3 anciennes copies a la corbeille (5 + la nouvelle - 3), trouve " + c.length);
  assert.ok(c.some((n) => /^1-settings\.json\.bak-1700000000001$/.test(n)), script + " : la plus ancienne est a la corbeille");
  console.log("ok " + script);
  fs.rmSync(T, { recursive: true, force: true });
}
console.log("retention-sauvegardes : ok");
