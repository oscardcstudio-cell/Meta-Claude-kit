#!/usr/bin/env node
// Installeur du kit, à choix. Il ne décide pas à ta place : il mesure l'écart entre le kit et ton
// ~/.claude, puis n'applique que ce que tu retiens.
//
//   node install.mjs --inventory                   état du kit face à ton installation (JSON)
//   node install.mjs --dry-run [options]           montre ce qui serait fait, sans rien écrire
//   node install.mjs [options]                     applique
//
// Options (listes séparées par des virgules) :
//   --take  <ids>        n'installer que ces éléments (défaut : tout le kit)
//   --skip  <ids>        exclure ces éléments
//   --overwrite <ids>    remplacer un élément qui existe déjà et diffère (l'ancien est sauvegardé)
//   --target <dossier>   cible (défaut : ~/.claude)
//
// Identifiants : hooks:<nom>  agents:<nom>  skills:<nom>  rules:<fichier>  doctrines  claude-md
//                settings-deny  settings-hooks  plugin:<nom> (superpowers par défaut ; playwright, humanizer,
//                caveman, claude-md-management, claude-code-setup, mattpocock-skills seulement via --take)
//
// Règles : un élément absent est ajouté ; identique, il est ignoré ; qui existe et diffère, il est
// laissé tel quel et signalé en « conflit » (à fusionner à la main ou avec Claude), sauf s'il a été
// posé par le kit lui-même (suivi dans .meta-claude-kit.json : mise à jour permise) ou s'il figure
// dans --overwrite. Tout remplacement est sauvegardé dans kit-backup-<date>/. settings.json est
// sauvegardé avant fusion. Aucun mode « bypass », aucun plugin imposé. Rejouable sans doublon.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, copyFileSync } from 'fs'
import { join, dirname, relative, basename } from 'path'
import { fileURLToPath } from 'url'
import { homedir } from 'os'
import { spawnSync } from 'child_process'

const here = dirname(fileURLToPath(import.meta.url))
const SRC = join(here, 'claude')
const argv = process.argv.slice(2)
const flag = (n) => argv.includes(n)
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? (argv[i + 1] || '') : null }
const list = (n) => (opt(n) ? opt(n).split(',').map(s => s.trim()).filter(Boolean) : [])
const DRY = flag('--dry-run')
const TARGET = opt('--target') || join(homedir(), '.claude')
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
const MANIFEST = join(TARGET, '.meta-claude-kit.json')
// Plugins tiers : activés dans settings.json, jamais copiés dans le kit. `defaut` : pris sans option ;
// les autres ne sont posés que si tu les nommes dans --take (ils alourdissent le contexte de Claude).
const OFFICIEL = 'claude-plugins-official'
const PLUGINS = {
  superpowers: { cle: `superpowers@${OFFICIEL}`, defaut: true },
  playwright: { cle: `playwright@${OFFICIEL}` },
  'claude-md-management': { cle: `claude-md-management@${OFFICIEL}` },
  'claude-code-setup': { cle: `claude-code-setup@${OFFICIEL}` },
  'mattpocock-skills': { cle: `mattpocock-skills@${OFFICIEL}` },
  humanizer: { cle: 'humanizer@humanizer', marche: { humanizer: { source: { source: 'github', repo: 'blader/humanizer' } } } },
  caveman: { cle: 'caveman@caveman', marche: { caveman: { source: { source: 'github', repo: 'JuliusBrussee/caveman' } } } },
}

function* walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) yield* walk(p)
    else yield p
  }
}
const read = (p) => readFileSync(p)
const same = (a, b) => existsSync(a) && existsSync(b) && read(a).equals(read(b))

if (!existsSync(SRC)) { console.error(`✗ dossier introuvable : ${SRC}`); process.exit(1) }

// ── Catalogue du kit : chaque élément = une liste de fichiers (relatifs à claude/) ──
const items = new Map()   // id -> { id, files: [rel...] }
const addItem = (id, files) => items.set(id, { id, files })
const sub = (d) => existsSync(join(SRC, d)) ? readdirSync(join(SRC, d)).sort() : []
for (const f of sub('hooks')) {
  if (f.endsWith('.js') && !f.startsWith('_')) addItem(`hooks:${f.replace(/\.js$/, '')}`, [`hooks/${f}`])
}
// _hide-windows.js et lib/ : socle commun, suit tout hook retenu (pas un choix à faire)
const SOCLE = ['hooks/_hide-windows.js', ...[...walk(join(SRC, 'hooks', 'lib'))].map(f => relative(SRC, f).replace(/\\/g, '/'))]
for (const f of sub('agents')) {
  const p = join(SRC, 'agents', f)
  addItem(`agents:${f.replace(/\.md$/, '')}`, statSync(p).isDirectory() ? [...walk(p)].map(x => relative(SRC, x).replace(/\\/g, '/')) : [`agents/${f}`])
}
for (const f of sub('skills')) addItem(`skills:${f}`, [...walk(join(SRC, 'skills', f))].map(x => relative(SRC, x).replace(/\\/g, '/')))
for (const f of sub('rules')) addItem(`rules:${f}`, [`rules/${f}`])
if (existsSync(join(SRC, 'doctrines'))) addItem('doctrines', [...walk(join(SRC, 'doctrines'))].map(x => relative(SRC, x).replace(/\\/g, '/')))
addItem('claude-md', ['CLAUDE.md'])
addItem('settings-deny', [])
addItem('settings-hooks', [])
for (const n of Object.keys(PLUGINS)) addItem(`plugin:${n}`, [])

let manifest = { installed: {} }
if (existsSync(MANIFEST)) { try { manifest = JSON.parse(readFileSync(MANIFEST, 'utf-8')) } catch {} }

function etat(item) {
  if (!item.files.length) {
    if (item.id.startsWith('plugin:')) {
      try { return JSON.parse(readFileSync(join(TARGET, 'settings.json'), 'utf-8')).enabledPlugins?.[PLUGINS[item.id.slice(7)].cle] === true ? 'identique' : 'absent' } catch { return 'absent' }
    }
    return 'reglage'
  }
  const rel = item.files
  const dst = rel.map(r => join(TARGET, r)), src = rel.map(r => join(SRC, r))
  if (dst.every(d => !existsSync(d))) return 'absent'
  if (item.id === 'claude-md') return same(src[0], dst[0]) ? 'identique' : 'different'
  return dst.every((d, i) => same(src[i], d)) ? 'identique' : (dst.some(d => existsSync(d)) ? 'different' : 'absent')
}

// ── --inventory ───────────────────────────────────────────────────────────
if (flag('--inventory')) {
  const kitNames = (cat) => new Set([...items.keys()].filter(k => k.startsWith(cat + ':')).map(k => k.slice(cat.length + 1)))
  const own = (cat, ext) => {
    const d = join(TARGET, cat)
    if (!existsSync(d)) return []
    const kit = kitNames(cat)
    return readdirSync(d).filter(f => !f.startsWith('.') && !f.startsWith('_') && f !== 'lib')
      .map(f => (ext && f.endsWith(ext) ? f.slice(0, -ext.length) : f)).filter(n => !kit.has(n))
  }
  let ownSettings = {}
  const sp = join(TARGET, 'settings.json')
  if (existsSync(sp)) { try { const s = JSON.parse(readFileSync(sp, 'utf-8')); ownSettings = { hooks: Object.fromEntries(Object.entries(s.hooks || {}).map(([e, g]) => [e, g.flatMap(x => (x.hooks || []).map(h => h.command))])), deny: (s.permissions?.deny || []).length, defaultMode: s.permissions?.defaultMode || null, plugins: Object.keys(s.enabledPlugins || {}) } } catch { ownSettings = { illisible: true } } }
  console.log(JSON.stringify({
    cible: TARGET,
    outils: { node: process.version, bd: spawnSync('bd', ['--version'], { encoding: 'utf-8' }).status === 0 },
    kit: [...items.values()].map(i => ({ id: i.id, etat: etat(i), geree_par_le_kit: !!manifest.installed[i.id] })),
    a_toi: { hooks: own('hooks', '.js'), agents: own('agents', '.md'), skills: own('skills', ''), rules: own('rules', ''), claude_md: existsSync(join(TARGET, 'CLAUDE.md')), settings: ownSettings },
  }, null, 2))
  process.exit(0)
}

// ── Sélection ─────────────────────────────────────────────────────────────
const take = list('--take'), skip = new Set(list('--skip')), overwrite = new Set(list('--overwrite'))
for (const id of [...take, ...skip, ...overwrite]) if (!items.has(id)) { console.error(`✗ identifiant inconnu : ${id} (voir --inventory)`); process.exit(1) }
const parDefaut = (i) => !i.id.startsWith('plugin:') || PLUGINS[i.id.slice(7)].defaut
const selected = [...items.values()].filter(i => (take.length ? take.includes(i.id) : parDefaut(i)) && !skip.has(i.id))
const log = (m) => console.log((DRY ? '[dry-run] ' : '') + m)
const result = { ajoutes: [], mis_a_jour: [], identiques: [], conflits: [], ignores: [...items.keys()].filter(k => !selected.some(s => s.id === k)) }

const backupDir = join(TARGET, `kit-backup-${stamp}`)
function copyItem(item, backup) {
  const all = item.files
  for (const r of all) {
    const d = join(TARGET, r)
    if (DRY) continue
    if (backup && existsSync(d)) { mkdirSync(dirname(join(backupDir, r)), { recursive: true }); copyFileSync(d, join(backupDir, r)) }
    mkdirSync(dirname(d), { recursive: true }); copyFileSync(join(SRC, r), d)
  }
}
const owned = new Set()   // ids dont le fichier appartient maintenant au kit (pour le câblage des hooks)
for (const item of selected) {
  if (item.files.length === 0) continue
  if (item.id === 'claude-md') {
    const e = etat(item)
    if (e === 'absent') { copyItem(item, false); result.ajoutes.push(item.id) }
    else if (e === 'identique') result.identiques.push(item.id)
    else { if (!DRY) copyFileSync(join(SRC, 'CLAUDE.md'), join(TARGET, 'CLAUDE.kit.md')); result.conflits.push('claude-md → posé en CLAUDE.kit.md, ton CLAUDE.md est intact : à fusionner') }
    continue
  }
  const e = etat(item)
  if (e === 'absent') { copyItem(item, false); result.ajoutes.push(item.id); owned.add(item.id) }
  else if (e === 'identique') { result.identiques.push(item.id); owned.add(item.id) }
  else if (overwrite.has(item.id) || manifest.installed[item.id]) { copyItem(item, true); result.mis_a_jour.push(item.id); owned.add(item.id) }
  else result.conflits.push(`${item.id} → existe déjà et diffère : laissé tel quel (--overwrite ${item.id} pour remplacer, ou fusionne à la main)`)
}
// socle des hooks : si au moins un hook du kit est à nous, le socle suit (fichiers absents ajoutés, différents sauvegardés puis remplacés)
if ([...owned].some(id => id.startsWith('hooks:'))) {
  for (const r of SOCLE) {
    const d = join(TARGET, r)
    if (!existsSync(d)) { copyItem({ files: [r] }, false) } else if (!same(join(SRC, r), d)) { copyItem({ files: [r] }, true) }
  }
}

// ── settings.json : fusion limitée à ce que tu retiens ────────────────────
const settingsPath = join(TARGET, 'settings.json')
const doDeny = selected.some(i => i.id === 'settings-deny'), doHooks = selected.some(i => i.id === 'settings-hooks'), doPlugin = selected.some(i => i.id.startsWith('plugin:'))
if (doDeny || doHooks || doPlugin) {
  const hooksDir = join(TARGET, 'hooks').replace(/\\/g, '/')
  const kit = JSON.parse(JSON.stringify(JSON.parse(readFileSync(join(here, 'settings.template.json'), 'utf-8'))).replace(/__HOOKS__/g, hooksDir))
  let cur = {}
  if (existsSync(settingsPath)) {
    try { cur = JSON.parse(readFileSync(settingsPath, 'utf-8')) }
    catch { console.error(`✗ ${settingsPath} n'est pas du JSON valide : je n'y touche pas.`); process.exit(1) }
    if (!DRY) copyFileSync(settingsPath, `${settingsPath}.bak-${stamp}`)
    log(`sauvegarde : settings.json.bak-${stamp}`)
  }
  if (doDeny) {
    cur.env = { ...kit.env, ...(cur.env || {}) }
    cur.permissions = cur.permissions || {}
    cur.permissions.deny = [...new Set([...(cur.permissions.deny || []), ...kit.permissions.deny])]
  }
  if (doPlugin) {
    for (const i of selected.filter(i => i.id.startsWith('plugin:'))) {
      const pl = PLUGINS[i.id.slice(7)]
      if (cur.enabledPlugins?.[pl.cle] !== undefined) continue   // un « false » explicite de l'utilisateur est respecté
      cur.enabledPlugins = { ...(cur.enabledPlugins || {}), [pl.cle]: true }
      if (pl.marche) cur.extraKnownMarketplaces = { ...pl.marche, ...(cur.extraKnownMarketplaces || {}) }
      result.ajoutes.push(i.id)
    }
  }
  if (doHooks) {
    cur.hooks = cur.hooks || {}
    const nomHook = (cmd) => (String(cmd).replace(/\\/g, '/').match(/\/hooks\/([^/"]+)\.js/) || [])[1]
    const isKit = (h) => typeof h.command === 'string' && h.command.replace(/\\/g, '/').includes(`${hooksDir}/`) && items.has(`hooks:${nomHook(h.command)}`)
    for (const [event, groups] of Object.entries(kit.hooks)) {
      const gardes = groups.map(g => ({ ...g, hooks: g.hooks.filter(h => owned.has(`hooks:${nomHook(h.command)}`)) })).filter(g => g.hooks.length)
      // on retire d'abord les anciennes entrées du kit pour les hooks retenus (mise à jour sans doublon), jamais les tiennes
      const retenus = new Set(gardes.flatMap(g => g.hooks.map(h => nomHook(h.command))))
      const kept = (cur.hooks[event] || []).map(g => ({ ...g, hooks: (g.hooks || []).filter(h => !(isKit(h) && retenus.has(nomHook(h.command)))) })).filter(g => g.hooks.length)
      cur.hooks[event] = [...kept, ...gardes]
      if (!cur.hooks[event].length) delete cur.hooks[event]
    }
  }
  if (!DRY) { mkdirSync(TARGET, { recursive: true }); writeFileSync(settingsPath, JSON.stringify(cur, null, 2) + '\n') }
}

// ── manifeste (ce que le kit a posé : permet les mises à jour sans toucher à tes fichiers) ──
for (const id of [...result.ajoutes, ...result.mis_a_jour]) if (id !== 'claude-md') manifest.installed[id] = true
for (const id of result.identiques) manifest.installed[id] = manifest.installed[id] || false
for (const k of Object.keys(manifest.installed)) if (!manifest.installed[k]) delete manifest.installed[k]
if (!DRY) { mkdirSync(TARGET, { recursive: true }); writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n') }

console.log(JSON.stringify({ dry_run: DRY, ...result }, null, 2))
if (result.conflits.length) log(`${result.conflits.length} conflit(s) : rien n'a été écrasé.`)
if (result.mis_a_jour.length && !DRY) log(`anciennes versions sauvegardées dans ${backupDir}`)
log('Prérequis : Node 18+ dans le PATH. Relance Claude Code pour activer les hooks.')
