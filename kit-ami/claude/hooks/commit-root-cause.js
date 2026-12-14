#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
// commit-root-cause.js — Hook PreToolUse (Bash)
// Rappelle à Claude d'écrire « Root cause: » dans un commit de bugfix. Jamais bloquant.
//
// Canal (fix 2026-12-09) : JSON `hookSpecificOutput.additionalContext`, exit 0. Avant, le
// rappel partait sur stderr avec exit 1 ; la doc Claude Code ne fait passer à Claude que
// le stderr d'un exit 2 (bloquant). Le rappel s'affichait côté transcript, Claude ne le
// lisait pas, et la règle du meta CLAUDE.md n'avait en pratique aucun filet.
//
// Détection : message pris dans -m/--message, ou dans le fichier de -F/--file (relu depuis
// le dossier de la commande), ou dans le heredoc de `-F -`. Bornes Unicode, pas \b (en JS
// \b ignore « é » : « corrige » et « corrigé » ne se comportaient pas pareil).

const fs = require('fs');
const path = require('path');
let trouverGit;
try { ({ trouverGit } = require('./lib/commande-cwd')); } catch {}

let event;
try { event = JSON.parse(fs.readFileSync(0, 'utf-8')); } catch { process.exit(0); }
if (event.tool_name !== 'Bash') process.exit(0);

const command = String(event.tool_input?.command || '');
const base = event.cwd || process.cwd();
// cwd-de-commande : géré ici (lib/commande-cwd) pour relire un -F relatif.
const git = trouverGit
  ? trouverGit(command, 'commit', base)
  : (/\bgit\s+commit\b/.test(command) ? { index: command.search(/\bgit\s+commit\b/), cwd: base } : null);
if (!git) process.exit(0);
// Message tel que git le recevra : -m, -F fichier, -F - avec heredoc ; le segment du commit
// seulement, pas les commandes enchaînées après (lib/commit-message).
const { messageCommit, MOT_CORRECTIF } = require('./lib/commit-message');
const lu = messageCommit(command, git.index, git.cwd || base);
if (!lu || lu.ignorer) process.exit(0);   // merge conclu, amend sans message, message introuvable
const message = lu.message;

if (/root cause\s*:/i.test(message)) process.exit(0);
if (!MOT_CORRECTIF.test(message)) process.exit(0);

process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    additionalContext:
      '[commit-root-cause] Ce commit ressemble à un bugfix et son message n\'a pas de ligne « Root cause: ». ' +
      'Règle meta CLAUDE.md : « Root cause: <cause systémique en une phrase> » dans chaque commit bugfix. ' +
      'Si c\'en est un, amende le message (git commit --amend) avant de pousser ; sinon ignore ce rappel.',
  },
}));
process.exit(0);
