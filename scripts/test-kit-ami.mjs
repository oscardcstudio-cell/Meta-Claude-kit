#!/usr/bin/env node
// Test de fumée du kit-ami : installe dans un dossier temporaire, vérifie la fusion de
// settings.json (sans doublon, sans écraser l'existant) puis fait tourner chaque hook.
// Usage : node scripts/test-kit-ami.mjs        (exit 1 au premier écart)
import { spawnSync } from 'child_process'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit-ami')
const home = mkdtempSync(join(tmpdir(), 'kit-ami-'))
const target = join(home, '.claude')
mkdirSync(target, { recursive: true })
writeFileSync(join(target, 'settings.json'), JSON.stringify({
  model: 'opus', permissions: { defaultMode: 'default', deny: ['Bash(foo)'] },
  hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] },
}))

let ko = 0
const check = (nom, ok, detail = '') => { console.log(`${ok ? 'OK' : 'KO'}  ${nom}${ok ? '' : ' ' + detail}`); if (!ok) ko++ }

// Installation deux fois : la seconde ne doit rien dupliquer.
for (let i = 0; i < 2; i++) {
  const r = spawnSync('node', [join(KIT, 'install.mjs'), '--target', target], { encoding: 'utf-8', env: { ...process.env, HOME: home } })
  check(`install #${i + 1} exit 0`, r.status === 0, r.stderr)
}
const s = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8'))
const nbHooks = (ev) => (s.hooks[ev] || []).reduce((n, g) => n + g.hooks.length, 0)
check('réglages existants intacts', s.model === 'opus' && s.permissions.defaultMode === 'default' && s.hooks.Stop[0].hooks[0].command === 'echo mine')
check('aucun mode bypass imposé', s.permissions.defaultMode !== 'bypassPermissions' && !s.skipDangerousModePermissionPrompt)
check('deny fusionné sans doublon', s.permissions.deny.includes('Bash(foo)') && new Set(s.permissions.deny).size === s.permissions.deny.length)
check('hooks PreToolUse = 9, sans doublon', nbHooks('PreToolUse') === 9, String(nbHooks('PreToolUse')))

// Hooks : entrée vide = sortie 0 (fail-open) ; cas bloquants = sortie 2.
const H = join(target, 'hooks')
const tok = ['gh', 'p_', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('')   // assemblé : jamais en clair dans le source
const run = (hook, ev) => spawnSync('node', [join(H, `${hook}.js`)], { input: JSON.stringify(ev), encoding: 'utf-8', env: { ...process.env, HOME: home } })
for (const h of ['secret-scan', 'protect-sensitive-files', 'config-protection', 'block-no-verify', 'git-pat-guard', 'git-add-guard',
  'port-guard', 'commit-root-cause', 'double-voie-erreur', 'anti-recurrence-bugfix', 'claude-md-write-guard', 'claude-md-line-guard']) {
  const r = run(h, {}); check(`${h} : entrée vide → 0`, r.status === 0, r.stderr.slice(0, 160))
}
const bloque = (nom, hook, ev, code) => { const r = run(hook, ev); check(nom, r.status === code, `exit=${r.status} ${r.stderr.slice(0, 120)}`) }
bloque('block-no-verify bloque --no-verify', 'block-no-verify', { tool_name: 'Bash', tool_input: { command: 'git commit --no-verify -m x' }, cwd: tmpdir() }, 2)
bloque('secret-scan bloque un jeton', 'secret-scan', { tool_name: 'Write', tool_input: { file_path: join(home, 'a.js'), content: `const t="${tok}"` } }, 2)
bloque('secret-scan laisse passer un fichier sain', 'secret-scan', { tool_name: 'Write', tool_input: { file_path: join(home, 'a.js'), content: 'hello' } }, 0)
bloque('protect-sensitive-files bloque DROP COLUMN', 'protect-sensitive-files', { tool_name: 'Write', tool_input: { file_path: join(home, 'migrations', '001.sql'), content: 'ALTER TABLE x DROP COLUMN y;' } }, 2)
bloque('git-pat-guard bloque un jeton dans une URL', 'git-pat-guard', { tool_name: 'Bash', tool_input: { command: `git clone https://${tok}@github.com/a/b` } }, 2)
bloque('git-pat-guard laisse passer git status', 'git-pat-guard', { tool_name: 'Bash', tool_input: { command: 'git status' } }, 0)

console.log(ko ? `\n${ko} échec(s)` : '\nkit-ami : tout passe')
process.exit(ko ? 1 : 0)
