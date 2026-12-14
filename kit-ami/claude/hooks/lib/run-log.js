// run-log.js — écriture partagée de hooks/run-log.jsonl avec rotation.
//
// Avant 2026-10-28 : ~17 hooks faisaient fs.appendFileSync(RUN_LOG, …) chacun de leur côté,
// la seule rotation vivait dans doc-audit-weekly.js, déclenché par une tâche planifiée
// absente de la machine → 4,4 Mo / 53 549 lignes, jamais tourné.
//
// Règle : tout hook qui écrit dans run-log passe par appendRunLog(). Taille max MAX_BYTES ;
// au-delà, le fichier courant devient run-log.archive.jsonl (UNE archive, écrasée) et un
// nouveau fichier repart de zéro. Lecteurs (contract-check) : lire archive + courant.

const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_FILE = path.join(os.homedir(), '.claude', 'hooks', 'run-log.jsonl');
// 3 Mo ≈ 35 000 lignes ≈ 5 jours au rythme mesuré le 2026-10-28 (≈ 7 000 lignes/jour) ;
// archive + courant couvrent donc toujours ≥ 5 jours, en général ~7-10.
const MAX_BYTES = 3 * 1024 * 1024;
// Un verrou `.lock` plus vieux que ça = laissé par un process tué en pleine rotation → ignoré.
const LOCK_STALE_MS = 30_000;

const archiveOf = file => file.replace(/\.jsonl$/, '') + '.archive.jsonl';

// Tourne `file` s'il dépasse maxBytes. Renvoie {bytes, archive} si rotation, sinon null.
// Ne lève jamais.
//
// Concurrence (4 hooks node par édition, 18 par SessionStart, tous écrivent ici) : la rotation
// est sérialisée par un fichier verrou créé en exclusif (`wx`, atomique). Sans verrou, deux
// hooks voyant le fichier plein au même instant tournaient tous les deux : le second supprimait
// l'archive que le premier venait de poser (3 Mo d'historique perdus) puis renommait un courant
// quasi vide par-dessus. Sous verrou, la taille est re-vérifiée (le premier a peut-être déjà
// tourné) et le rename remplace l'archive sans unlink préalable (atomique, Windows inclus).
function rotateIfNeeded(file = DEFAULT_FILE, maxBytes = MAX_BYTES) {
  try {
    if (fs.statSync(file).size <= maxBytes) return null;
    const lock = file + '.lock';
    let fd;
    try { fd = fs.openSync(lock, 'wx'); }
    catch (e) {
      if (!e || e.code !== 'EEXIST') return null;
      // Verrou tenu : un autre hook tourne pour nous → rien à faire. Verrou périmé (crash) → on
      // le retire et on réessaie une seule fois.
      let age = 0;
      try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { return null; }
      if (age < LOCK_STALE_MS) return null;
      try { fs.unlinkSync(lock); fd = fs.openSync(lock, 'wx'); } catch { return null; }
    }
    try {
      const size = fs.statSync(file).size;   // re-vérifié sous verrou
      if (size <= maxBytes) return null;
      const archive = archiveOf(file);
      fs.renameSync(file, archive);          // remplace l'archive précédente (une seule archive)
      return { bytes: size, archive };
    } finally {
      try { fs.closeSync(fd); } catch {}
      try { fs.unlinkSync(lock); } catch {}
    }
  } catch { return null; }
}

// Même signature que fs.appendFileSync(file, text) pour un remplacement mécanique.
// Peut lever comme appendFileSync (les appelants l'entourent déjà d'un try).
function appendRunLog(file, text, maxBytes = MAX_BYTES) {
  const target = file || DEFAULT_FILE;
  rotateIfNeeded(target, maxBytes);
  fs.appendFileSync(target, text);
}

// Lignes de l'archive puis du courant (ordre chronologique), pour les lecteurs.
function readRunLogLines(file = DEFAULT_FILE) {
  const read = f => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
  return read(archiveOf(file)).concat(read(file));
}

module.exports = { appendRunLog, rotateIfNeeded, readRunLogLines, archiveOf, MAX_BYTES, LOCK_STALE_MS, DEFAULT_FILE };
