# Kit de démarrage Claude Code

C'est une configuration Claude Code éprouvée au quotidien : une posture de travail, des garde-fous automatiques, des agents spécialistes, quelques skills, des doctrines de fond, et deux outils qui lui apprennent à bien travailler dans la durée : le plugin Superpowers (méthodes de travail) et Beads (tâches qui survivent d'une session à l'autre). Elle a été dépersonnalisée pour que tu la fasses tienne en une première session. Tu n'as pas besoin de tout prendre : l'installeur compare le kit à ce que tu as déjà et n'applique que ce que tu retiens.

## Installer

Prérequis : Node 18 ou plus, et Claude Code.

**Avec Claude (le chemin conseillé).** Colle ce prompt dans Claude Code. Il compare le kit à ton installation, te propose quoi prendre, quoi laisser, quoi fusionner, et n'applique rien sans ton accord.

```
Clone le dépôt https://github.com/oscardcstudio-cell/Meta-Claude-kit dans un dossier de mon choix, mais n'installe rien tout de suite.

1. Regarde mon installation existante dans ~/.claude (CLAUDE.md, settings.json, hooks, agents, skills, rules, plugins). Lance `node kit-ami/install.mjs --inventory` : il compare le kit à ce que j'ai déjà. Lis aussi kit-ami/README.md et kit-ami/claude/CLAUDE.md.
2. Regarde aussi si j'ai déjà le plugin Superpowers et l'outil Beads (`bd`), explique-moi en une phrase ce que chacun m'apporterait, et propose-les moi. Propose-moi aussi, en une phrase chacun, les plugins optionnels de l'installeur (playwright, humanizer, caveman, claude-md-management, claude-code-setup, mattpocock-skills) et ne pose que ceux que j'accepte. Pose-moi des questions courtes, une à la fois, sur ce que je fais avec Claude et sur ce que j'ai déjà mis en place. Puis propose-moi, élément par élément : à PRENDRE (absent chez moi et utile), à LAISSER (je l'ai déjà ou ça ne me sert pas), à FUSIONNER (présent chez moi et différent : dis ce qu'apporte chaque version et propose la fusion), et ce qui ferait doublon avec mes outils.
3. Attends mon accord. Ensuite lance l'installeur en simulation (`--dry-run`) avec les options `--take`, `--skip` et `--overwrite` qui correspondent à mes choix, montre-moi le résultat, puis applique. Les fusions, fais-les toi-même fichier par fichier, avec sauvegarde. N'écrase jamais rien sans mon accord.
4. Termine par l'entretien « Qui est en face » du CLAUDE.md : pose-moi 4 ou 5 questions et remplis ce bloc.
```

**À la main.** Depuis le dossier où tu veux ranger le dépôt :

```
git clone https://github.com/oscardcstudio-cell/Meta-Claude-kit
cd Meta-Claude-kit
node kit-ami/install.mjs --inventory
node kit-ami/install.mjs --dry-run
node kit-ami/install.mjs
```

`--inventory` affiche pour chaque élément du kit s'il est absent, identique ou différent chez toi, liste ce que tu as déjà et que le kit n'a pas, et dit si l'outil `bd` (Beads) est présent sur ta machine. `--dry-run` montre ce que l'installeur ferait sans rien écrire. Relance ensuite Claude Code pour activer les hooks.

Tu choisis ce que tu prends avec ces options, qui acceptent des listes séparées par des virgules :

| Option | Effet |
|---|---|
| `--take <ids>` | N'installe que ces éléments (sans option, tout le kit et Superpowers). |
| `--skip <ids>` | Exclut ces éléments. |
| `--overwrite <ids>` | Remplace un élément qui existe chez toi et diffère. |
| `--target <dossier>` | Installe ailleurs que dans `~/.claude`. |

Les identifiants sont `hooks:<nom>`, `agents:<nom>`, `skills:<nom>`, `rules:<fichier>`, `doctrines`, `claude-md`, `settings-deny`, `settings-hooks`, `plugin:superpowers` et les six plugins optionnels : `plugin:playwright`, `plugin:humanizer`, `plugin:caveman`, `plugin:claude-md-management`, `plugin:claude-code-setup` et `plugin:mattpocock-skills`.

Deux exemples. `node kit-ami/install.mjs --skip hooks:port-guard,agents:meta-linkedin` installe tout le kit sauf ces deux éléments. `node kit-ami/install.mjs --take plugin:humanizer,plugin:playwright` active seulement ces deux plugins, rien d'autre.

## Ce que l'installeur fait, et ne fait pas

- Sans option, il prend tout le kit. Côté plugins, seul Superpowers est pris sans option : les six autres ne s'activent que si tu les nommes dans `--take`.
- Il ajoute un élément absent chez toi et ignore un élément identique.
- Un élément qui existe chez toi et diffère reste tel quel et sort en conflit. Il n'est jamais écrasé, sauf si tu le nommes dans `--overwrite` (l'ancienne version part alors dans `kit-backup-<date>/`) ou si c'est le kit lui-même qui l'avait posé (c'est une mise à jour).
- Il ne touche jamais à ton `CLAUDE.md` : celui du kit arrive en `CLAUDE.kit.md`, à fusionner.
- Il sauvegarde `settings.json` en `settings.json.bak-<date>` puis le fusionne. Il branche seulement les hooks que tu as retenus et qui sont bien ceux du kit. Un hook à toi du même nom reste branché tel quel.
- Il ajoute à `permissions.deny` les interdictions du kit (force-push sur main, lecture des `.env`, `curl | bash`), sauf si tu exclus `settings-deny`.
- Il n'active aucun mode « bypass » des permissions.
- Il active le plugin Superpowers dans `settings.json` (`enabledPlugins`, identifiant `superpowers@claude-plugins-official`) sans le copier dans le kit. Si tu y as déjà mis `false`, il respecte ton choix. Tu l'évites avec `--skip plugin:superpowers`.
- Les plugins optionnels alourdissent le contexte de Claude, d'où leur absence par défaut. Pour `humanizer` et `caveman`, il déclare aussi leur catalogue (`extraKnownMarketplaces`) ; les quatre autres viennent du catalogue officiel. Un `false` que tu as mis toi-même reste respecté. Comme `--take` ne pose que ce que tu nommes, lance l'installeur une fois sans option pour le kit, puis une fois avec `--take plugin:...` pour les plugins.
- Il n'installe pas Beads : c'est le skill `beads` qui te propose la commande, le moment venu.
- Tu peux le relancer sans créer de doublons.

## Ce qu'il y a dedans

| Dossier | Contenu |
|---|---|
| `CLAUDE.md` | La posture : tu juges, Claude tient le chantier. Quatre engagements : il porte la mémoire du projet, il regarde avant de montrer, il finit sans rendre de comptes, il décide ce qui est à lui et te laisse le reste. |
| `hooks/` | 12 garde-fous. `secret-scan` bloque un jeton écrit dans un fichier. `git-pat-guard` repère un jeton dans une URL git. `block-no-verify` refuse `--no-verify`. `git-add-guard` bloque `git add -A` et `git add .` quand une autre session travaille sur le même dépôt. `port-guard` bloque un serveur de dev lancé sur un port déjà pris, entre sessions. `protect-sensitive-files` arrête les `DROP COLUMN` et `DROP TABLE`. `config-protection` ralentit Claude quand il veut relâcher une règle de lint plutôt que corriger le code. `commit-root-cause` rappelle la cause racine dans un commit de bugfix. `anti-recurrence-bugfix` et `double-voie-erreur` poussent à soigner la cause, pas seulement le symptôme. `claude-md-write-guard` et `claude-md-line-guard` gardent les CLAUDE.md courts. |
| `agents/` | 12 agents spécialistes neutres : rédaction, UI/UX, business, marketing, création, conversion, pricing, gamification, game design, lecteur à froid, philosophie, LinkedIn. |
| `skills/` | 5 skills : `design-director`, `autoresearch`, `research`, `nommer-le-lecteur`, `beads`. |
| `doctrines/` | Trois documents de fond : ingénierie de contexte, santé des CLAUDE.md, philosophie du bug. |
| Superpowers | Un plugin tiers de Claude Code, qui n'est pas dans le kit : l'installeur l'active seulement. Il apporte des méthodes de travail : réfléchir avant de construire (brainstorming), déboguer méthodiquement, découper en plans d'étapes. Le `CLAUDE.md` du kit dit à Claude de le charger de lui-même quand c'est utile : une nouvelle fonctionnalité sur plusieurs fichiers, un bug qui résiste, un travail à découper. Tu n'as rien à demander. |
| Plugins optionnels | Six plugins tiers, jamais pris par défaut. `playwright` : Claude pilote un navigateur pour regarder une page ou une appli avant de te la montrer. `humanizer` réécrit un texte pour en retirer les tournures qui sentent l'IA. `caveman` impose des réponses très courtes, en style télégraphique, pour économiser du quota : c'est un choix de style, à ne prendre que si ça te plaît. `claude-md-management` audite et met à jour les fichiers `CLAUDE.md`. `claude-code-setup` recommande hooks, skills et plugins adaptés à ton projet. `mattpocock-skills` apporte des skills d'ingénierie logicielle (tests d'abord, revue de code, diagnostic de bugs), utiles surtout si tu codes. |
| Beads | Un outil de tâches (`bd`) qui vit dans le dépôt du projet, sans interface web. Les tâches restantes survivent d'une session à l'autre : Claude reprend là où tu en étais. Le kit livre le skill `beads` et une règle dans le `CLAUDE.md`. L'outil lui-même n'est pas installé par l'installeur : le skill te propose de lancer `npm install -g @beads/bd` et attend ton accord. Il équipe ensuite chaque projet une seule fois : `bd init`, un hook de rappel au démarrage, une section dans le `CLAUDE.md` du projet. |

## Première session

Le bloc « Qui est en face » de `CLAUDE.md` est vide. Claude te pose 4 ou 5 questions courtes (ton métier, ton niveau technique, ce que tu lui délègues, ce que tu gardes, le ton que tu veux), puis il écrit tes réponses dans ce bloc. Cet entretien fait partie de l'installation guidée : c'est lui qui rend la config à toi.

## Mettre à jour

Lance `git pull`, puis relance le même prompt ou `node kit-ami/install.mjs`. Les éléments posés par le kit se mettent à jour, les tiens ne bougent pas.

## Limites

Les hooks sont du JavaScript lancé par Node. Le mainteneur les teste avec `node scripts/test-kit-ami.mjs`, sur Linux uniquement : ils n'ont pas été testés sous Windows natif.

Les plugins (Superpowers et les six optionnels) dépendent du catalogue de plugins de Claude Code, et leur activation n'a pas été testée sur une machine neuve. Si le plugin n'apparaît pas après le redémarrage, tape `/plugin` dans Claude Code pour l'installer depuis le catalogue officiel.

Beads demande Node et npm, parce que `bd` s'installe avec `npm install -g @beads/bd`.
