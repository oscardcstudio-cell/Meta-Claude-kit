#!/usr/bin/env node
// Test de fumée du kit-ami : installe dans un dossier temporaire, vérifie la fusion de
// settings.json (sans doublon, sans écraser l'existant) puis fait tourner chaque hook.
// Usage : node scripts/test-kit-ami.mjs        (exit 1 au premier écart)
import { spawnSync } from 'child_process'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from 'fs'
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

// Cas réaliste : l'ami a déjà sa propre version de secret-scan, un agent du même nom, un CLAUDE.md et un agent à lui.
mkdirSync(join(target, 'hooks'), { recursive: true }); mkdirSync(join(target, 'agents'), { recursive: true })
writeFileSync(join(target, 'hooks', 'secret-scan.js'), '// ma version\n')
writeFileSync(join(target, 'agents', 'meta-redacteur.md'), '# a moi\n')
writeFileSync(join(target, 'agents', 'mien.md'), '# mon agent\n')
writeFileSync(join(target, 'CLAUDE.md'), '# mien\n')
const inst = (...a) => spawnSync('node', [join(KIT, 'install.mjs'), '--target', target, ...a], { encoding: 'utf-8', env: { ...process.env, HOME: home } })
const inv = JSON.parse(inst('--inventory').stdout)
const etat = (id) => inv.kit.find(i => i.id === id)?.etat
check('inventaire : secret-scan = different', etat('hooks:secret-scan') === 'different')
check('inventaire : block-no-verify = absent', etat('hooks:block-no-verify') === 'absent')
check('inventaire : liste ce qui est à lui', inv.a_toi.agents.includes('mien'))

// Sélection : on exclut un hook et un agent ; on laisse les conflits intacts.
for (let i = 0; i < 2; i++) {
  const r = inst('--skip', 'hooks:port-guard,agents:meta-linkedin')
  check(`install #${i + 1} exit 0`, r.status === 0, r.stderr)
}
const lire = (...p) => readFileSync(join(target, ...p), 'utf-8')
check('conflit : ton secret-scan intact', lire('hooks', 'secret-scan.js') === '// ma version\n')
check('conflit : ton agent meta-redacteur intact', lire('agents', 'meta-redacteur.md') === '# a moi\n')
check('conflit : ton CLAUDE.md intact, kit posé à côté', lire('CLAUDE.md') === '# mien\n' && existsSync(join(target, 'CLAUDE.kit.md')))
check('skip respecté : port-guard absent', !existsSync(join(H0(), 'port-guard.js')))
check('skip respecté : agent meta-linkedin absent', !existsSync(join(target, 'agents', 'meta-linkedin.md')))
check('ajout : block-no-verify posé', existsSync(join(H0(), 'block-no-verify.js')))
const s = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8'))
const cmds = Object.values(s.hooks).flat().flatMap(g => g.hooks.map(h => h.command))
const nb = (n) => cmds.filter(c => c.includes(`/${n}.js`)).length
check('réglages existants intacts', s.model === 'opus' && s.permissions.defaultMode === 'default' && cmds.includes('echo mine'))
check('aucun mode bypass imposé', s.permissions.defaultMode !== 'bypassPermissions' && !s.skipDangerousModePermissionPrompt)
check('deny fusionné sans doublon', s.permissions.deny.includes('Bash(foo)') && new Set(s.permissions.deny).size === s.permissions.deny.length)
check('hook en conflit non câblé (il reste le tien)', nb('secret-scan') === 0)
check('hook exclu non câblé', nb('port-guard') === 0)
check('hook retenu câblé une seule fois', nb('block-no-verify') === 1)

// Remplacement explicite : sauvegarde de l'ancien.
const r2 = inst('--overwrite', 'hooks:secret-scan')
check('overwrite : exit 0', r2.status === 0, r2.stderr)
check('overwrite : version du kit posée', lire('hooks', 'secret-scan.js') !== '// ma version\n')
check('overwrite : ancienne version sauvegardée', readdirSync(target).some(f => f.startsWith('kit-backup-')))
check('overwrite : secret-scan câblé une fois', JSON.stringify(JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8')).hooks).split('/secret-scan.js').length - 1 === 1)
inst('--take', 'skills:research')   // installation partielle : ne doit rien supprimer ni casser
check('install partielle sans effet de bord sur settings', JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8')).model === 'opus')

// Plugin Superpowers : activé dans les réglages (jamais copié), un « false » explicite est respecté.
inst('--take', 'plugin:superpowers')
const ep = () => JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8')).enabledPlugins || {}
check('superpowers activé dans enabledPlugins', ep()['superpowers@claude-plugins-official'] === true)
check('superpowers non copié dans le kit', !existsSync(join(target, 'plugins')))
const sj = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8')); sj.enabledPlugins['superpowers@claude-plugins-official'] = false
writeFileSync(join(target, 'settings.json'), JSON.stringify(sj)); inst('--take', 'plugin:superpowers')
check('superpowers : le false de l\'utilisateur est respecté', ep()['superpowers@claude-plugins-official'] === false)
// Plugins optionnels : jamais pris par défaut, posés (avec leur catalogue) seulement si nommés.
const homeDefaut = mkdtempSync(join(tmpdir(), 'kit-ami-def-'))
spawnSync('node', [join(KIT, 'install.mjs'), '--target', homeDefaut], { encoding: 'utf-8' })
const epDef = JSON.parse(readFileSync(join(homeDefaut, 'settings.json'), 'utf-8')).enabledPlugins || {}
check('défaut : superpowers oui, humanizer non', epDef['superpowers@claude-plugins-official'] === true && epDef['humanizer@humanizer'] === undefined)
inst('--take', 'plugin:humanizer,plugin:playwright')
const sj2 = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf-8'))
check('opt-in : humanizer et playwright activés sur demande', sj2.enabledPlugins['humanizer@humanizer'] === true && sj2.enabledPlugins['playwright@claude-plugins-official'] === true)
check('opt-in : catalogue du plugin tiers déclaré', sj2.extraKnownMarketplaces?.humanizer?.source?.repo === 'blader/humanizer')
check('skill beads livré', existsSync(join(KIT, 'claude', 'skills', 'beads', 'SKILL.md')))

function H0() { return join(target, 'hooks') }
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
