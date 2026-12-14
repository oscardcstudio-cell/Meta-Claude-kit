---
name: nommer-le-lecteur
description: Décide si une chose proposée doit EXISTER, avant de l'écrire. À invoquer avant toute feature non-triviale, et dès qu'on s'apprête à ajouter un artefact durable — champ, colonne, table, endpoint, événement, flag, fichier de config, module, page, dashboard, fichier .md. Exige de nommer le lecteur présent de chaque ajout et de passer le test d'absence ; rejette les justifications molles (« ça servira plus tard », roadmap, stockage seul, flexibilité). Ne pas invoquer pour un fix mécanique, une correction de bug dont la cause est connue, ni pour relire un diff déjà écrit.
---

# Nommer le lecteur

Une proposition est une hypothèse sur un système réel, pas une liste de courses.
Cette grille tranche **si la chose doit exister** — avant de décider comment l'écrire.

## Où elle se place

- **ponytail** raccourcit la solution une fois qu'on a décidé de construire. Son barreau 1
  (« est-ce que ça a besoin d'exister ? ») est la bonne question mais n'a pas de mécanisme :
  cette skill est ce mécanisme. On passe ici d'abord, ponytail ensuite.
- **La règle « avant de créer un outil »** (`.claude/rules/tool-creation.md`) couvre les outils :
  script, agent, hook, package, dashboard. Celle-ci couvre tout le reste — ce qui vit à
  l'intérieur d'un projet et qu'on traînera pour toujours.
- **`code-review-and-quality`** juge du code déjà écrit. Trop tard pour cette question.

## Les trois portes

### 1. Ancrer le problème

- Tracer le parcours réel, le bug, ou le chemin de code **avant** de proposer quoi que ce soit.
- Énoncer le comportement observable indésirable, et ce qui devrait le remplacer.
- Dire qui est affecté, et quelle décision ou action change concrètement.
- Vérifier si l'existant — code, config, doc, ou simple procédure — règle déjà le problème.
- Lister les chemins adjacents et les contournements, pas seulement la surface visée. Dire
  précisément ce que chaque solution alternative rate. **Un bouton manquant ne prouve pas
  qu'il n'y a pas d'autre chemin.**
- L'absence d'un champ, d'une interface ou d'un standard est une **observation**, pas la preuve
  d'un besoin.

Sortie possible : `STOP` (rien à faire, l'existant y répond) · `PREUVE MANQUANTE` (un fait non
vérifié empêche de trancher — aller le vérifier, pas deviner).

### 2. Nommer le lecteur

Pour **chaque** champ, événement, endpoint, table, fichier, module ou écran proposé :

| Question | Réponse exigée |
|---|---|
| Qui le produit | Qu'est-ce qui le crée, le met à jour, en est propriétaire ? |
| Qui le lit **aujourd'hui** | Quel appelant, composant, script, ou personne nommée le lit ou agit dessus — maintenant, ou dans cette même livraison ? |
| Ce que ça change | Quel comportement, décision ou résultat visible change une fois lu ? |
| Le chemin réel | Par où passe-t-on, en vrai, pour arriver à cette lecture ? |
| **Test d'absence** | **Quel scénario vérifié casse si je retire ça ?** |

**Ne comptent PAS comme lecteur** — les quatre réponses molles, à refuser sans discuter :

1. « ça servira plus tard » / une roadmap / une phase future ;
2. un futur évaluateur, un futur agent, un futur écran ;
3. une API de lecture ou de debug générique, ou « c'est stocké, c'est tout » ;
4. « ça donne de la flexibilité ».

Une personne qui lit compte, à condition de nommer **l'acte** : « l'utilisateur relit le journal d'une
campagne pour décider s'il la fusionne » est un lecteur. « l'utilisateur pourra le consulter » n'en est
pas un.

Pas de lecteur nommable → **on retire, ou on reporte**. Un contrat public ou consommé par un
tiers reste une frontière de compatibilité même sans appelant visible dans le dépôt : l'absence
d'appelant trouvable est une incertitude, pas une preuve.

### 3. Prendre le plus petit changement suffisant

Dans cet ordre, s'arrêter au premier qui satisfait vraiment le résultat visé :

1. aucun changement ;
2. doc, config, ou procédure ;
3. réutiliser une capacité existante ;
4. corriger un comportement local ;
5. étendre une abstraction existante ;
6. introduire une abstraction nouvelle ;
7. introduire un sous-système ou une migration.

- Minimiser les **concepts, états, interfaces et décisions irréversibles** — pas le nombre de lignes.
- Exiger un **deuxième** lecteur réel, ou une variation démontrée, avant de généraliser.
- Préférer des tranches réversibles indépendamment à un déploiement d'architecture complet.
- Verdict légitime et fréquent : **« le problème est réel, réduis la proposition à ceci »**.
- Appliquer la grille **à sa propre recommandation**, récursivement.

## Ce qu'on rend

Un verdict explicite, jamais implicite : `STOP` · `PREUVE MANQUANTE` · `RÉDUIRE À <X>` · `GO`.
Puis, pour tout ce qui reste : le tableau de la porte 2, une ligne par ajout. Un ajout sans
ligne n'est pas dans le périmètre.

## Exemple travaillé (free-workers, 2026-08-23)

Ajout proposé : un champ `tronque` au journal, listant les textes coupés.

- Producteur : la boucle, à chaque tour.
- Lecteur aujourd'hui : **aucun code**. Le texte coupé porte déjà la mention `[…tronqué]` juste
  à côté — l'information est donc déjà lisible sans le champ.
- Ce qui a sauvé l'ajout : un acte nommable — « scanner d'un coup un journal de 200 tours pour
  repérer les sorties coupées, sans lire la prose ». Mécanique, présent, réel.
- Test d'absence : sans le champ, ce tri devient une lecture manuelle de 200 lignes.

Verdict : `GO`, mais de justesse — et la phrase justificative n'existait pas avant que la grille
l'exige. Sans elle, le champ dégageait. **C'est exactement le service rendu.**

## Quand ne PAS l'invoquer

- Fix mécanique, renommage, correction de faute.
- Bug dont la cause est déjà identifiée et le correctif nommable (fichier, ligne, valeur).
- Relecture d'un diff déjà écrit → `code-review-and-quality`.
- Question de forme ou de goût (design, copy) → l'agent spécialiste du domaine.

---

Adapté de `engineer-system-change` (`.agent/skills/`, bytedance/deer-flow, MIT) — leur version
est écrite pour leur monorepo Python et son processus de RFC. Ce qui est repris : les trois
portes, le tableau du lecteur sémantique, le test d'absence, la liste des justifications
refusées, et l'échelle du plus petit changement suffisant.
