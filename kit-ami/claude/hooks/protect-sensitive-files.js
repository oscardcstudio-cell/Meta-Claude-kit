#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] garde en erreur interne — outil REFUSÉ par prudence (fail-closed) : ' + String((e && e.message) || e).slice(0, 200) + '\n→ corriger ce hook (ou le retirer de ~/.claude/settings.json), puis relancer.\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(2); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-closed (2026-10-28) : ce hook BLOQUE (secret, PAT, git add -A, --no-verify, worktree, remote) ; une erreur interne refuse l'outil au lieu de laisser passer
// protect-sensitive-files.js — Hook PreToolUse
// Protège les fichiers critiques : schema DB (pas de DROP), prompt Socrate, brand SD.

const fs = require('fs');

let input = '';
try { input = fs.readFileSync(0, 'utf-8'); } catch (e) { process.exit(0); }

let event;
try { event = JSON.parse(input); } catch (e) { process.exit(0); }

const toolName = event.tool_name || '';
if (!['Write', 'Edit', 'NotebookEdit'].includes(toolName)) process.exit(0);

const toolInput = event.tool_input || {};
const filePath = (toolInput.file_path || '').replace(/\\/g, '/');
const content = [toolInput.content, toolInput.new_string].filter(Boolean).join('\n');

// ── 1. Schema / migrations — bloquer les DROP ──────────────────────────────
const isSchemaFile = /shared\/schema\.(ts|js)$/.test(filePath)
  || /migrations?\/.*\.(ts|js|sql)$/.test(filePath)
  || /drizzle\/.*\.(ts|js|sql)$/.test(filePath);

if (isSchemaFile && content) {
  const dropPatterns = [
    /drop\s+column/i,
    /dropColumn/,
    /ALTER\s+TABLE\s+\S+\s+DROP\s+COLUMN/i,
    /table\.\s*drop\s*\(/i,
    // Pire qu'une colonne : la table entière (ajouté 2026-12-09, seul DROP COLUMN était vu).
    /\bDROP\s+TABLE\b/i,
    /\bTRUNCATE\b/i,
  ];
  const hit = dropPatterns.find(p => p.test(content));
  if (hit) {
    console.error(
      '[protect-sensitive-files] BLOQUÉ — suppression (DROP COLUMN / DROP TABLE / TRUNCATE) dans un fichier schema/migration.\n' +
      `Fichier : ${filePath}\n` +
      'Colonnes et tables ne se suppriment jamais — on ajoute uniquement (convention zero-downtime).\n' +
      'Si c\'est intentionnel, demande confirmation à l\'utilisateur avant de continuer.'
    );
    process.exit(2);
  }
}

// Avertissement non bloquant : additionalContext, exit 0 (seul canal non bloquant que Claude
// lit). Avant (jusqu'au 2026-12-09) : stderr + exit 1, affiché côté transcript, jamais lu.
function avertir(texte) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: texte } }));
  process.exit(0);
}

process.exit(0);
