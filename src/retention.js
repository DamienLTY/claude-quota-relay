"use strict";
// T-a12 / DR-847 : retention des settings.json.bak-* (le jeton y est en clair). On garde les 3 plus recentes ; les autres vont a la
// corbeille de Claude, jamais supprimees. Meme mecanique que jalon/install/retention.js (copie volontaire : le relais doit tourner
// sans etabli) : ~/.corbeille-claude/AAAA-MM-JJ/HHMMSS-<pid>-<n>-sauvegardes-cqr/, elements `<k>-<nom>`, ORIGINE.txt.
const fs = require("fs");
const os = require("os");
const p = require("path");

const p2 = (n) => String(n).padStart(2, "0");

function garderSauvegardes(configDir, garder = 3) {
  const noms = fs.readdirSync(configDir).filter((n) => /^settings\.json\.bak-\d+$/.test(n))
    .sort((a, b) => Number(a.split("bak-")[1]) - Number(b.split("bak-")[1]));   // du plus ancien au plus recent
  const aDeplacer = noms.slice(0, Math.max(0, noms.length - garder));
  if (!aDeplacer.length) return [];
  const d = new Date();
  const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
  const lot = p.join(home, ".corbeille-claude", d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()),
    p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + "-" + process.pid + "-" + Math.floor(Math.random() * 32768) + "-sauvegardes-cqr");
  fs.mkdirSync(lot, { recursive: true });
  let k = 0;
  for (const nom of aDeplacer) {
    const src = p.join(configDir, nom), cible = p.join(lot, (++k) + "-" + nom);
    fs.appendFileSync(p.join(lot, "ORIGINE.txt"), k + "-" + nom + " <- " + src + "\n");   // avant le deplacement : jamais un element en corbeille sans sa trace
    try { fs.renameSync(src, cible); }
    catch (e) {
      if (e.code !== "EXDEV") throw e;
      fs.copyFileSync(src, cible);   // autre disque : copie d'abord, l'original ne part qu'apres
      fs.rmSync(src, { force: true });
    }
  }
  return aDeplacer;
}

module.exports = { garderSauvegardes };
