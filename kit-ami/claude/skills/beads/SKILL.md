---
name: beads
description: Suivi des tâches d'un projet avec Beads (`bd`), un outil de tickets qui vit dans le dépôt, sans interface web. À utiliser au démarrage d'un projet, quand il y a plusieurs choses à faire ou à reprendre d'une session à l'autre, ou quand l'utilisateur dit « note-le », « qu'est-ce qui reste à faire », « reprends où on en était ». Pas pour une tâche d'un seul geste.
---

# Beads : les tâches restantes vivent dans le dépôt

Une liste de tâches dans la conversation disparaît à la fin de la session. Beads les garde dans le projet : `bd ready` dit ce qui reste, la session suivante reprend sans que l'utilisateur ait à se souvenir.

## 1. Vérifier l'outil

`bd --version`. S'il est absent, proposer à l'utilisateur de l'installer et le faire pour lui après son accord :

```
npm install -g @beads/bd
```

Pas de `curl … | bash` : les garde-fous du kit le refusent, et Node est déjà là.

## 2. Équiper un projet (une seule fois par projet)

Seulement dans un dépôt git qui est le projet de l'utilisateur (pas celui d'un tiers), et si `.beads/` n'existe pas :

1. `bd init --non-interactive --skip-agents` dans la racine du projet.
2. Ajouter au `.claude/settings.json` **du projet** un hook SessionStart qui lance `bd prime` (rappelle le mode d'emploi à chaque session, y compris après une compaction). Fusionner avec l'existant, ne rien écraser.
3. Ajouter au `CLAUDE.md` du projet cette section courte, en français (ne pas utiliser `bd setup claude`, qui écrit un bloc anglais plus long dans les fichiers de l'utilisateur) :

```
## Tâches = Beads
Les tâches restantes vivent dans Beads (`bd ready`, `bd list`), pas dans un fichier de notes. Une tâche finie : `bd close <id>`.
```

4. Montrer à l'utilisateur ce qui a changé dans le projet avant de commiter.

## 3. Au quotidien

- Début de session : `bd ready` ; dire en une ligne ce qui reste, sans réciter la liste.
- Une idée, un bug ou un « il faudra penser à… » qui sort en cours de route : `bd create "<titre court et concret>"` plutôt que le garder en tête.
- Je prends une tâche : `bd update <id> --claim`. Elle est finie et vérifiée : `bd close <id>`.
- `bd list` pour tout voir, `bd show <id>` pour le détail d'une tâche.

Une tâche = un résultat observable (« la page contact envoie un mail »), pas une activité (« travailler sur le contact »).
