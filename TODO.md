# TODO
<!-- taches:v1 -->
<!-- en-clair:a-faire -->

Une case ne se coche que sur une preuve (chiffre, journal, contrôle qui échoue quand on casse).

## DR-013 — Correctif : ignorer les resets passés (2026-10-02)

## Enquête — date de reset de la statusline faussée depuis le reset offert par Anthropic (2026-10-02)

## DR-011 — Requête retenue à travers la veille et le changement de réseau

## DR-012 — Le relais meurt sans trace (ECONNREFUSED, PC d'entreprise, 2026-10-01)
- [ ] T-a9 Faire coller sur le PC d'entreprise le message d'enquête (8 points, lecture seule) et reporter ici la réponse de l'agent de là-bas

### DR-012 — Exécution (plan du 2026-10-01)
- [ ] T-a10 Lire le rapport du message d'enquête du PC d'entreprise (8 points, lecture seule) pour trancher la cause ; traces encore lisibles après l'installation : `proxy.out.log` en ajout et journal Windows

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
