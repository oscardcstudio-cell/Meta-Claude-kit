#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
require('./_hide-windows');
// anti-recurrence-bugfix.js — Hook PostToolUse (Bash)
// Après un git commit qui ressemble à un bugfix, rappelle d'ajouter une prévention de récurrence.
//
// 2026-05-20 : refactor du filtre "déjà préventé". Ancienne version matchait des mots-clés
// dans le MESSAGE (test/invariant/validation/healthcheck) — faux positif chronique parce que
// les messages de commit un projet de trading contiennent "Validation: 79 invariants pass" pour
// rapporter le RUN des tests existants, ce qui désactivait silencieusement le hook même quand
// AUCUN nouveau test/check n'avait été ajouté. Cause racine de 4 bugfix CRITICAL sans
// healthcheck immunisant le 20/05/2026 (whale starvation 30j).
// Le nouveau filtre regarde le DIFF du commit précédent (HEAD), pas le message — un test
// touché = preuve de prévention, un message mentionnant "test" = juste du texte.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const RUN_LOG = path.join(os.homedir(), '.claude', 'hooks', 'run-log.jsonl');
const appendRunLog = (() => { try { return require('./lib/run-log').appendRunLog; } catch { return (f, s) => fs.appendFileSync(f, s); } })();
function logRun(extra) {
  try { appendRunLog(RUN_LOG, JSON.stringify({ hook: 'anti-recurrence-bugfix', ts: new Date().toISOString(), ...extra }) + '\n'); } catch {}
}

let input = '';
try { input = fs.readFileSync(0, 'utf-8'); } catch (e) { process.exit(0); }

let event;
try { event = JSON.parse(input); } catch (e) { process.exit(0); }

if (event.tool_name !== 'Bash') process.exit(0);

const command = event.tool_input?.command || '';
if (!/\bgit\b[^\n|;&]*?\scommit\b/.test(command)) process.exit(0);   // aussi `git -C d commit`, `git -c k=v commit`

// Vérifier le DIFF du dernier commit (HEAD) — pas le message.
// Un commit qui a ajouté un test/healthcheck/invariant touche obligatoirement un de ces fichiers.
// Le dépôt du commit est celui de la commande (`cd <repo> && git commit`, `git -C <repo> commit`) :
// tool_input n'a pas de champ cwd, et le cwd de la session peut être un autre dépôt.
const sessionCwd = event.cwd || process.cwd();
const commit = require('./lib/commande-cwd').trouverGit(command, 'commit', sessionCwd);
if (!commit) process.exit(0);
const cwd = commit.cwd;

// Le MESSAGE du commit, pas la commande entière : « merge » dans un message de correction ne
// dispense plus du rappel, et un `fix/…` dans un push enchaîné n'en déclenche plus un (revue PR #1).
const { messageCommit, MOT_CORRECTIF } = require('./lib/commit-message');
const lu = messageCommit(command, commit.index, cwd);
if (!lu || lu.ignorer) process.exit(0);   // merge conclu (--no-edit), amend sans message, message introuvable
if (!MOT_CORRECTIF.test(lu.message)) process.exit(0);
let preventionFiles = [];
let changed = [];
try {
  changed = execSync('git diff-tree --no-commit-id --name-only -r HEAD', {
    cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000,
  }).toString().trim().split('\n').filter(Boolean);

  // Heuristique : un fichier de prévention contient "test", "healthcheck", "invariant", ou
  // est dans tests/ / scripts/ avec un nom évocateur. Un changement de fichier source seul
  // (src/**, sans test associé) = pas de prévention.
  preventionFiles = changed.filter(f =>
    /(^|\/)(tests?|__tests__)\//.test(f) ||
    /test_critical_invariants|run_healthcheck|healthcheck|invariant/i.test(f) ||
    /\.test\.|\.spec\./.test(f)
  );
} catch (e) {
  // git diff-tree fails → ne pas bloquer, juste skip le hook
  logRun({ skip: 'git-diff-failed', err: e.message });
  process.exit(0);
}

// BACKLOG #18 — propagation gotchas cross-projet.
// Signal cross-projet = le commit touche de l'INFRA PARTAGÉE (hooks, packages, docs de
// pilotage meta). Un fix sur de l'infra partagée porte souvent une leçon transférable qui
// doit atterrir dans GOTCHAS.md. Détection diff-based (comme le reste du hook) → fiable,
// non-bloquant. On ne "force" pas l'écriture (un Stop hook ne sait pas détecter
// sémantiquement une leçon) : on rappelle au bon moment, comme la discipline prévention.
const touchedGotchas = changed.some(f => /(^|\/)GOTCHAS\.md$/i.test(f) || /(^|\/)gotchas\/[^/]+\.md$/i.test(f));
const crossProjectSignal = changed.some(f =>
  /(^|\/)\.claude\/hooks\//i.test(f) ||
  /(^|\/)packages\//i.test(f) ||
  /(^|\/)(CLAUDE|GOTCHAS|llms)\.(md|txt)$/i.test(f) ||
  /(^|\/)CLAUDE_[A-Z_]+\.md$/.test(f)
);

// Rappels pour Claude : additionalContext (exit 0). Avant (jusqu'au 2026-12-09) ils partaient
// sur stderr avec exit 0, que Claude ne lit jamais (doc Claude Code) : le hook ne servait à rien.
const rappels = [];
if (preventionFiles.length > 0) {
  // Au moins un fichier de prévention touché — discipline prévention respectée.
  logRun({ ok: true, files: preventionFiles });
} else {
  logRun({ warn: 'no-prevention-files', cmdHead: command.slice(0, 80) });
  rappels.push(
    '[anti-récurrence] Bugfix committé SANS test/healthcheck/invariant ajouté.\n' +
    'Règle doctrine 1 (CLAUDE_BUG_DOCTRINE.md) : chaque bug doit immuniser le projet.\n' +
    '  → bug reproductible       : ajouter un test\n' +
    '  → type/valeur inattendue  : assertion ou validation d\'entrée\n' +
    '  → config silencieuse      : check dans scripts/run_healthcheck.js\n' +
    '  → ordre d\'opération       : guard clause ou invariant dans tests/test_critical_invariants.mjs\n' +
    '  → comportement non-évident : gotcha dans llms.txt ou GOTCHAS.md\n' +
    'Ajouter le check dans un commit séparé ou dans un --amend (si pas encore pushé).\n' +
    'Vrai positif vs faux positif : ce hook regarde le DIFF (pas le message). Si tu lis ça,\n' +
    'aucun fichier de tests/healthcheck/invariant n\'a été touché par le commit.'
  );
}

// Rappel propagation gotcha (indépendant de la discipline prévention ci-dessus).
if (crossProjectSignal && !touchedGotchas) {
  logRun({ warn: 'cross-project-no-gotcha', changed: changed.slice(0, 10) });
  rappels.push(
    '[propagation-gotcha] Fix sur infra PARTAGÉE (hooks/packages/docs meta) sans entrée GOTCHAS.md.\n' +
    'Si ce fix porte une leçon transférable à d\'autres projets de la machine →\n' +
    'ajouter un gotcha dans le `GOTCHAS.md` de ton workspace (symptôme · cause · règle · origine).\n' +
    'Si la leçon est purement locale à ce projet, ignorer ce rappel.'
  );
}

if (rappels.length) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: rappels.join('\n\n') } }));
}
process.exit(0);
