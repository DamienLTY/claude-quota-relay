"use strict";
// Liste des fichiers copies par install.js, partagee avec install/cqr-etape.js d'etabli (T-a250, DR-1524).
const COPY_FILES = ["proxy.js", "cli.js", "ensure-proxy.js", "lib.js", "compaction.js", "free-compact.js", "entreprise.js", "ancre.js", "sonde-sse.js", "memory-hook.js", "anticipe.js", "cqr-statusline.js", "cqr-workflow-guard.js"];
// Lus seulement par des processus courts (hooks, CLI), jamais par le proxy en service : les recopier sans le redemarrer est sur.
// Tout fichier absent de cette liste (package.json compris, et tout fichier futur) compte comme charge par le proxy.
const COTE_HOOKS = ["ensure-proxy.js", "memory-hook.js", "cqr-statusline.js", "cqr-workflow-guard.js", "cli.js"];
module.exports = { COPY_FILES, COTE_HOOKS };
