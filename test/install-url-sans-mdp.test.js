// Audit 3 (T-a78) : install.js n'affiche jamais ANTHROPIC_TARGET_API_URL en entier (mot de passe possible
// dans http://user:mdp@hote) ; seulement hote:port. Run: node test/install-url-sans-mdp.test.js
const assert = require("assert");
const fs = require("fs"), os = require("os"), p = require("path"), cp = require("child_process");

function installe(url) {
  const CFG = fs.mkdtempSync(p.join(os.tmpdir(), "cqr-url-"));
  fs.writeFileSync(p.join(CFG, "settings.json"), JSON.stringify({ env: { ANTHROPIC_TARGET_API_URL: url } }));
  const r = cp.spawnSync(process.execPath, [p.join(__dirname, "..", "src", "install.js"), "--no-interactive", "--config-dir", CFG],
    { encoding: "utf8", windowsHide: true, env: Object.assign({}, process.env, { CQR_SKIP_PATH_REGISTER: "1" }) });
  fs.rmSync(CFG, { recursive: true, force: true });
  assert.strictEqual(r.status, 0, "installer exits 0: " + (r.stderr || ""));
  return r.stdout + r.stderr;
}

let out = installe("http://user:secret@proxy.exemple:8080/");
assert.ok(/réseau d'entreprise détecté/.test(out), "la ligne reseau d'entreprise est affichee");
assert.ok(!/secret/.test(out), "le mot de passe n'apparait pas");
assert.ok(!/user:/.test(out), "l'identifiant n'apparait pas");
assert.ok(/proxy\.exemple:8080/.test(out), "hote:port affiches");

out = installe("pas une url secret");
assert.ok(!/secret/.test(out), "URL illisible : rien d'echappe");
assert.ok(/adresse illisible/.test(out), "URL illisible signalee");
console.log("PASS — install.js n'affiche pas l'URL entiere");
