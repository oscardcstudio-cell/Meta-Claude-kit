// Dossier où tourne vraiment une commande git écrite dans un appel Bash.
//
// Le cwd de l'événement est celui de la session, pas celui de la commande : `cd <worktree> &&
// git commit -a`, `(cd ../autre && git push)` ou `git -C <dossier> push` visent un autre dépôt.
// Juger sur le cwd de la session a produit deux faux positifs : git-add-guard (2026-11-12,
// worktree du scratchpad) et check-links-guard (2026-09-20, push depuis un worktree).
//
// dossierCible(commande, idx, base) : le dernier `cd <dossier>` placé avant la position idx,
// résolu depuis base (le cwd de la session) ; base s'il n'y en a pas.

const os = require('os');
const path = require('path');

const ARG = String.raw`("[^"\n]+"|'[^'\n]+'|[^\s&|;()]+)`;
const SEP = String.raw`(?:^|&&|\|\|?|;|\n|\()`;
const sansGuillemets = (s) => s.replace(/^["']|["']$/g, '');

function resoudre(dir, base) {
  if (dir === '~' || dir.startsWith('~/')) dir = path.join(os.homedir(), dir.slice(1));
  return path.resolve(base, dir);
}

// Les parenthèses d'un sous-shell (`( … )`, `$( … )`) bornent la portée d'un `cd` : après
// `(cd /x && npm test) && git push`, le push tourne dans base, pas dans /x (revue PR #1).
// Les parenthèses écrites dans une chaîne entre guillemets (message de commit) ne comptent pas.
function masquerChaines(c) {
  return c.replace(/"(?:[^"\\\n]|\\.)*"|'[^'\n]*'/g, (q) => q.replace(/[()]/g, ' '));
}

function dossierCible(commande, idx, base) {
  const avant = masquerChaines(commande.slice(0, idx));
  // `cd` en tête de segment, ou juste après la parenthèse d'un sous-shell (déjà prise comme jeton).
  const TOK = new RegExp(`(\\()|(\\))|(?:^|&&|\\|\\|?|;|\\n|(?<=\\())\\s*cd\\s+${ARG}`, 'g');
  const pile = [];
  let dir = base, t;
  while ((t = TOK.exec(avant)) !== null) {
    if (t[1]) { pile.push(dir); continue; }
    if (t[2]) { if (pile.length) dir = pile.pop(); continue; }
    dir = resoudre(sansGuillemets(t[3]), dir);
  }
  return dir;
}

// Position et dossier de la première commande `git [options globales] <sous-commande>` en tête
// de segment ; null si absente. Options globales reconnues : `-C <dossier>`, `-c clé=valeur`,
// `--xxx[=v]`. `git -C` l'emporte sur un `cd` qui précède (plusieurs -C se cumulent, comme git).
function trouverGits(commande, sousCommande, base) {
  const OPT = `(?:\\s+(?:-C\\s+${ARG}|-c\\s+\\S+|--[\\w-]+(?:=\\S+)?))`;
  const RE = new RegExp(`${SEP}\\s*git(${OPT}*)\\s+${sousCommande}\\b`, 'gi');
  const out = [];
  let m;
  while ((m = RE.exec(commande)) !== null) {
    let dossier = dossierCible(commande, m.index, base);
    // `(git push` : la parenthèse prise par SEP ouvre un sous-shell sans changer de dossier.
    const C = new RegExp(`-C\\s+${ARG}`, 'g');
    let c;
    while ((c = C.exec(m[1] || '')) !== null) dossier = resoudre(sansGuillemets(c[1]), dossier);
    out.push({ index: m.index, cwd: dossier });
    if (m[0].length === 0) RE.lastIndex++;
  }
  return out;
}

// Première occurrence (compatibilité) ; trouverGits pour les contrôler toutes.
function trouverGit(commande, sousCommande, base) {
  return trouverGits(commande, sousCommande, base)[0] || null;
}

module.exports = { dossierCible, trouverGit, trouverGits };
