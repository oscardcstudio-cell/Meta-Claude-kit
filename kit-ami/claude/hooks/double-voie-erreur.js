#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
// double-voie-erreur.js — Hook PostToolUse et PostToolUseFailure (Bash)
// Garde-fou de la règle d'or « double voie sur erreur » (CLAUDE.md meta §Philosophie du bug,
// l'utilisateur 2026-07-04, 2e occurrence : règle en doc seule depuis mai, jamais appliquée).
//
// Quand une commande Bash ÉCHOUE (signatures d'erreur fortes dans la sortie), injecte le
// rappel double voie dans le contexte du modèle AU MOMENT où il traite l'erreur — le moment
// exact où il est tenté de rustiner l'exemple local :
//   (1) débloquer : contournement minimal pour continuer le travail en cours
//   (2) soigner le système : router la correction systémique (BACKLOG outil / fond)
//
// Complémentaire d'anti-recurrence-bugfix.js qui agit en AVAL (au commit) — ici on agit
// en AMONT (à l'erreur). Throttle : max 2 injections par session (sinon bruit).

const fs = require('fs');
const path = require('path');
const os = require('os');

const RUN_LOG = path.join(os.homedir(), '.claude', 'hooks', 'run-log.jsonl');
const appendRunLog = (() => { try { return require('./lib/run-log').appendRunLog; } catch { return (f, s) => fs.appendFileSync(f, s); } })();
const STATE = path.join(os.homedir(), '.claude', 'hooks', '.double-voie-state.json');
const MAX_PER_SESSION = 2;

function logRun(extra) {
  try { appendRunLog(RUN_LOG, JSON.stringify({ hook: 'double-voie-erreur', ts: new Date().toISOString(), ...extra }) + '\n'); } catch {}
}

let input = '';
try { input = fs.readFileSync(0, 'utf-8'); } catch { process.exit(0); }

let event;
try { event = JSON.parse(input); } catch { process.exit(0); }

if (event.tool_name !== 'Bash') process.exit(0);

const command = event.tool_input?.command || '';

// Faux positifs évidents : commandes de RECHERCHE dont la sortie contient « error » parce
// qu'on cherche des erreurs (grep de logs, cat d'un fichier d'erreurs, lecture de run-log).
if (/^\s*(rtk\s+)?(rg|grep|cat|head|tail|find|ls|git log|git diff|git show)\b/.test(command)) process.exit(0);

// Sortie de la commande : texte brut de stdout + stderr. Surtout pas JSON.stringify de l'objet
// entier (avant le 2026-12-09) : les retours à la ligne y deviennent « \n » littéral, et un motif
// ancré en début de ligne (`fatal:`, `panic:`) ne matchait plus qu'en tête de la toute première ligne.
let out = '';
try {
  const r = event.tool_response;
  // PostToolUseFailure (commande sortie en erreur) : pas de tool_response, l'erreur est dans `error`.
  if (typeof event.error === 'string' && event.error) out = event.error;
  if (typeof r === 'string') out = [out, r].filter(Boolean).join('\n');
  else if (r && typeof r === 'object') {
    out = [out, r.stdout, r.stderr, r.output, r.error].filter(x => typeof x === 'string' && x).join('\n');
    if (!out && Array.isArray(r.content)) out = r.content.map(c => (c && typeof c.text === 'string') ? c.text : '').join('\n');
  }
} catch { process.exit(0); }
if (!out) process.exit(0);

// Signatures d'erreur FORTES uniquement (une ligne "error" isolée dans du texte ne suffit pas).
const ERROR_SIGNATURES = [
  /Traceback \(most recent call last\)/,
  /^\s*(fatal|panic|FATAL):/m,
  /\berror\s+TS\d+/,                                   // tsc
  /npm ERR!/,
  /is not recognized as an internal or external command/,
  /command not found/,
  /\b(ENOENT|EADDRINUSE|ECONNREFUSED|EACCES|EPERM)\b/,
  /\b(SyntaxError|TypeError|ReferenceError|ModuleNotFoundError|ImportError|AttributeError|KeyError)\b\s*:/,
  /\b\d+\s+(test s?\s+)?(failed|failing)\b/i,          // runners de tests
  /UnhandledPromiseRejection/,
  /exit code [1-9]/i,
  /Error: Cannot find module/,
  /error\[E\d+\]/,                                     // rustc
];
const hit = ERROR_SIGNATURES.find(re => re.test(out));
if (!hit) process.exit(0);

// Throttle par session.
const sessionId = event.session_id || 'unknown';
let state = {};
try { state = JSON.parse(fs.readFileSync(STATE, 'utf-8')); } catch {}
const count = state[sessionId] || 0;
if (count >= MAX_PER_SESSION) { logRun({ skip: 'throttled', sessionId }); process.exit(0); }
// Garder le fichier d'état petit : ne conserver que les 20 dernières sessions.
const keys = Object.keys(state);
if (keys.length > 20) keys.slice(0, keys.length - 20).forEach(k => delete state[k]);
state[sessionId] = count + 1;
try { fs.writeFileSync(STATE, JSON.stringify(state)); } catch {}

logRun({ fired: true, sessionId, signature: String(hit).slice(0, 60), cmdHead: command.slice(0, 80) });

// Injection non-bloquante dans le contexte du modèle.
console.log(JSON.stringify({
  hookSpecificOutput: {
    // Nom repris de l'entrée : le hook est branché sur PostToolUse ET PostToolUseFailure ; une
    // réponse qui annonce un autre événement que le sien est jetée sans rien dire.
    hookEventName: event.hook_event_name || 'PostToolUse',
    additionalContext:
      'DOUBLE VOIE SUR ERREUR (règle d\'or, CLAUDE.md meta §Philosophie du bug) — une commande vient d\'échouer. ' +
      'Avant de rustiner : cette réponse doit produire DEUX sorties, pas une. ' +
      '(1) DÉBLOQUER : contournement minimal pour que le travail en cours continue. ' +
      '(2) SOIGNER LE SYSTÈME : « qu\'est-ce qui empêche que ça revienne ? » — router la correction systémique ' +
      '(amélioration de l\'outil, garde-fou, gotcha) vers le BACKLOG de l\'outil concerné ou la traiter en fond, MÊME RÉPONSE. ' +
      'Réparer seulement l\'exemple local = échec de la règle. Si l\'erreur est triviale/attendue (test rouge voulu, retry réseau), ignorer ce rappel.',
  },
}));
process.exit(0);
