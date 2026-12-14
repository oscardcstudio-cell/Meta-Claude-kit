# Kit de démarrage Claude Code

C'est une configuration Claude Code éprouvée au quotidien : une posture de travail, des garde-fous automatiques, des agents spécialistes, quelques skills et des doctrines de fond. Elle a été dépersonnalisée pour que tu la fasses tienne en une première session.

## Installer

Prérequis : Node 18 ou plus, et Claude Code.

**À la main.** Depuis le dossier où tu veux ranger le dépôt :

```
git clone https://github.com/oscardcstudio-cell/Meta-Claude-kit
cd Meta-Claude-kit
node kit-ami/install.mjs --dry-run
node kit-ami/install.mjs
```

Le `--dry-run` montre tout ce que l'installeur ferait sans rien changer. Relance ensuite Claude Code pour activer les hooks.

**Avec Claude.** Colle ce prompt dans Claude Code :

```
Clone le dépôt https://github.com/oscardcstudio-cell/Meta-Claude-kit dans un dossier de mon choix, puis lance
`node kit-ami/install.mjs --dry-run` et montre-moi le résultat tel quel.
Quand j'ai vu la simulation, lance l'installation réelle
(`node kit-ami/install.mjs`). Si un fichier CLAUDE.kit.md existe ensuite
dans mon dossier ~/.claude, fusionne-le dans mon CLAUDE.md sans perdre
ce que j'y ai écrit. Enfin, lance l'entretien « Qui est en face » :
pose-moi tes questions une par une et remplis ce bloc.
```

## Ce que l'installeur fait, et ne fait pas

- Il sauvegarde `settings.json` en `settings.json.bak-<date>` avant de le fusionner. Il y ajoute les hooks du kit et une liste d'interdictions (force-push sur main, lecture des `.env`, `curl | bash`). Le reste de tes réglages ne bouge pas.
- Il remplace seulement `hooks/` et `doctrines/`, que le kit gère.
- Il n'ajoute `agents/`, `skills/` et `rules/` que s'ils n'existent pas, donc aucun de tes fichiers n'est écrasé.
- Si tu as déjà un `CLAUDE.md`, il le garde et pose celui du kit en `CLAUDE.kit.md`, à fusionner.
- Il n'active aucun mode « bypass » des permissions et n'impose aucun plugin.
- Tu peux le relancer sans créer de doublons.

## Ce qu'il y a dedans

| Dossier | Contenu |
|---|---|
| `CLAUDE.md` | La posture : tu juges, Claude tient le chantier. Quatre engagements : il porte la mémoire du projet, il regarde avant de montrer, il finit sans rendre de comptes, il décide ce qui est à lui et te laisse le reste. |
| `hooks/` | 12 garde-fous. `secret-scan` bloque un jeton écrit dans un fichier. `git-pat-guard` repère un jeton dans une URL git. `block-no-verify` refuse `--no-verify`. `git-add-guard` bloque `git add -A` et `git add .` quand une autre session travaille sur le même dépôt. `port-guard` bloque un serveur de dev lancé sur un port déjà pris, entre sessions. `protect-sensitive-files` arrête les `DROP COLUMN` et `DROP TABLE`. `config-protection` ralentit Claude quand il veut relâcher une règle de lint plutôt que corriger le code. `commit-root-cause` rappelle la cause racine dans un commit de bugfix. `anti-recurrence-bugfix` et `double-voie-erreur` poussent à soigner la cause, pas seulement le symptôme. `claude-md-write-guard` et `claude-md-line-guard` gardent les CLAUDE.md courts. |
| `agents/` | 12 agents spécialistes neutres : rédaction, UI/UX, business, marketing, création, conversion, pricing, gamification, game design, lecteur à froid, philosophie, LinkedIn. |
| `skills/` | `design-director`, `autoresearch`, `research`, `nommer-le-lecteur`. |
| `doctrines/` | Trois documents de fond : ingénierie de contexte, santé des CLAUDE.md, philosophie du bug. |

## Première session

Le bloc « Qui est en face » de `CLAUDE.md` est vide. Claude te pose 4 ou 5 questions courtes (ton métier, ton niveau technique, ce que tu lui délègues, ce que tu gardes, le ton que tu veux), puis il écrit tes réponses dans ce bloc. Cette étape rend la config à toi.

## Mettre à jour

Lance `git pull`, puis `node kit-ami/install.mjs`.

## Limites

Les hooks sont du JavaScript lancé par Node. Le mainteneur les teste avec `node scripts/test-kit-ami.mjs`, sur Linux uniquement : ils n'ont pas été testés sous Windows natif.
