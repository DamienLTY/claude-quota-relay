---
allowed-tools: Bash(node:*)
description: Revient au mode automatique (failover + attente selon la politique)
disable-model-invocation: true
---
!`node "$HOME/.claude/claude-quota-relay/cli.js" auto && node "$HOME/.claude/claude-quota-relay/cli.js" status`

Confirme en une phrase le retour au mode automatique, puis montre le statut.
