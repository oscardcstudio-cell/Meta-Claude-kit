---
name: research
description: "Recherche web à 3 niveaux de profondeur. light = WebSearch + 2-3 sources ciblées (< 1 min, vérification rapide, fait ou chiffre isolé). medium = multi-sources + WebFetch, validation croisée (5-15 min, comparaison d'outils, best practices, choix techno). deep = workflow multi-agents adversarial exhaustif via deep-research (> 30 min, décision structurante, rapport cité, marché/archi/recherche sérieuse). Invoquer avec niveau explicite : 'light: ...', 'medium: ...', 'deep: ...' — ou laisser inférer. Auto-trigger : /research, recherche web, vérifie ce point, sources sur, creuse ce sujet, est-ce vrai que, what's the current state of."
---

# Research — routeur 3 niveaux

## Règle d'inférence du niveau (si non spécifié)

| Signal dans la demande | Niveau |
|---|---|
| Vérifier un fait, un chiffre, une date, une syntaxe | **light** |
| Comparer des outils / best practices / choix techno | **medium** |
| Décision structurante, marché, rapport, archi critique | **deep** |
| "vite", "rapidement", "juste vérifier" | **light** |
| "creuse", "analyse", "compare", "synthèse" | **medium** |
| "exhaustif", "complet", "rapport", "structurant" | **deep** |

En cas de doute entre deux niveaux → choisir le plus bas qui peut répondre. Signaler le niveau choisi en une ligne avant de commencer.

---

## LIGHT — WebSearch ciblé (< 1 min)

**Quand** : vérification rapide, fait isolé, syntaxe, chiffre, date, "est-ce que X existe".

**Exécution** :
1. 1-3 requêtes WebSearch ciblées
2. Lire les snippets (pas de WebFetch sauf si le snippet est insuffisant)
3. Réponse directe + source URL en une ligne

**Format de sortie** :
> **[light]** [réponse directe]
> Source : [URL] — [titre de la page] (date si disponible)

---

## MEDIUM — Multi-sources + WebFetch (5-15 min)

**Quand** : comparaison, choix technique, best practice à valider, contexte d'une décision.

**Exécution** :
1. 3-6 requêtes WebSearch depuis angles différents
2. WebFetch sur 2-4 sources prioritaires (officielle > secondaire > communauté)
3. Validation croisée : les faits clés doivent apparaître dans ≥2 sources
4. Signaler les contradictions ou incertitudes explicitement

**Format de sortie** :
> **[medium]** [synthèse en 3-8 bullet points]
> Sources : [URL1] · [URL2] · [URL3]
> Incertitudes : [ce qui n'est pas tranché]

---

## DEEP — Multi-agents adversarial (> 30 min)

**Quand** : décision structurante, rapport de marché, audit d'architecture, recherche sérieuse avec citations formelles.

**Exécution** : invoquer la skill `deep-research` (daymade-charts) — pipeline complet P0→P7 avec subagents, citation registry, counter-review.

Avant de lancer : si la question est ambiguë, reformuler et choisir le format par défaut (rapport markdown) en le disant en une ligne. Prévenir du coût et du temps avant de lancer (un deep coûte de l'argent en quota : c'est la seule chose à annoncer).

---

## Comportement par défaut

- Si la demande est ambiguë → inférer le niveau, le dire, exécuter. Ne pas demander confirmation sauf pour deep (coût élevé).
- Si la réponse light révèle que le sujet est plus complexe → upgrader à medium et le signaler.
- Ne jamais lancer un deep sans prévenir.
