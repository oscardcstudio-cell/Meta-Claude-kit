#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] garde en erreur interne — outil REFUSÉ par prudence (fail-closed) : ' + String((e && e.message) || e).slice(0, 200) + '\n→ corriger ce hook (ou le retirer de ~/.claude/settings.json), puis relancer.\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(2); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-closed (2026-10-28) : ce hook BLOQUE (secret, PAT, git add -A, --no-verify, worktree, remote) ; une erreur interne refuse l'outil au lieu de laisser passer
// secret-scan.js — Hook PreToolUse
// Bloque Write/Edit si le contenu ressemble a un token/secret hardcode.
// Reference : https://www.aitmpl.com/blog/security-hooks-secrets/

const fs = require('fs');

let input = '';
try {
  input = fs.readFileSync(0, 'utf-8'); // stdin
} catch (e) {
  process.exit(0);
}

let event;
try {
  event = JSON.parse(input);
} catch (e) {
  process.exit(0);
}

const toolName = event.tool_name || '';
if (!['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(toolName)) {
  process.exit(0);
}

const toolInput = event.tool_input || {};
const filePath = toolInput.file_path || '';
const contentFields = [
  toolInput.content,
  toolInput.new_string,
  toolInput.new_source,
  // MultiEdit : chaque remplacement porte son propre new_string.
  ...(Array.isArray(toolInput.edits) ? toolInput.edits.map(e => e && e.new_string) : []),
].filter(s => typeof s === 'string' && s);

if (contentFields.length === 0) process.exit(0);

// Exceptions : fichiers dedies aux credentials ou doc qui parlent des secrets
const allowedPatterns = [
  /\.env(\..+)?$/,
  /\.env\.example$/,
  /\.claude[\\/]settings.*\.json$/,
  /hooks[\\/]secret-scan\.js$/,
  /credentials\.json$/,
  /README.*secrets?.*\.md$/i,
  /SECURITY\.md$/i,
];
if (allowedPatterns.some(p => p.test(filePath))) {
  process.exit(0);
}

// Patterns de detection
const secretPatterns = [
  // API tokens generiques
  { name: 'GitHub token', regex: /\bghp_[A-Za-z0-9]{30,}/ },
  { name: 'GitHub fine-grained PAT', regex: /\bgithub_pat_[A-Za-z0-9_]{30,}/ },
  { name: 'GitHub OAuth', regex: /\bgho_[A-Za-z0-9]{30,}/ },
  { name: 'GitHub App token', regex: /\b(ghu|ghs)_[A-Za-z0-9]{30,}/ },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'AWS Secret Key', regex: /aws(.{0,20})?['\"][0-9a-zA-Z/+]{40}['\"]/i },
  { name: 'Anthropic API key', regex: /\bsk-ant-[a-zA-Z0-9_-]{20,}/ },
  { name: 'OpenAI API key', regex: /\bsk-(?:proj-)?[a-zA-Z0-9]{20,}/ },
  // Fournisseurs supplémentaires absents de la liste d'origine (ajoutés 2026-12-09).
  { name: 'OpenRouter API key', regex: /\bsk-or-v1-[a-f0-9]{40,}/ },
  // Clé aléatoire base62 : au moins une majuscule et un chiffre. Sans ça, un identifiant snake_case
  // (`re_validate_emailaddressformatter`) était refusé comme clé (revue PR #1, garde fail-closed).
  { name: 'Resend API key', regex: /\bre_(?=[A-Za-z0-9_]*[A-Z])(?=[A-Za-z0-9_]*\d)[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/ },
  { name: 'Hugging Face token', regex: /\bhf_[A-Za-z0-9]{30,}/ },
  { name: 'Stripe secret key', regex: /\b(sk|rk)_(test|live)_[a-zA-Z0-9]{20,}/ },
  { name: 'Stripe publishable key', regex: /\bpk_(test|live)_[a-zA-Z0-9]{20,}/ },
  { name: 'Slack token', regex: /\bxox[baprs]-[0-9a-zA-Z-]{10,}/ },
  { name: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Private key (RSA/EC/OPENSSH)', regex: /-----BEGIN (RSA|EC|OPENSSH|PGP|DSA) PRIVATE KEY-----/ },
  { name: 'JWT', regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  // Secrets assignes
  { name: 'Hardcoded password', regex: /\b(password|passwd|pwd)\s*[:=]\s*['\"][^'\"\s]{8,}['\"]/i },
  { name: 'Hardcoded api_key', regex: /\b(api[_-]?key|apikey|api[_-]?secret)\s*[:=]\s*['\"][a-zA-Z0-9_\-]{16,}['\"]/i },
];

const hits = [];
for (const content of contentFields) {
  for (const { name, regex } of secretPatterns) {
    const match = content.match(regex);
    if (match) {
      hits.push(`${name} : ${match[0].slice(0, 40)}...`);
    }
  }
}

if (hits.length > 0) {
  const msg = [
    '[secret-scan] Secret potentiel detecte — ecriture bloquee.',
    `Fichier : ${filePath}`,
    'Matches :',
    ...hits.map(h => '  - ' + h),
    '',
    'Si c\'est un faux positif, le fichier doit etre dans .env / credentials.json / SECURITY.md,',
    'ou passer par une variable d\'environnement.',
  ].join('\n');
  // Exit 2 = block + show stderr to Claude
  console.error(msg);
  process.exit(2);
}

process.exit(0);
