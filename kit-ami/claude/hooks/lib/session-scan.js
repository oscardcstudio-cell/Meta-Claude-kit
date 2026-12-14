// session-scan.js — logique partagée de détection des sessions Claude concurrentes
// + ports dev occupés sur un projet (git toplevel).
//
// Source unique consommée par :
//   - hooks/concurrent-session-guard.js  (SessionStart — awareness passive)
//   - skills/dev-server/scripts/dev-status.mjs  (commande `status` — verdict actif)
//
// Pourquoi un module partagé : la logique « quelle conv possède quel serveur »
// (scan des transcripts ~/.claude/projects/*.jsonl, mtime = heartbeat) ne doit
// exister qu'à un seul endroit (règle d'or meta : zéro duplication d'un outil partagé).
// 100 % disque + netstat → marche en bypassPermissions (aucun MCP requis).

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const SESSIONS = path.join(os.homedir(), '.claude', 'sessions');
const ACTIVE_MS = 30 * 60_000;
// Bornage de lecture (perf SessionStart, 2026-10-28 : 2,5 s -> < 0,5 s). Un transcript frais
// peut peser des dizaines de Mo ; on lit l'en-tete (cwd + sessionId) AVANT de decider si la
// conv concerne ce projet, puis seulement la queue (activite recente) pour touched/ports.
const HEAD_BYTES = 64 * 1024;
const TAIL_BYTES = 2 * 1024 * 1024;
// ports dev connus (launch.json subvention_match : 5173/5180/4173/5000 + atlas 5199 + usuels)
const DEFAULT_DEV_PORTS = [5173, 5174, 5180, 4173, 5000, 3000, 8080, 8000, 5199];

const safe = (fn, d) => { try { return fn(); } catch { return d; } };

function gitToplevel(cwd) {
  return execSync('git rev-parse --show-toplevel',
    { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
    .trim().replace(/\\/g, '/');
}

// git toplevel d'un cwd, caché (repos imbriqués : subvention_match est un repo
// distinct SOUS ~/projets → comparer les toplevels EXACTS, pas un startsWith).
function makeToplevelResolver() {
  const cache = new Map();
  return function toplevelOf(dir) {
    const key = dir.toLowerCase();
    if (cache.has(key)) return cache.get(key);
    let top = null;
    try { top = gitToplevel(dir).toLowerCase(); } catch {}
    cache.set(key, top);
    return top;
  };
}

// Lit [start, start+len) d'un fichier en utf8. Renvoie '' sur erreur.
function readSlice(file, start, len) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(len);
    const n = fs.readSync(fd, buf, 0, len, start);
    return buf.toString('utf8', 0, n);
  } catch { return ''; }
  finally { if (fd !== undefined) safe(() => fs.closeSync(fd)); }
}

// Lignes JSONL de l'en-tete (ligne partielle finale retiree si le fichier continue).
function headLines(file, size) {
  if (size <= HEAD_BYTES) return readSlice(file, 0, size).split('\n').filter(Boolean);
  const ls = readSlice(file, 0, HEAD_BYTES).split('\n');
  ls.pop();
  return ls.filter(Boolean);
}

// Lignes JSONL de la queue (ligne partielle initiale retiree).
function tailLines(file, size) {
  const start = Math.max(0, size - TAIL_BYTES);
  const ls = readSlice(file, start, size - start).split('\n');
  if (start > 0) ls.shift();
  return ls.filter(Boolean);
}

// cwd/sessionId du premier objet qui les porte.
function findIds(lines) {
  let fcwd, fsid;
  for (const l of lines) {
    let o; try { o = JSON.parse(l); } catch { continue; }
    if (o.sessionId && !fsid) fsid = o.sessionId;
    if (o.cwd && !fcwd) fcwd = o.cwd;
    if (fcwd && fsid) break;
  }
  return { fcwd, fsid };
}

// --- scan des transcripts → autres sessions actives sur le même projet ---
// rootNorm null = pas de filtre projet (scanFileOwners : le fichier visé suffit à décider).
// maxAgeMs borne la fraîcheur du transcript (défaut ACTIVE_MS, fenêtre d'awareness).
function scanOtherSessions({ rootNorm, selfTranscript, selfSessionId, devPorts, maxAgeMs = ACTIVE_MS }) {
  const now = Date.now();
  const toplevelOf = makeToplevelResolver();
  const others = [];

  for (const dir of safe(() => fs.readdirSync(PROJECTS), [])) {
    const full = path.join(PROJECTS, dir);
    if (!safe(() => fs.statSync(full).isDirectory(), false)) continue;
    for (const fn of safe(() => fs.readdirSync(full), [])) {
      if (!fn.endsWith('.jsonl')) continue;
      const file = path.join(full, fn);
      const st = safe(() => fs.statSync(file), null);
      if (!st || now - st.mtimeMs > maxAgeMs) continue;           // inactif → skip
      if (file.replace(/\\/g, '/').toLowerCase() === selfTranscript) continue;

      // 1) en-tete seul -> cwd + sessionId ; repli si l'en-tete n'en porte pas (premiere ligne
      //    > 64 Ko, ex. image collee dans le premier message) : fichier entier s'il est petit,
      //    queue sinon. Sans ce repli, une conv fraiche ouverte sur une capture d'ecran etait
      //    invisible (faux negatif : deux convs sur le meme fichier sans alerte).
      const head = headLines(file, st.size);
      let { fcwd, fsid } = findIds(head);
      const small = st.size <= HEAD_BYTES + TAIL_BYTES;
      let tail = null, whole = null;
      if (!fcwd) {
        if (small) { whole = readSlice(file, 0, st.size).split('\n').filter(Boolean); ({ fcwd, fsid } = findIds(whole)); }
        else { tail = tailLines(file, st.size); ({ fcwd, fsid } = findIds(tail)); }
      }
      if (!fcwd) continue;
      if (fsid && selfSessionId && fsid === selfSessionId) continue;   // moi (sécurité si transcript_path absent)

      // 2) filtre projet AVANT toute lecture lourde. Le toplevel git d'un dossier est lui-meme
      //    ou un ancetre -> un cwd hors de rootNorm ne peut pas matcher : pas de spawn git
      //    (~70 ms) ni de lecture du transcript.
      const fcwdNorm = fcwd.replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
      if (rootNorm !== null) {
        if (fcwdNorm !== rootNorm && !fcwdNorm.startsWith(rootNorm + '/')) continue;
        const otherTop = toplevelOf(fcwd) || fcwdNorm;
        if (otherTop !== rootNorm) continue;
      }

      // 3) corps : fichier entier s'il est petit, sinon en-tete + queue (activite recente).
      const lines = small
        ? (whole || readSlice(file, 0, st.size).split('\n').filter(Boolean))
        : head.concat(tail || tailLines(file, st.size));

      let title, lastUser = '';
      // touched : fichier(chemin brut) -> timestamp DE LA DERNIÈRE TOUCHE (ms epoch), pas le
      // mtime global du transcript. Root cause du faux positif (l'utilisateur 2026-07-06) : une conv qui
      // édite un fichier une fois puis pivote vers une tâche sans rapport restait "propriétaire"
      // bloquante de ce fichier tant que SON transcript restait frais pour N'IMPORTE QUELLE
      // raison — le mtime du .jsonl ne dit rien sur QUAND ce fichier précis a été touché.
      const touched = new Map();
      const ports = new Set();
      for (const l of lines) {
        let o; try { o = JSON.parse(l); } catch { continue; }
        if (o.type === 'custom-title') {
          const t = o.title || o.customTitle || (o.message && o.message.title);
          if (t) title = t;
        }
        if (o.type === 'user' && o.message) {
          const c = o.message.content;
          const t = typeof c === 'string' ? c
            : (Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text || '').join(' ') : '');
          if (t && !t.trim().startsWith('<') && t.trim().length > 1) lastUser = t.trim();
        }
        if (o.type === 'assistant' && o.message && Array.isArray(o.message.content)) {
          // Timestamp de CETTE ligne (ISO string top-level, présent sur les events assistant) —
          // fallback sur le mtime du fichier si absent/imparsable (transcript legacy sans champ).
          const lineTs = Date.parse(o.timestamp);
          const ts = Number.isFinite(lineTs) ? lineTs : st.mtimeMs;
          for (const c of o.message.content) {
            if (c.type !== 'tool_use') continue;
            const inp = c.input || {};
            if ((c.name === 'Edit' || c.name === 'Write' || c.name === 'NotebookEdit') && inp.file_path) {
              // garde le timestamp le PLUS RÉCENT si le même fichier est touché plusieurs fois.
              const prev = touched.get(inp.file_path);
              if (prev == null || ts > prev) touched.set(inp.file_path, ts);
            }
            if (c.name === 'Bash' && inp.command) {
              const m = String(inp.command).match(/(?::|port[ =]+|localhost:|0\.0\.0\.0:|http\.server\s+)(\d{4,5})/gi);
              if (m) for (const mm of m) { const p = mm.match(/(\d{4,5})/); if (p) ports.add(p[1]); }
            }
            if ((c.name || '').toLowerCase().includes('preview') && inp.port) ports.add(String(inp.port));
          }
        }
      }
      others.push({
        title: (title || lastUser || '(sans titre)').replace(/\s+/g, ' ').slice(0, 70),
        sessionId: fsid || null,
        ageMin: Math.round((now - st.mtimeMs) / 60000),
        mtimeMs: st.mtimeMs,
        touched: [...touched.keys()].map(f => path.basename(f)).slice(0, 6),
        // {file, ts} par fichier touché — ts = dernière touche RÉELLE de CE fichier (pas le
        // mtime du transcript). Consommé par computeCollisions (ci-dessous) et par
        // file-collision-guard (décision de blocage par-fichier, pas par-conv).
        // Chemin relatif → résolu contre le cwd de CETTE conv, comme le fait file-collision-guard
        // pour la conv courante ; sinon les deux formes ne se rencontrent jamais.
        touchedFull: [...touched.entries()].map(([f, ts]) => ({ file: path.resolve(fcwd, f).replace(/\\/g, '/').toLowerCase(), ts })),
        ports: [...ports].filter(p => devPorts.includes(+p)),
      });
    }
  }
  return others;
}

// --- ports dev occupés (netstat = vérité système) → [{port, pid}] ---
function scanBusyPorts(devPorts) {
  const busy = [];
  try {
    const out = execSync('netstat -ano -p tcp',
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 1500, windowsHide: true });
    const listening = new Map();
    for (const line of out.split('\n')) {
      if (!/LISTENING/i.test(line)) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4) continue;
      const local = parts[1] || '';
      const pid = parts[parts.length - 1];
      const pm = local.match(/:(\d+)$/);
      if (!pm) continue;
      const port = +pm[1];
      if (devPorts.includes(port) && !listening.has(port)) listening.set(port, pid);
    }
    for (const [port, pid] of listening) busy.push({ port, pid });
  } catch {}
  return busy;
}

// --- collisions de fichiers : même fichier édité par 2+ autres convs ---
function computeCollisions(others) {
  const fileToConvs = new Map();
  for (const o of others) {
    for (const { file: f } of o.touchedFull || []) {
      if (!fileToConvs.has(f)) fileToConvs.set(f, new Set());
      fileToConvs.get(f).add(o.title);
    }
  }
  const collisions = [];
  for (const [file, convs] of fileToConvs) {
    if (convs.size >= 2) collisions.push({ file: path.basename(file), convs: [...convs] });
  }
  const isCode = f => !/\.(md|txt|json)$/i.test(f);
  collisions.sort((a, b) => (isCode(b.file) ? 1 : 0) - (isCode(a.file) ? 1 : 0));
  return collisions;
}

// --- liveness PROCESSUS d'une session Claude (signal fiable, ≠ mtime du transcript) ---
// ~/.claude/sessions/<pid>.json = {pid, sessionId, cwd, ...} écrit par le harness pour
// CHAQUE session interactive vivante, et SUPPRIMÉ à la fermeture. Donc une conv fermée
// par l'utilisateur disparaît instantanément ici (≠ son .jsonl dont le mtime reste « frais » 30min).
// On confirme en plus que le PID tourne réellement (claude.exe/node.exe) pour ne pas se
// faire piéger par un fichier orphelin laissé par un process crashé.
//
// Renvoie un Set des sessionId VIVANTS. Si le scan échoue (pas de dossier, tasklist KO) →
// renvoie null = « liveness indéterminée » : l'appelant retombe alors sur le seuil de
// fenêtre courte (BLOCK_ACTIVE_MS côté guard), jamais sur un blocage permanent.
function liveSessionIds() {
  const files = safe(() => fs.readdirSync(SESSIONS).filter(f => f.endsWith('.json')), null);
  if (!files || !files.length) return null;

  // PIDs candidats déclarés vivants par le harness.
  const byPid = new Map();   // pid(string) -> sessionId
  for (const fn of files) {
    const o = safe(() => JSON.parse(fs.readFileSync(path.join(SESSIONS, fn), 'utf8')), null);
    if (o && o.sessionId) byPid.set(String(o.pid != null ? o.pid : fn.replace(/\.json$/, '')), o.sessionId);
  }
  if (!byPid.size) return null;

  // Filtre par PID reellement en cours d'execution : process.kill(pid, 0) teste l'existence
  // sans envoyer de signal (ESRCH = mort, EPERM = vivant mais pas a nous). Remplace un
  // `tasklist` global qui coutait 1,3 a 1,9 s par SessionStart (mesure 2026-10-28).
  const live = new Set();
  for (const [pid, sid] of byPid) {
    const n = Number(pid);
    if (!Number.isInteger(n) || n <= 0) { live.add(sid); continue; }   // pid illisible -> on fait confiance au fichier
    // ESRCH = mort ; EPERM = vivant mais d'un autre utilisateur ; autre erreur = indetermine,
    // et comme avant (tasklist) on fait alors confiance a la presence du fichier.
    try { process.kill(n, 0); live.add(sid); }
    catch (e) { if (!e || e.code !== 'ESRCH') live.add(sid); }
  }
  return live.size ? live : null;
}

/**
 * Scan complet d'un projet : sessions concurrentes + ports occupés + collisions.
 * @param {object} opts
 * @param {string} opts.cwd            répertoire courant (pour résoudre le git toplevel)
 * @param {string} [opts.selfTranscript] transcript de la session courante (à exclure), normalisé ou non
 * @param {string} [opts.selfSessionId]  sessionId courant (à exclure)
 * @param {number[]} [opts.devPorts]     ports à surveiller (défaut DEFAULT_DEV_PORTS)
 * @param {boolean} [opts.withLiveness]  annoter chaque `other` avec `.alive` (PID vivant ?).
 *   Défaut false → AUCUN changement pour les consommateurs awareness (concurrent-session-guard,
 *   dev-status). Seul file-collision-guard l'active pour resserrer sa décision de BLOCAGE.
 * @returns {{projectRoot:string|null, rootNorm:string|null, others:Array, busyPorts:Array, collisions:Array}}
 */
function scanProject({ cwd = process.cwd(), selfTranscript = '', selfSessionId = '', devPorts, withLiveness = false } = {}) {
  const ports = (devPorts && devPorts.length) ? [...new Set(devPorts)] : DEFAULT_DEV_PORTS;
  let projectRoot;
  try { projectRoot = gitToplevel(cwd); }
  catch { return { projectRoot: null, rootNorm: null, others: [], busyPorts: scanBusyPorts(ports), collisions: [] }; }

  const rootNorm = projectRoot.toLowerCase();
  const selfT = (selfTranscript || '').replace(/\\/g, '/').toLowerCase();
  const others = scanOtherSessions({ rootNorm, selfTranscript: selfT, selfSessionId, devPorts: ports });

  // Annotation liveness opt-in : `o.alive` = true (PID vivant), false (mort), ou null
  // (indéterminé → l'appelant retombe sur le seuil de fenêtre). N'altère pas la forme
  // pour les consommateurs qui ne demandent pas withLiveness.
  if (withLiveness) {
    const live = liveSessionIds();   // Set<sessionId> ou null si indéterminé
    for (const o of others) {
      o.alive = live === null ? null : (o.sessionId ? live.has(o.sessionId) : null);
    }
  }
  const busyPorts = scanBusyPorts(ports);
  const collisions = computeCollisions(others);
  return { projectRoot, rootNorm, others, busyPorts, collisions };
}

/**
 * Autres sessions qui ont touché `file`, QUEL QUE SOIT leur projet.
 *
 * Pourquoi pas scanProject : il filtre par le repo du cwd de la session courante. Or le
 * fichier écrit peut vivre ailleurs (conv ouverte à la racine meta qui édite un repo
 * imbriqué, ou session cloud qui édite un repo voisin) : l'autre conv était alors
 * invisible et l'écriture concurrente passait. Ici seul le chemin compte.
 * @param {object} opts
 * @param {string} opts.file           chemin ABSOLU visé (normalisé ici)
 * @param {number} opts.maxAgeMs        fraîcheur max du transcript (une touche récente l'implique)
 * @returns {Array} others filtrés, chacun annoté `.alive` (true|false|null) si withLiveness
 */
function scanFileOwners({ file, selfTranscript = '', selfSessionId = '', maxAgeMs = ACTIVE_MS, withLiveness = false } = {}) {
  const target = String(file || '').replace(/\\/g, '/').toLowerCase();
  if (!target) return [];
  const selfT = (selfTranscript || '').replace(/\\/g, '/').toLowerCase();
  const others = scanOtherSessions({ rootNorm: null, selfTranscript: selfT, selfSessionId, devPorts: [], maxAgeMs })
    .filter(o => (o.touchedFull || []).some(t => t.file === target));
  if (withLiveness && others.length) {
    const live = liveSessionIds();
    for (const o of others) o.alive = live === null ? null : (o.sessionId ? live.has(o.sessionId) : null);
  }
  return others;
}

module.exports = { scanProject, scanFileOwners, scanBusyPorts, computeCollisions, DEFAULT_DEV_PORTS };
