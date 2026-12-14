---
paths:
  - "**/hooks/*.js"
  - "**/.claude/hooks/*.js"
---
# Édition d'un hook Claude Code (`~/.claude/hooks/*.js`)

Règle chargée par le harness uniquement quand tu ouvres un fichier de hook — invisible (zéro token) le reste du temps. Les hooks tournent à chaque tour : une erreur s'y propage en silence (SessionStart cassé, tool bloqué). Conventions à respecter :

- **Ne JAMAIS throw, ne jamais sortir non-zéro par accident.** Lire l'event sur stdin (`fs.readFileSync(0,'utf-8')`) dans un `try`, `JSON.parse` dans un `try/catch`. Input absent ou illisible → `process.exit(0)` silencieux. Un hook qui crash peut bloquer le tool ou le démarrage de session.
- **stdout = canal de sortie structuré, pas de logs.** Injection de contexte (SessionStart / UserPromptSubmit) : écrire `JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } })` sur stdout, rien d'autre. Tout `console.log` de debug pollue l'injection → logguer dans un `.jsonl` à part (cf. `run-log.jsonl`), jamais sur stdout.
- **Blocage (PreToolUse)** : suivre le contrat officiel (`permissionDecision: "deny"` / exit code de blocage) — vérifier `code.claude.com/docs/en/hooks` avant, ne pas deviner. Ne bloquer que sur certitude (cf. `file-collision-guard`, `port-guard`).
- **Budget de contexte** : un hook qui injecte tourne à CHAQUE session → garder la sortie courte et plafonnée (modèle `knowledge-inject.js` : `MAX_CHARS`, fraîcheur > exhaustivité). Pas d'I/O lourde ni de latence au SessionStart.
- **Idempotence + Windows** : pas d'effet de bord destructif, chemins via `path.join(os.homedir(), …)` (jamais de séparateur hardcodé), tester que `node` est dispo. Câblage dans `~/.claude/settings.json`.
- **Debug du déclenchement** : le hook `InstructionsLoaded` logue quels fichiers d'instructions (dont ces rules path-scopées) se chargent et quand.
