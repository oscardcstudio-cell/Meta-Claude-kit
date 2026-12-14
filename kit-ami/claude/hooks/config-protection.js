#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
/**
 * PreToolUse (Write|Edit|NotebookEdit) : ralentisseur sur les configs de lint et de formatage.
 *
 * Un agent dont le lint est rouge a un raccourci : relâcher la règle (eslint, prettier,
 * biome, ruff, stylelint, markdownlint…) ou ajouter le fichier fautif à un .*ignore,
 * au lieu de corriger le code. Même famille que « un test rouge ne se corrige pas dans
 * le produit tant qu'on n'a pas établi que le test dit vrai ».
 *
 * Comportement : la PREMIÈRE modification d'une config existante, par session et par
 * fichier, est refusée avec la consigne. La seconde passe : un changement légitime
 * (nouveau plugin, nouvelle règle, montée de version) se refait tel quel et se justifie
 * dans le commit. Créer une config qui n'existe pas encore passe toujours.
 * tsconfig, vite, jest, playwright ne sont pas visés : les éditer est du travail ordinaire.
 *
 * Fail-open (garde de tête) : ce n'est pas une garde de sécurité ; une erreur interne laisse passer.
 * Désactivable : ECC_DISABLED_HOOKS contient "config-protection".
 * Origine : hook config-protection d'ECC (affaan-m/ECC, MIT), adapté le 2026-12-10
 * (blocage unique par session au lieu d'un blocage permanent).
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const PROTECTED_FILES = new Set([
  '.eslintrc', '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.json', '.eslintrc.yml', '.eslintrc.yaml',
  'eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', 'eslint.config.ts', 'eslint.config.mts', 'eslint.config.cts',
  '.prettierrc', '.prettierrc.js', '.prettierrc.cjs', '.prettierrc.json', '.prettierrc.yml', '.prettierrc.yaml',
  'prettier.config.js', 'prettier.config.cjs', 'prettier.config.mjs',
  'biome.json', 'biome.jsonc', '.biome.json', '.biome.jsonc',
  '.ruff.toml', 'ruff.toml',
  '.shellcheckrc',
  '.stylelintrc', '.stylelintrc.json', '.stylelintrc.yml', '.stylelintrc.yaml', '.stylelintrc.js', '.stylelintrc.cjs', '.stylelintrc.mjs',
  'stylelint.config.js', 'stylelint.config.cjs', 'stylelint.config.mjs', 'stylelint.config.ts', 'stylelint.config.mts', 'stylelint.config.cts',
  '.markdownlint.json', '.markdownlint.jsonc', '.markdownlint.yaml', '.markdownlint.yml', '.markdownlint.cjs', '.markdownlint.mjs', '.markdownlintrc',
  '.markdownlint-cli2.jsonc', '.markdownlint-cli2.yaml', '.markdownlint-cli2.cjs', '.markdownlint-cli2.mjs',
  // Un .*ignore fait taire un fichier sans toucher ni le code ni la config.
  '.eslintignore', '.prettierignore', '.stylelintignore', '.markdownlintignore',
]);

// Configs partagées des monorepos : eslint.config.base.mjs, .prettierrc.shared.json…
const PROTECTED_PATTERNS = [
  /^(eslint|prettier|stylelint|commitlint|oxlint)\.config(\.[A-Za-z0-9_-]+)*\.(js|mjs|cjs|ts|mts|cts)$/i,
  /^\.(eslintrc|prettierrc|stylelintrc|markdownlintrc)(\.[A-Za-z0-9_-]+)*\.(js|cjs|mjs|ts|mts|cts|json|jsonc|json5|yml|yaml|toml)$/i,
];

function isProtectedName(name) {
  return PROTECTED_FILES.has(name.toLowerCase()) || PROTECTED_PATTERNS.some(re => re.test(name));
}

function exists(p) {
  try { fs.lstatSync(p); return true; } catch (e) { return !(e && e.code === 'ENOENT'); }
}

function stateFile(sessionId) {
  const safe = String(sessionId || 'sans-session').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'sans-session';
  return path.join(os.tmpdir(), `claude-config-protection-${safe}.json`);
}

function main() {
  if ((process.env.ECC_DISABLED_HOOKS || '').includes('config-protection')) return 0;
  let input;
  try { input = JSON.parse(fs.readFileSync(0, 'utf-8') || '{}'); } catch { return 0; }
  const ti = (input && input.tool_input) || {};
  const target = ti.file_path || ti.notebook_path || '';
  if (!target || typeof target !== 'string') return 0;
  // Séparateurs / et \ quel que soit l'OS.
  const name = target.split(/[\\/]/).pop();
  if (!isProtectedName(name) || !exists(target)) return 0;

  const sf = stateFile(input.session_id);
  let seen = [];
  try { seen = JSON.parse(fs.readFileSync(sf, 'utf-8')); } catch { seen = []; }
  const key = path.resolve(target).toLowerCase();
  if (seen.includes(key)) return 0; // seconde tentative : changement assumé
  try { fs.writeFileSync(sf, JSON.stringify([...seen, key])); } catch { return 0; }

  process.stderr.write(
    `config-protection : ${name} est une config de lint ou de formatage existante. ` +
    'Si un contrôle est rouge, corrige le code, pas la règle (ni un .*ignore). ' +
    'Si le changement est légitime (plugin ajouté, nouvelle règle, montée de version, pas un relâchement), ' +
    'refais la même modification : elle passera, et dis pourquoi dans le message de commit.\n'
  );
  process.exit(2);
}

main();
process.exit(0);
