#!/usr/bin/env node
process.on('uncaughtException', e => { try { process.stderr.write('[' + require('path').basename(process.argv[1] || 'hook') + '] erreur interne ignorée : ' + String((e && e.message) || e).slice(0, 200) + '\n'); } catch {} try { require('fs').appendFileSync(require('path').join(require('os').homedir(), '.claude', 'hooks', 'run-log.jsonl'), JSON.stringify({ hook: require('path').basename(process.argv[1] || 'hook', '.js'), ts: new Date().toISOString(), erreur_interne: String((e && e.message) || e).slice(0, 200) }) + '\n'); } catch {} process.exit(0); }); process.on('unhandledRejection', e => process.emit('uncaughtException', e)); // garde fail-open (2026-10-28) : une erreur interne ne bloque jamais l'outil
require('./_hide-windows');
// port-guard.js — Hook PreToolUse (Bash)
// Bloque toute commande qui démarre un serveur dev sur un port déjà occupé.
// Fournit le premier port libre pour que Claude relance immédiatement sans collision.
// Couverture : Vite, Next.js, Astro, Nuxt, Express/Node, Flask, serve, http-server…
// Origine : problème de collisions multi-sessions, 2026-06-13.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

let event = {};
try { event = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { process.exit(0); }
if (event.tool_name !== 'Bash') process.exit(0);

const rawCmd = (event.tool_input?.command || '').trim();
if (!rawCmd) process.exit(0);

// Partie commande seulement : un nombre ressemblant à un port dans un heredoc, un
// message de commit ou un fichier redirigé n'ouvre aucun port (faux positif vu le
// 2026-08-23 : `cat > rapport.md << 'EOF'` contenant « 5173 » bloqué). On vide les
// chaînes quotées, puis on coupe au premier `<<`, `<<<`, `>` ou `|` (hors `||`).
function commandPart(c) {
  const noQuotes = c.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""');
  const cut = noQuotes.search(/<<|>|(?<!\|)\|(?!\|)/);
  return (cut === -1 ? noQuotes : noQuotes.slice(0, cut)).trim();
}
// Un segment (séparé par && || ; ou saut de ligne) qui commence par echo/cat/git/… ne démarre
// pas de serveur : ses arguments ne sont que du texte (`echo vite --port 5173 > notes`).
const TEXT_CMDS = new Set(['echo', 'printf', 'cat', 'tee', 'sed', 'awk', 'grep', 'rg', 'git', 'gh',
  'ls', 'head', 'tail', 'cp', 'mv', 'rm', 'mkdir', 'touch', 'curl', 'find', 'type', 'wc', 'diff']);
function serverSegments(c) {
  return c.split(/&&|\|\||;|\n/).map(s => s.trim()).filter(seg => {
    const first = seg.replace(/^(?:[A-Za-z_]\w*=\S*\s+)+/, '').split(/\s+/)[0];
    return first && !TEXT_CMDS.has(first);
  }).join(' ; ');
}
const cmd = serverSegments(commandPart(rawCmd));
if (!cmd) process.exit(0);

// --- 1. Détecter les commandes de démarrage de serveur ---
const SERVER_RE = [
  /\bnpm\s+run\s+dev\b/,
  /\bnpm\s+run\s+start\b/,
  /\bnpm\s+start\b/,
  /\bvite(\s|$)/,
  /\bnext\s+dev\b/,
  /\byarn\s+(run\s+)?dev\b/,
  /\bpnpm\s+(run\s+)?dev\b/,
  /\bbun\s+(run\s+)?dev\b/,
  /\bastro\s+dev\b/,
  /\bnuxt\s+dev\b/,
  /\bsvelte-kit\s+dev\b/,
  /\bhttp-server\b/,
  /\bnpx\s+(--yes\s+)?serve\b/,
  /\bnode\b.*\b(server|app|index)\.(js|ts|mjs|cjs)\b/i,
  /\btsx?\s+.*\b(server|app|index)\.(ts|js)\b/i,
  /\bflask\s+run\b/,
  /\buvicorn\b/,
  /\bdeno\s+(run|serve)\b/,
];
if (!SERVER_RE.some(r => r.test(cmd))) process.exit(0);

// Exclure les commandes kill/stop/restart — ce n'est pas un démarrage
if (/\b(kill|pkill|fkill|stop|restart)\b/i.test(cmd)) process.exit(0);
// Exclure les drapeaux d'arrêt explicites (--preview, --build, etc.)
if (/\b(build|preview|lint|test|format)\b/.test(cmd) && !/\bdev\b/.test(cmd)) process.exit(0);

// --- 2. Trouver le port visé : explicite, sinon dans le script npm ou la config du projet ---
// Un port deviné ne bloque jamais : `node server.js` ou `npm run dev` d'une app réglée sur
// 3456 étaient bloqués parce que 5173 (le défaut Vite supposé) était pris ailleurs.
function extractPort(c) {
  const m = c.match(/(?:--port[= ]|-p\s+)(\d{4,5})/i)
    || c.match(/\bPORT=["']?(\d{4,5})/);
  return m ? parseInt(m[1], 10) : null;
}

function readText(f) { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }

// Dossier où la commande tourne : cwd de l'événement, plus un `cd <dossier>` en tête.
function workDir(raw) {
  let dir = event.cwd || process.cwd();
  const m = raw.match(/^\s*cd\s+("([^"]+)"|'([^']+)'|(\S+))\s*(?:&&|;)/);
  if (m) dir = path.resolve(dir, m[2] || m[3] || m[4]);
  return dir;
}

// Texte du script npm lancé (`npm run dev`, `npm start`, `yarn dev`…), ou '' s'il n'y en a pas.
// Commandes npm qui ne lancent pas de serveur : `npm install && npm run dev` doit lire `dev`, pas `install`.
const NPM_PAS_SERVEUR = new Set(['install', 'i', 'ci', 'add', 'remove', 'uninstall', 'update', 'exec', 'x',
  'test', 'build', 'lint', 'format', 'audit', 'outdated', 'link', 'pack', 'publish']);

function npmScript(c, dir) {
  const re = /\b(?:npm|yarn|pnpm|bun)\s+(?:run\s+)?([\w:-]+)/g;
  let m, name = null;
  while ((m = re.exec(c)) !== null) if (!NPM_PAS_SERVEUR.has(m[1])) { name = m[1]; break; }
  if (!name) return '';
  let pkg = {};
  try { pkg = JSON.parse(readText(path.join(dir, 'package.json')) || '{}'); } catch {}
  return (pkg.scripts && pkg.scripts[name]) || '';
}

// Outils qui ignorent PORT : leur port vient de leur config, jamais du .env (souvent celui de l'API).
const IGNORE_ENV_PORT = /\bvite\b|\bastro\b|\bnuxt\b|svelte-kit/;

function configPort(dir, outil) {
  for (const f of ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'astro.config.mjs', 'nuxt.config.ts']) {
    const t = readText(path.join(dir, f));
    // `server: { port }` d'abord : un `preview: { port }` placé avant ne dit rien du serveur de dev.
    const m = t.match(/\bserver\s*:\s*\{[^}]*?\bport\s*:\s*(\d{4,5})/) || (!/\bpreview\s*:/.test(t) && t.match(/\bport\s*:\s*(\d{4,5})/));
    if (m) return parseInt(m[1], 10);
  }
  if (IGNORE_ENV_PORT.test(outil)) return null;
  const env = readText(path.join(dir, '.env')).match(/^\s*PORT\s*=\s*["']?(\d{4,5})/m);
  return env ? parseInt(env[1], 10) : null;
}

// Port par défaut d'un outil reconnu, ou null quand on ne sait pas (serveur node maison).
function defaultPort(c) {
  if (/next\s+(dev|start)|nuxt\s+dev/.test(c)) return 3000;
  if (/astro\s+dev/.test(c)) return 4321;
  if (/flask|uvicorn/.test(c)) return 5000;
  if (/http-server/.test(c)) return 8080;
  if (/\bvite(\s|$)/.test(c)) return 5173;
  return null;
}

function resolvePort(c, raw) {
  const explicit = extractPort(c);
  if (explicit) return explicit;
  const dir = workDir(raw);
  const script = npmScript(c, dir);
  return extractPort(script) ?? configPort(dir, script || c) ?? defaultPort(script || c);
}

const intendedPort = resolvePort(cmd, rawCmd);
if (!intendedPort) process.exit(0); // port inconnu : on ne bloque pas sur une supposition

// --- 3. Lire les ports occupés via netstat (vérité système) ---
function getOccupied() {
  try {
    // PORT_GUARD_NETSTAT : sortie netstat factice, pour les tests.
    const out = process.env.PORT_GUARD_NETSTAT ?? execSync('netstat -ano -p tcp', {
      encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 3000,
    });
    const map = new Map(); // port → pid
    for (const line of out.split('\n')) {
      if (!/LISTENING/i.test(line)) continue;
      const parts = line.trim().split(/\s+/);
      const m = (parts[1] || '').match(/:(\d+)$/);
      if (!m) continue;
      const port = parseInt(m[1], 10);
      const pid = parts[parts.length - 1];
      if (!map.has(port)) map.set(port, pid);
    }
    return map;
  } catch { return new Map(); }
}

const occupied = getOccupied();
if (!occupied.has(intendedPort)) process.exit(0); // port libre → laisser passer

// --- 4. Trouver le premier port libre dans les 30 suivants ---
let freePort = null;
for (let p = intendedPort + 1; p <= intendedPort + 30; p++) {
  if (!occupied.has(p)) { freePort = p; break; }
}

const pid = occupied.get(intendedPort);

// Suggérer la syntaxe correcte selon le framework détecté
function buildSuggestion(cmd, freePort) {
  if (!freePort) return 'Libère un port avant de relancer.';
  // Frameworks qui utilisent PORT= (env var)
  if (/next|nuxt|flask|uvicorn|deno|node\b|tsx?\b/.test(cmd)) {
    const ligne = cmd.split('\n')[0].slice(0, 60).replace(/\bPORT=\S*\s*/, '');
    return `Relance avec PORT=${freePort} devant la commande. Ex: PORT=${freePort} ${ligne}`;
  }
  // Vite, Astro, svelte-kit, http-server → --port flag. Derrière `npm run x`, il faut `--`
  // pour que le drapeau aille au script et pas à npm.
  const ligne = cmd.split('\n')[0].slice(0, 60).replace(/\s*$/, '');
  const sep = /\b(?:npm|pnpm)\s+(?:run\s+)?[\w:-]+$/.test(ligne) && !/\s--(\s|$)/.test(ligne) ? ' --' : '';
  if (/(?:--port[= ]|-p\s+)\d{4,5}/i.test(ligne)) {
    return `Relance avec --port ${freePort}. Ex: ${ligne.replace(/(--port[= ]|-p\s+)\d{4,5}/i, `$1${freePort}`)}`;
  }
  return `Relance avec --port ${freePort}. Ex: ${ligne}${sep} --port ${freePort}`;
}

const allBusy = [...occupied.keys()].filter(p => p >= 3000).sort((a, b) => a - b);

const reason = [
  `[port-guard] Port ${intendedPort} déjà occupé (PID ${pid}).`,
  buildSuggestion(cmd, freePort),
  `Ports occupés ≥3000 : ${allBusy.slice(0, 15).join(', ')}.`,
  `IMPORTANT : ne pas tuer le processus ${pid} sans confirmation — il appartient peut-être à une autre session Claude active.`,
].join('\n');

// Blocage PreToolUse via exit code 2 + stderr — contrat documenté stable (l'ancien
// format {decision:'block'} en stdout n'est plus documenté pour PreToolUse).
process.stderr.write(reason + '\n');
process.exit(2);
