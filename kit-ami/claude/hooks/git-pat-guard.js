#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] garde en erreur interne — outil REFUSÉ par prudence (fail-closed) : ' + String((e && e.message) || e).slice(0, 200) + '\n→ corriger ce hook (ou le retirer de ~/.claude/settings.json), puis relancer.\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(2); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-closed (2026-10-28) : ce hook BLOQUE (secret, PAT, git add -A, --no-verify, worktree, remote) ; une erreur interne refuse l'outil au lieu de laisser passer
// git-pat-guard.js — Hook PreToolUse (Bash)
// Bloque toute commande shell qui injecte un PAT GitHub dans la config/remote git.
// Comble le trou de secret-scan.js (qui ne couvre que Write/Edit, pas les commandes shell).
// Origine : BACKLOG #8 — fuite de PATs dans .git/config (10 repos), 2026-05-16.
//
// Vecteurs couverts :
//   git remote set-url ... https://<TOKEN>@github.com/...
//   git remote add ...     https://<TOKEN>@github.com/...
//   git config [url "https://<TOKEN>@github.com/"] insteadOf ...
//   git clone              https://<TOKEN>@github.com/...
//   toute commande contenant un PAT complet (ghp_ / github_pat_ / gho_ / ghs_ / ghu_)

const fs = require('fs');
const path = require('path');
const os = require('os');

const RUN_LOG = path.join(os.homedir(), '.claude', 'hooks', 'run-log.jsonl');
const appendRunLog = (() => { try { return require('./lib/run-log').appendRunLog; } catch { return (f, s) => fs.appendFileSync(f, s); } })();
function logRun(status) {
  try { appendRunLog(RUN_LOG, JSON.stringify({ hook: 'git-pat-guard', ts: new Date().toISOString(), status }) + '\n'); } catch {}
}

let input = '';
try { input = fs.readFileSync(0, 'utf-8'); } catch (e) { process.exit(0); }

let event;
try { event = JSON.parse(input); } catch (e) { process.exit(0); }

if (event.tool_name !== 'Bash') process.exit(0);

const command = event.tool_input?.command || '';
if (!command) process.exit(0);

// Patterns de PAT GitHub complets (longueur réelle = vrai token, pas un préfixe tronqué).
const PAT_PATTERNS = [
  { name: 'GitHub fine-grained PAT', regex: /github_pat_[A-Za-z0-9_]{30,}/ },
  { name: 'GitHub classic PAT (ghp_)', regex: /\bghp_[A-Za-z0-9]{30,}/ },
  { name: 'GitHub OAuth token (gho_)', regex: /\bgho_[A-Za-z0-9]{30,}/ },
  { name: 'GitHub App token (ghs_/ghu_)', regex: /\b(ghs|ghu)_[A-Za-z0-9]{30,}/ },
];

// 1) Un PAT complet apparaît dans la commande → bloquer quoi que ce soit.
const patHit = PAT_PATTERNS.find(p => p.regex.test(command));

// 2) Un credential inline dans une URL github (token@github.com) sur une commande git config/remote/clone.
//    Couvre les cas où le token serait passé via variable mais avec une forme inline suspecte.
// Options globales tolérées avant la sous-commande : `git -C <d> remote set-url …`, `git -c k=v clone …`
// passaient sans contrôle (2026-12-09).
const gitConfigCmd = /\bgit(?:\s+(?:-C\s+\S+|-c\s+\S+|--[\w-]+(?:=\S+)?))*\s+(remote\s+(set-url|add)|config|clone|submodule\s+add)\b/.test(command);
const inlineCredUrl = /https?:\/\/[^@\s/]+:?[^@\s/]*@github\.com/.test(command);
const insteadOfInjection = /insteadOf/.test(command) && /github\.com/.test(command) && inlineCredUrl;

if (patHit) {
  const msg = [
    '[git-pat-guard] PAT GitHub complet detecte dans une commande shell — BLOQUE.',
    `Type : ${patHit.name}`,
    '',
    'Ne jamais injecter de token dans une URL git. L\'auth locale passe par le keyring gh',
    '(git credential.helper=manager). Utilise des URLs propres :',
    '  git remote set-url origin https://github.com/<owner>/<repo>.git',
    'et laisse gh / le credential manager fournir le token au push.',
    '',
    'Rappel BACKLOG #8 : un PAT dans .git/config a deja fui via GitHub Secret Scanning.',
  ].join('\n');
  console.error(msg);
  logRun('blocked:pat');
  process.exit(2);
}

if (gitConfigCmd && (inlineCredUrl || insteadOfInjection)) {
  const msg = [
    '[git-pat-guard] Credential inline dans une URL github sur une commande git config/remote — BLOQUE.',
    '',
    'Pattern detecte : https://<user>:<secret>@github.com/... ou directive insteadOf avec credential.',
    'Utilise une URL propre sans credential ; le keyring gh gere l\'auth.',
  ].join('\n');
  console.error(msg);
  logRun('blocked:inline-url');
  process.exit(2);
}

logRun('pass');
process.exit(0);
