#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
// claude-md-line-guard.js — Hook PostToolUse
// Vérifie que tout CLAUDE.md édité respecte la limite de 200 lignes.
// Si dépassement : output un message bloquant pour que Claude corrige immédiatement.

const fs = require('fs');
const path = require('path');

let input = '';
process.stdin.setEncoding('utf-8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  let data;
  try { data = JSON.parse(input); } catch { process.exit(0); }

  // Récupérer le file_path selon la structure du tool_input
  const toolInput = data.tool_input || data.input || {};
  const brut = toolInput.file_path || toolInput.path || '';

  if (!brut) process.exit(0);
  // Un chemin relatif se lit depuis le cwd de la session, pas depuis celui du hook.
  const filePath = path.resolve(data.cwd || process.cwd(), brut);

  // Vérifier que c'est bien un CLAUDE.md (pas « NOTES-CLAUDE.md », pas node_modules, pas un worktree)
  const normalized = filePath.replace(/\\/g, '/');
  if (path.basename(normalized) !== 'CLAUDE.md') process.exit(0);
  if (normalized.includes('node_modules')) process.exit(0);
  if (normalized.includes('/.claude/worktrees/') || normalized.includes('\\.claude\\worktrees\\')) process.exit(0);

  // Compter les lignes
  let lineCount = 0;
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    lineCount = content.trimEnd().split('\n').length;
  } catch {
    process.exit(0); // fichier inaccessible, pas bloquant
  }

  if (lineCount > 200) {
    const limit = 200;
    const over = lineCount - limit;
    console.error(
      `\n[claude-md-line-guard] ALERTE : ${path.basename(path.dirname(filePath))}/CLAUDE.md ` +
      `dépasse la limite (${lineCount} lignes, +${over} au-dessus de ${limit}).\n` +
      `Règle meta CLAUDE.md : CLAUDE.md < 200 lignes. Contenu de référence/inventaire → docs/ ou skill.\n` +
      `→ Identifier et déplacer le contenu hors-spec AVANT de continuer.\n`
    );
    process.exit(2); // exit 2 = signal bloquant pour Claude Code
  }

  process.exit(0);
});
