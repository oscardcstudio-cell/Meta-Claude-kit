#!/usr/bin/env node
// Installeur du kit : copie `claude/` dans ~/.claude et branche les hooks dans settings.json.
//
// Principes : jamais d'écrasement silencieux, tout est sauvegardé, rejouable sans effet de bord.
//   - hooks/ et doctrines/ : gérés par le kit, remplacés à chaque mise à jour.
//   - agents/, skills/, rules/ : copiés seulement s'ils n'existent pas (tes versions restent).
//   - CLAUDE.md : copié seulement s'il n'existe pas ; sinon posé en CLAUDE.kit.md à fusionner.
//   - settings.json : sauvegardé (settings.json.bak-<date>), puis fusionné : permissions.deny et
//     hooks du kit ajoutés, tout le reste intact. Aucun mode « bypass », aucun plugin forcé.
//
// Usage : node install.mjs [--dry-run] [--target <dossier>]   (cible par défaut : ~/.claude)

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, copyFileSync } from 'fs'
import { join, dirname, relative } from 'path'
import { fileURLToPath } from 'url'
import { homedir } from 'os'

const here = dirname(fileURLToPath(import.meta.url))
const SRC = join(here, 'claude')
const args = process.argv.slice(2)
const DRY = args.includes('--dry-run')
const TARGET = (() => { const i = args.indexOf('--target'); return i >= 0 ? args[i + 1] : join(homedir(), '.claude') })()
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
const log = (m) => console.log((DRY ? '[dry-run] ' : '') + m)

function* walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) yield* walk(p)
    else yield p
  }
}
function put(src, dst) {
  if (DRY) return
  mkdirSync(dirname(dst), { recursive: true })
  copyFileSync(src, dst)
}

if (!existsSync(SRC)) { console.error(`✗ dossier introuvable : ${SRC}`); process.exit(1) }
const report = { remplaces: 0, ajoutes: 0, gardes: [] }

// 1. Dossiers gérés par le kit : remplacés (les hooks sont du code du kit, pas à toi).
for (const d of ['hooks', 'doctrines']) {
  if (!existsSync(join(SRC, d))) continue
  for (const f of walk(join(SRC, d))) { put(f, join(TARGET, relative(SRC, f))); report.remplaces++ }
}

// 2. Dossiers à toi : on ajoute ce qui manque, on ne touche à rien d'existant.
for (const d of ['agents', 'skills', 'rules']) {
  if (!existsSync(join(SRC, d))) continue
  for (const f of walk(join(SRC, d))) {
    const dst = join(TARGET, relative(SRC, f))
    if (existsSync(dst)) { report.gardes.push(relative(TARGET, dst)); continue }
    put(f, dst); report.ajoutes++
  }
}

// 3. CLAUDE.md
const mine = join(TARGET, 'CLAUDE.md')
if (existsSync(mine)) { put(join(SRC, 'CLAUDE.md'), join(TARGET, 'CLAUDE.kit.md')); log('CLAUDE.md existant conservé ; kit posé en CLAUDE.kit.md (à fusionner avec Claude : « fusionne CLAUDE.kit.md dans mon CLAUDE.md »)') }
else { put(join(SRC, 'CLAUDE.md'), mine); log('CLAUDE.md installé') }

// 4. settings.json : fusion
const settingsPath = join(TARGET, 'settings.json')
const tpl = JSON.parse(readFileSync(join(here, 'settings.template.json'), 'utf-8'))
const hooksDir = join(TARGET, 'hooks').replace(/\\/g, '/')
const tplText = JSON.stringify(tpl).replace(/__HOOKS__/g, hooksDir)
const kit = JSON.parse(tplText)
let cur = {}
if (existsSync(settingsPath)) {
  try { cur = JSON.parse(readFileSync(settingsPath, 'utf-8')) }
  catch { console.error(`✗ ${settingsPath} n'est pas du JSON valide : je n'y touche pas. Corrige-le puis relance.`); process.exit(1) }
  if (!DRY) copyFileSync(settingsPath, `${settingsPath}.bak-${stamp}`)
  log(`sauvegarde : settings.json.bak-${stamp}`)
}
cur.env = { ...kit.env, ...(cur.env || {}) }
cur.permissions = cur.permissions || {}
cur.permissions.deny = [...new Set([...(cur.permissions.deny || []), ...kit.permissions.deny])]
cur.hooks = cur.hooks || {}
const isKitHook = (h) => typeof h.command === 'string' && h.command.replace(/\\/g, '/').includes(`${hooksDir}/`)
for (const [event, groups] of Object.entries(kit.hooks)) {
  // retire d'abord les anciennes entrées du kit (mise à jour sans doublon), garde les tiennes
  const kept = (cur.hooks[event] || [])
    .map(g => ({ ...g, hooks: (g.hooks || []).filter(h => !isKitHook(h)) }))
    .filter(g => g.hooks.length)
  cur.hooks[event] = [...kept, ...groups]
}
if (!DRY) { mkdirSync(TARGET, { recursive: true }); writeFileSync(settingsPath, JSON.stringify(cur, null, 2) + '\n') }
log('settings.json fusionné (permissions.deny + hooks du kit)')

log(`${report.remplaces} fichiers gérés par le kit (hooks, doctrines), ${report.ajoutes} agents/skills/règles ajoutés`)
if (report.gardes.length) log(`${report.gardes.length} fichiers à toi gardés tels quels (déjà présents)`)
log('Prérequis : Node 18+ dans le PATH (les hooks sont du JavaScript). Relance Claude Code pour activer les hooks.')
