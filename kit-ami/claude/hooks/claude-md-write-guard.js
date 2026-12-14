#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
// claude-md-write-guard.js — Hook PreToolUse
// Avant toute édition d'un CLAUDE.md : rappel du framework de décision.
// Force Claude à classer le contenu avant d'écrire.

const fs = require('fs');
const path = require('path');

let input = '';
process.stdin.setEncoding('utf-8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  let data;
  try { data = JSON.parse(input); } catch { process.exit(0); }

  const toolInput = data.tool_input || data.input || {};
  const brut = toolInput.file_path || toolInput.path || '';

  if (!brut) process.exit(0);
  // Un chemin relatif se lit depuis le cwd de la session, pas depuis celui du hook.
  const filePath = path.resolve(data.cwd || process.cwd(), brut);

  // Un CLAUDE.md exactement (pas « NOTES-CLAUDE.md »), hors node_modules et worktrees.
  const normalized = filePath.replace(/\\/g, '/');
  if (path.basename(normalized) !== 'CLAUDE.md') process.exit(0);
  if (normalized.includes('node_modules')) process.exit(0);
  if (normalized.includes('/.claude/worktrees/')) process.exit(0);

  // Compter les lignes actuelles pour contextualiser
  let currentLines = 0;
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    currentLines = content.trimEnd().split('\n').length;   // même compte que claude-md-line-guard
  } catch {}

  const status = currentLines > 180 ? ` (⚠ déjà ${currentLines}/200 lignes)` : ` (${currentLines}/200 lignes)`;

  // additionalContext, exit 0 : seul canal non bloquant qu'un PreToolUse fait lire à Claude.
  // Avant (jusqu'au 2026-12-09) : texte brut sur stdout, affiché nulle part ; le rappel n'arrivait jamais.
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext:
    `[claude-md-write-guard] Édition CLAUDE.md${status} — classer le contenu AVANT d'écrire :\n` +
    `  • Règle → chaque décision routinière : CLAUDE.md (court)\n` +
    `  • Référence / inventaire / liste : docs/ ou CLAUDE_REFERENCE.md + pointeur\n` +
    `  • Workflow > 5 lignes : skill ou docs/\n` +
    `  • État projet / backlog : memory/\n` +
    `  • Doublon d'un CLAUDE.md parent : supprimer`,
  } }));

  process.exit(0); // 0 = avertissement, pas bloquant (le PostToolUse bloque si > 200)
});
