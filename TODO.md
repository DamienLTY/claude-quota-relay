# TODO
<!-- taches:v1 -->
<!-- en-clair:a-faire -->

Une case ne se coche que sur une preuve (chiffre, journal, contrôle qui échoue quand on casse).

## DR-013 — Correctif : ignorer les resets passés (2026-10-02)
- [ ] T-a1 À trancher avec l'utilisateur pour le compte ③, en 403 sans en-têtes depuis le 2026-10-01 à 08:40:02 UTC sur les deux PC : renouveler son jeton (`claude setup-token`) ou vérifier le compte sur claude.ai ; journaliser le corps des 403 si on veut la cause (hors DR-013)

## Enquête — date de reset de la statusline faussée depuis le reset offert par Anthropic (2026-10-02)
- [ ] T-a2 Reproduire le défaut sur le PC d'entreprise (état `state.json` et ce que la statusline y affiche) pour savoir ce que l'utilisateur voit exactement ; la cause du 403 du compte ③ est inconnue (corps non journalisé) ; pas de correctif avant le grill

## DR-011 — Requête retenue à travers la veille et le changement de réseau
- [ ] T-a3 Faire les essais avant correction (relais HEAD) : muette, certificat, wifi, veille ; chacun doit montrer la panne
  - certificat (4 min) : ÉCHEC du sous-agent — 11 tentatives `502 self-signed certificate` en 3 min.
  - muette (5 min) : `Request timed out.` au bout de 307 s (tentative 1/11), puis réussite à la tentative 2 (la panne a cessé avant l'épuisement des tentatives).
  - wifi coupé 3 min : l'ancien relais TIENT déjà (`ENOTFOUND` était dans sa liste) — pas de reproduction, le correctif n'y change rien.
  - veille 150 s + certificat intercepté au réveil : ÉCHEC du sous-agent — 11/11 tentatives `502 self-signed certificate`, `exitPath=error`, `durationMs=400808` (`run-veille-certificat-avant-*`, interrompu par le redémarrage du PC après ce constat).
  - veille seule (1er essai) : non concluant — le réveil auto était bloqué (`RTCWAKE`=2), PC resté endormi ~2 h 45.
- [ ] T-a4 Faire les essais après correction : mêmes essais, tous réussis
  - certificat (4 min) : RÉUSSI — 10 tentatives `NETWORK err` du relais, le sous-agent n'en a consommé aucune (`SOUS-AGENT-OK`).
  - muette (5 min) : RÉUSSI mais reprise à 180 s au lieu de 90 s (Node double le délai pendant la poignée de main TLS : 3 s demandées → 6 s mesurées) — corrigé par `idle + 1 s/32 Ko` ; À REFAIRE pour confirmer.
  - wifi coupé 3 min : RÉUSSI (l'ancien relais aussi).
  - veille + certificat au réveil : À FAIRE.
  - veille + wifi absent au réveil : À FAIRE.
- [ ] T-a5 Déployer sur ce PC (version, CHANGELOG), puis sur le portable (à faire par l'utilisateur ou par `/relais`)

## DR-012 — Le relais meurt sans trace (ECONNREFUSED, PC d'entreprise, 2026-10-01)
- [ ] T-a9 Faire coller sur le PC d'entreprise le message d'enquête (8 points, lecture seule) et reporter ici la réponse de l'agent de là-bas

### DR-012 — Exécution (plan du 2026-10-01)
- [ ] T-a10 Lire le rapport du message d'enquête du PC d'entreprise (8 points, lecture seule) pour trancher la cause ; traces encore lisibles après l'installation : `proxy.out.log` en ajout et journal Windows
- [ ] T-a11 Redémarrer sur le PC d'entreprise les sessions Claude Code ouvertes, car `CLAUDE_CODE_MAX_RETRIES` n'est lu qu'au lancement (`refreshInterval`, lui, a été pris à chaud sur ce PC)

## DR-022 — README public + clé OpenRouter (plan plans/2026-10-31-readme-public-cle-openrouter.md)

## Notes déplacées

### DR-013 — Correctif : ignorer les resets passés (2026-10-02)
Tâche de fond lancée le 2026-10-02 (1 sous-agent `ouvrier` : `src/lib.js`, nouveau test, `CHANGELOG.md`, `package.json` ; si la session meurt, relancer d'après ce plan).

### Enquête — date de reset de la statusline faussée depuis le reset offert par Anthropic (2026-10-02)
Tâches de fond lancées le 2026-10-02 (3 sous-agents `ouvrier`, lecture seule, aucun fichier modifié ; rapports dans le fil de la session — si elle meurt, relancer d'après ce plan). Pas de DR : enquête, la correction se grillera après.

### DR-011 — Requête retenue à travers la veille et le changement de réseau
Tâches de fond en cours : aucune. L'essai réel `muette apres` (2026-09-29 ~02:04) a été TUÉ par Claude Code pour pression mémoire (910 Mo libres sur 8 Go, Chrome > 2 Go) : ni réussi ni échoué, à relancer seulement sur demande de l'utilisateur, idéalement Chrome fermé. Aucun processus de test résiduel.

### DR-012 — Le relais meurt sans trace (ECONNREFUSED, PC d'entreprise, 2026-10-01)
Tâches de fond lancées le 2026-10-01 (sous-agents `ouvrier`, rapport attendu dans la conversation ; si la session meurt, les relancer) :

### DR-012 — Exécution (plan du 2026-10-01)
Tâches de fond lancées le 2026-10-01 (sous-agents `ouvrier`, fichiers disjoints ; si la session meurt, relancer d'après ce plan) :
