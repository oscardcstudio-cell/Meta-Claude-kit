// Message d'un `git commit` écrit dans un appel Bash, tel que git le recevra.
//
// Avant (revue PR #1) : commit-root-cause prenait tout le texte après `git commit`, commandes
// enchaînées comprises (`&& git push -u origin fix/onglet` déclenchait le rappel), et
// anti-recurrence-bugfix cherchait ses mots dans la commande entière, en sautant tout commit
// dont la commande contenait « merge » (« fix: merge des doublons… » passait sans rappel).
//
// messageCommit(commande, index, dossier) → { message } | { ignorer: raison } | null
//   index   : position du `git … commit` dans la commande (lib/commande-cwd.trouverGit)
//   dossier : dossier de la commande, pour relire un `-F fichier` relatif
// null : message introuvable (éditeur, fichier illisible) : ne rien deviner.

const fs = require('fs');
const path = require('path');

// Fin du segment `git commit …` : premier &&, ||, ; ou saut de ligne hors guillemets, hors $( … ).
function finSegment(s) {
  let q = null, prof = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '\\' && q === '"') { i++; continue; }
      if (ch === q) q = null;
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '(') { prof++; continue; }
    if (ch === ')') { if (prof) prof--; continue; }
    if (prof) continue;
    if (ch === '\n' || ch === ';') return i;
    if ((ch === '&' || ch === '|') && s[i + 1] === ch) return i;
  }
  return s.length;
}

const sansGuillemets = (v) => {
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1);
  if (v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
  return v;
};

function messageCommit(commande, index, dossier) {
  // trouverGit renvoie la position du séparateur qui précède `git` (&&, ;, ( …) : on le saute.
  const suite = commande.slice(index).replace(/^(?:&&|\|\|?|;|\n|\(|\s)+/, '');
  const fin = finSegment(suite);
  const seg = suite.slice(0, fin);

  if (/\s--no-edit\b/.test(seg)) return { ignorer: 'no-edit' };
  const aMessage = /\s(?:-m|-F|--message|--file)\b|\s-[a-zA-Z]*m\b/.test(seg);
  if (/\s--amend\b/.test(seg) && !aMessage) return { ignorer: 'amend sans message' };

  // -F - : message lu sur l'entrée standard, ici un heredoc qui suit le segment.
  const fichier = seg.match(/\s(?:-F|--file)(?:\s+|=)("[^"]+"|'[^']+'|\S+)/);
  if (fichier) {
    const f = sansGuillemets(fichier[1]);
    if (f === '-') {
      const h = suite.match(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*(?:\n|$)/);
      return h ? { message: h[3] } : null;
    }
    try { return { message: fs.readFileSync(path.resolve(dossier, f), 'utf8') }; } catch { return null; }
  }

  // -m / --message, éventuellement répétés (git les joint par une ligne vide), y compris -am.
  const parts = [];
  const RE = /\s(?:--message(?:=|\s+)|-[a-zA-Z]*m\s*)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s"']\S*)/g;
  let m;
  while ((m = RE.exec(seg)) !== null) parts.push(sansGuillemets(m[1]));
  return parts.length ? { message: parts.join('\n\n') } : null;
}

// Mots d'un message de correction. Bornes Unicode : `\b` de JS ne connaît que l'ASCII.
const L = '[\\p{L}\\p{N}_]';
const MOT_CORRECTIF = new RegExp(
  `(?<!${L})(?:fix(?:e[sd])?|bug(?:fix)?|hotfix|r[eé]pare\\p{L}*|corrig\\p{L}*|patch|erreur|error|crash\\p{L}*|broken|r[eé]sou(?:t|dre|lu)|resolve[sd]?)(?!${L})`,
  'iu');

module.exports = { messageCommit, finSegment, MOT_CORRECTIF };
