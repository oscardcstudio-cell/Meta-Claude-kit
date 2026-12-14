process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] garde en erreur interne — outil REFUSÉ par prudence (fail-closed) : ' + String((e && e.message) || e).slice(0, 200) + '\n→ corriger ce hook (ou le retirer de ~/.claude/settings.json), puis relancer.\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(2); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-closed (2026-10-28) : ce hook BLOQUE (secret, PAT, git add -A, --no-verify, worktree, remote) ; une erreur interne refuse l'outil au lieu de laisser passer
require('./_hide-windows');
// git-add-guard.js — Hook PreToolUse (Bash)
//
// BLOQUE `git add -A` / `git add .` / `git add --all` / `git add -u` (et `git commit -a/-am`)
// quand AU MOINS UNE autre conversation Claude est active (<30 min) sur le même
// repo. Sous concurrence, le working tree est partagé → ces commandes aspirent le
// WIP non-committé des autres convs dans TON commit.
//
// Occurrences : 2026-06-08 (agent "docs 7→8 phases" a balayé sessions-atlas/, 8000+
// lignes) ; 2026-06-30 (git add -A a embarqué le WIP de la conv lot6 — elig-lot6.json,
// _tmp-wl.ts). ≥2 occurrences = garde-fou déterministe (doctrine meta).
//
// En SOLO (aucune autre conv active) → laisse passer : `git add -A` est légitime seul.
// 100 % disque (réutilise lib/session-scan, comme file-collision-guard) → marche en
// bypassPermissions.

const fs = require('fs');

let event;
try { event = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { process.exit(0); }

if (event.tool_name !== 'Bash') process.exit(0);
const cmd = event.tool_input?.command || '';
if (!cmd) process.exit(0);

// Détection des stages "tout le working tree", UNIQUEMENT en tête de commande
// (début, ou après && || ; | newline) — pas à l'intérieur d'un echo/quote/JSON,
// pour éviter les faux positifs sur les méta-commandes (ce qui scanne `git add`).
//   git add -A | --all | -all | . (arg isolé)   |   git commit -a | -am | --all
// args capturés jusqu'au 1er guillemet (les flags précèdent toujours le message -m "...")
// → évite de matcher "-a"/"-am" présents DANS un message de commit qui décrit la règle.
// Options globales tolérées entre `git` et la sous-commande (`git -C d add -A`, `git -c k=v commit -a`).
// Tête de commande élargie (2026-12-09) : après `then`/`do`/`else`/`{`, et derrière des variables
// d'environnement (`VAR=x git add -A`), qui passaient sans contrôle.
const HEAD = /(?:^|&&|\|\|?|;|\n|\(|\{|\b(?:then|do|else)\s)\s*(?:[A-Za-z_]\w*=\S*\s+)*git((?:\s+(?:-C\s+(?:"[^"\n]+"|'[^'\n]+'|\S+)|-c\s+\S+|--[\w-]+(?:=\S+)?))*)\s+(add|commit)\b([^\n&|;"']*)/gi;
let dangerous = false;
let dangerIdx = 0;
let m;
while ((m = HEAD.exec(cmd)) !== null) {
  const sub = m[2].toLowerCase();
  const args = m[3];
  if (sub === 'add') {
    // -A seul ou groupé (-Av, -vA), --all ; chemin « tout le dossier » (. ./ * :/) ;
    // -u / --update sans chemin précis (tous les fichiers suivis modifiés, ceux des autres convs compris).
    const mots = args.trim().split(/\s+/).filter(Boolean);
    const chemins = mots.filter(t => !t.startsWith('-'));
    const TOUT = /^(?:\.[\/\\]?|\*|:\/\*?)$/;
    const tout = mots.some(t => /^-[a-zA-Z]*A[a-zA-Z]*$/.test(t) || t === '--all' || t === '-all' || t === '--no-ignore-removal');
    const suivis = mots.some(t => /^-[a-zA-Z]*u[a-zA-Z]*$/.test(t) || t === '--update');
    if (tout || chemins.some(t => TOUT.test(t)) || (suivis && chemins.length === 0)) { dangerous = true; dangerIdx = m.index; break; }
  } else { // commit
    if (/(?:^|\s)(?:--all\b|-[a-z]*a[a-z]*\b)/.test(args)) { dangerous = true; dangerIdx = m.index; break; } // -a, -am, -av...
  }
}
if (!dangerous) process.exit(0);

// Dossier où ce git tourne vraiment (dernier `cd` qui le précède), pas le cwd de la session.
const { trouverGit, dossierCible } = require('./lib/commande-cwd');

let scan;
try {
  const base = event.cwd || process.cwd();
  const vise = trouverGit(cmd.slice(dangerIdx), '(?:add|commit)', dossierCible(cmd, dangerIdx, base));   // applique aussi `git -C`
  const cwd = vise ? vise.cwd : dossierCible(cmd, dangerIdx, base);
  const { scanProject } = require('./lib/session-scan');
  // La session courante n'est pas « une autre conversation » (elle se citait elle-même).
  scan = scanProject({ cwd, selfTranscript: event.transcript_path || '', selfSessionId: event.session_id || '' });
} catch { process.exit(0); } // pas de scan possible → ne pas bloquer (fail-open sur l'outil interne)

if (!scan || !scan.others || !scan.others.length) process.exit(0); // solo → autorisé

const who = scan.others.slice(0, 3).map((o) => `"${(o.title || o.summary || '?').slice(0, 40)}"`).join(', ');
console.error(
  `[git-add-guard] ${scan.others.length} autre(s) conversation(s) active(s) sur ce repo (${who}). ` +
  `\n\`git add -A\` / \`git add .\` / \`git commit -a\` aspire leur travail NON-COMMITTÉ dans TON commit (working tree partagé).` +
  `\n→ Stage EXPLICITEMENT tes fichiers : \`git add <chemin1> <chemin2>\`, puis vérifie \`git diff --cached --name-only\` avant de committer.` +
  `\n→ Si tu sais ce que tu fais et que c'est vraiment ton intention, relance avec les chemins explicites.`
);
process.exit(2);
