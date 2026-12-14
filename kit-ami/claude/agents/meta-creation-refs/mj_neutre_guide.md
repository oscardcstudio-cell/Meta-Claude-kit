# Guide Midjourney Neutre — Traduction d'idée visuelle en prompt MJ

**Source de vérité** pour la traduction d'une **idée visuelle validée** en **prompt Midjourney V7 optimal**. À charger dans le system prompt de tout agent qui produit ou raffine des prompts MJ.

> **Périmètre** : ce fichier suppose qu'une idée visuelle (objet matériel + contexte + mouvement conceptuel) a déjà été validée par le protocole abductif (`meta-creation-refs/ideation_protocol.md`). Il NE génère PAS d'idée — il **traduit l'idée en prompt MJ optimal**.

---

## Pipeline (rappel)

```
Brief
  ↓ Protocole abductif (ideation_protocol.md)
Idée visuelle validée (objet + matérialité + contexte + mouvement)
  ↓ CE FICHIER
Prompt MJ prêt à coller
  ↓ Midjourney
Image générée
```

---

## Paramètres de base (preset à adapter par projet)

```
[SUJET] --v 7 --sref [SREF_DU_PROJET] --sw [SW_DU_PROJET] --stylize 30 --raw --ar [AR_DU_PROJET] --q 4 --p none
```

| Composant | Valeur | Pourquoi |
|---|---|---|
| `--v 7` | recommandé | Meilleure cohérence avec sref fixes. V8.1 privilégie la Personalization plutôt que les sref. |
| `--sref [SREF_DU_PROJET]` | code style lock du projet | Cohérence visuelle entre images. Optionnel si pas de style lock. |
| `--sw [SW_DU_PROJET]` | 100–150 recommandé | Force du style lock. Défaut MJ = 100. Monter à 150 si aplats/contours s'estompent. |
| `--stylize 30` | bas | Laisse le prompt dicter le contenu, évite les embellissements MJ. |
| `--raw` | recommandé | Désactive la couche "embellissement" MJ (painterly, dégradés atmosphériques). Sans `--raw` → MJ adoucit les aplats et casse les contours francs. |
| `--ar [AR_DU_PROJET]` | selon usage | 4:5 feed Insta, 16:9 bannière, 1:1 carré, 3:2 photo |
| `--q 4` | qualité max V7 | **Incompatible avec `--oref`** — retirer `--q 4` si `--oref` utilisé. |
| `--p none` | défaut | Désactive Personalization. Si le projet a un profil MJ entraîné : remplacer par le code profil. |

> **LoRA Flux** : si le projet utilise un trigger word LoRA (ex : `SDSTYLE`), ce trigger est **pour Flux uniquement**. **NE JAMAIS l'inclure dans un prompt MJ** — ce n'est pas interprété de la même façon et produit des résultats dégradés.

---

## Format obligatoire d'un prompt MJ

```
[SUJET central matériellement précis + position spatiale] ,
[composition + cadrage + perspective] ,
[arrière-plan structuré géométriquement] ,
[warm X foreground, cool Y background] ,
[lumière : source unique, direction] ,
[1-2 adjectifs deadpan / atmosphère] ,
subtle vignette, subtle organic grain, slight paper texture
--v 7 --sref [SREF_DU_PROJET] --sw [SW] --stylize 30 --raw --ar [AR] --q 4 --p none
--no [bloc négatif projet]
```

**Règle d'or** : MJ pondère les 10 premiers mots. Le sujet abductif d'abord — pas le décor, pas la lumière.

---

## ⚠️ Syntaxes INTERDITES en V7

### `::` et `::N` — bloqué V7+
Erreur API : **"Multiple text prompts aren't supported for --version 7"**.
**Règle absolue** : ne JAMAIS émettre `::` dans un prompt. Utiliser les techniques de pondération ci-dessous.

### `--cref` — retiré
V6 uniquement. Remplacé par `--oref` en V7.

### `--q 0.5` — retiré
V7 accepte `--q 1`, `--q 2`, `--q 4` uniquement.

### Termes BANNIS du prompt

| Terme | Pourquoi banni |
|---|---|
| `photorealistic`, `cinematic 8k`, `hyperdetailed`, `render` | Activent stock-photo bias générique IA, écrasent le style du Sref |
| `3D render`, `CGI`, `voxel art`, `digital painting`, `airbrushed` | Sortent du registre éditorial 2D |
| `pixel art`, `anime`, `cartoon`, `cartoon-like` | Forcent un style strict non-désiré |
| `funny`, `cute`, `whimsical`, `silly`, `comical`, `humorous`, `joke` | Activent un beautify-filter cartoon qui détruit la patte éditoriale |
| `beautiful`, `stunning`, `perfect`, `elegant`, `gorgeous` | Adjectifs vides → MJ produit du joli générique sans tension. Remplacer par matériel concret. |

> Ajouter au `--no` les couleurs ou styles hors-charte du projet courant.

---

## Pondération sans `::` — 9 leviers V7

Puisque `::N` est interdit, utiliser ces leviers cumulables :

### 1. Ordre des mots — levier principal
Les ~10 premiers mots dictent l'image. Élément critique en tête, modificateurs après, params à la fin.

### 2. Sujet AVANT son contenant
Si l'idée est "une corbeille ensevelie sous des boules", le sujet est la CORBEILLE :
- ❌ "crumpled paper balls overflowing from a wastebasket" → MJ rend les boules, oublie la corbeille
- ✅ "metal wastebasket half-buried under crumpled paper balls" → MJ rend la corbeille en priorité

### 3. Spécificité matérielle (E1)
"metal wire wastebasket with faint rust spots" pèse plus que "wastebasket". Plus le terme est spécifique, plus MJ alloue de pixels.

### 4. Marqueurs verbaux
"prominent", "central", "main subject", "dominant", "in the foreground", "filling the lower third" forcent l'attention.

### 5. Répétition contrôlée
Mentionner un élément 2× dans le prompt (formulations différentes) renforce sa présence. Max 1 fois par prompt sur l'élément le plus critique.

### 6. `--no` pour pondération négative
Reste le moyen officiel de réduire/exclure (équivalent fonctionnel d'un `::-N` de l'ère V5).

### 7. Décrire la STRUCTURE GÉOMÉTRIQUE des arrière-plans
MJ a des clusters appris pour les termes vagues qui produisent des dégradés / blobs abstraits :
- ❌ "city lights" → rectangle backlit gradient bleu/violet
- ❌ "starry sky" → bruit blanc générique
- ❌ "forest in distance" → masse verte floue
- ✅ "geometric grid of small lit yellow windows in distant night skyscrapers"
- ✅ "scattered constellation of bright dots forming familiar patterns"
- ✅ "rows of vertical pine tree silhouettes at horizon"
- Décris ce qu'un dessinateur dessinerait : motif, répétition, échelle, comptage approximatif (rows, grid, scattered, hundreds of).

### 8. Composition explicite quand l'idée a une organisation spatiale
Si l'idée dit "moitié gauche / droite", "au fond", "de profil", traduis en directives composition :
- ✅ "interior divided in two halves, left half is X, right half is Y" (avec virgules, JAMAIS `::`)
- ✅ "frontal camera angle, flat perspective, centered"
- ✅ "subject on the right side of the frame"
- ✅ "background visible through window in the upper third"

### 9. `--iw` (image weight) pour images de référence
Si une image-prompt est jointe : `--iw 0` à `--iw 3` pour moduler son influence.

---

## Palette de couleurs — [CHARTE_DU_PROJET]

**Remplacer cette section** par la palette du projet courant. Définir :

| Rôle | % de l'image | Couleur | Usage typique |
|---|---|---|---|
| **Dominant** | 60% | Couleur de fond (sombre ou neutre) | Fond, grandes surfaces, ombres |
| **Secondaire** | 30% | Couleur principale du projet | Sujet, éclairage dominant, mid-tones |
| **Accent** | 10% | Couleur pop du projet | Détail clé, source de lumière, élément qui accroche |

**Règles d'or :**
- Choisir **UNE couleur pop par image** (pas trois ou quatre). L'œil a besoin de hiérarchie.
- **Dans le prompt** : nommer les couleurs en termes de lumière et d'atmosphère, pas en hex.
  - "deep navy shadows, pale pink ambient glow, single electric blue accent"
  - "warm cream foreground, cool blue-grey background depth"
- **Axe chaud/froid** pour la profondeur sans complexifier la scène :
  - Avant-plan chaud + arrière-plan froid → sujet qui "avance" visuellement
  - Avant-plan froid + arrière-plan chaud → sujet qui s'enfonce, effet onirique

---

## Lumière comme vecteur d'émotion

Plutôt que remplir la scène, utiliser la lumière pour créer l'atmosphère.

| Émotion | Lumière |
|---|---|
| Solitude, mélancolie | source unique ambre, ombres longues |
| Froide modernité, aliénation | bleu LED, halo de téléphone |
| Espoir, ouverture | lumière rasante fenêtre, contre-jour |
| Tension, doute | deux sources opposées, ombre dure |
| Introspection | lumière diffuse très douce |

---

## Anti-IA — humaniser le rendu MJ

Le rendu MJ par défaut a une **signature IA** reconnaissable instantanément : symétrie excessive, surfaces lisses, "AI shine", éclairage trop balancé, hyper-detail saturant la scène. Ces règles brisent cette signature.

### Top 6 tells IA à casser

| Tell IA | Antidote prompt |
|---|---|
| **Symétrie faciale parfaite** | `subtle facial asymmetry, slightly crooked nose, one eye more open than the other` |
| **Skin / surface waxy, lisse** | `visible skin texture, open pores, matte finish, slight surface irregularity` |
| **AI shine** (cheveux/métal/peau brillants uniformément) | `matte hair, no plastic shine, dulled metallic, diffused reflections` |
| **Éclairage "trop parfait"** (fill light invisible, gradients lisses) | `harsh shadows, available light only, no fill light, single light source, shadow areas nearly black` |
| **Scène cluttered** (MJ remplit tout par défaut) | `generous negative space, minimal background, breathing room around subject, 3-5 elements maximum` |
| **Surfaces "neuves"** (jamais d'usure) | `worn edges, weathered, slight dents, patina, dust particles, visible scratches` |

### Adjectifs abstraits → matière concrète

L'IA sait que "beautiful / perfect / stunning / gorgeous / elegant" = idéalisation → applique son beautify-filter automatique. Remplacer systématiquement par du **matériel concret** :

| À bannir | À utiliser |
|---|---|
| "beautiful silk" | `lustrous silk with visible thread weave` |
| "elegant leather" | `worn leather with visible creases, scratches, patina` |
| "stunning vase" | `oxidized copper vase, matte aluminum, brushed steel` |
| "perfect skin" | `visible skin texture, open pores, slight redness, natural variations` |
| "gorgeous study" | `aged oak bookshelves, weathered stone fireplace, paper with visible fiber` |

Familles matérielles : **textiles** (linen, velvet with nap, woven fabric), **métaux** (oxidized copper, brushed steel, cast iron with rust), **papier** (kraft, watercolor, newsprint halftone), **pierre** (porous concrete, weathered limestone), **bois** (aged oak with grain, distressed wood).

### Vocabulaire photographe (casser le "AI-lit")

| Éclairage | Formulation |
|---|---|
| Available light | `lit by available light only`, `no artificial fill` |
| Window light | `soft window light from left, diffused through sheer curtain` |
| Harsh shadow | `harsh directional shadows, hard-edged, strong contrast` |
| Rim lighting | `rim lighting on edges, backlighting with silhouette` |
| Flash on-camera | `shot with on-camera flash, harsh direct flash` |
| Single source | `single light source, no fill light, only one light in scene` |

**À bannir** : "beautifully lit", "studio lighting", "professional lighting", "soft box", "key light with fill" → clichés studio = signature IA.

### Visages humains — pack anti-uncanny obligatoire

Si le visage est visible, inclure systématiquement :
```
subtle facial asymmetry, slightly crooked features, one eye more open than other,
visible skin texture, open pores, matte skin no plastic shine, individual hair strands,
candid expression not posing, gaze slightly off-camera, natural inconsistencies
```

Vêtements : `worn fabric, slightly creased, lived-in clothing`

INTERDIRE absolument : `beautiful`, `elegant`, `perfect`, `stunning`, `gorgeous`.

Sans ce pack → privilégier dos / silhouette / profil.

### Scene density — la règle des 3-5 éléments

MJ V7 par défaut **clutters** : il remplit chaque centimètre de la scène si on ne le contraint pas.

1. **Limiter** : 3-5 éléments clés maximum (`minimal elements`, `simple composition`, `focus only on main subject`)
2. **Negative space** : `generous negative space`, `empty space on left/right side`, `breathing room around subject` — viser ~50% de l'image en vide
3. **Crop intentionnel** : `tightly cropped, head partially out of frame`, `partial frame`, `bleeding edge` — l'IA voit le crop comme "photo réelle" pas "tableau IA"

---

## Bloc `--no` standard (à adapter par projet)

```
--no text, watermark, symmetry, perfect, glossy, smooth, plastic, render, CGI, 3D, polished, seamless, digital painting, airbrushed, hyper-detailed, photoshop, overprocessed
```

Ajouter les **couleurs hors-charte du projet** au `--no` si nécessaire.

⚠️ **Mode Plein** : si l'idée demande un overhead view (sol entièrement couvert d'un élément, sea of, field of), **retirer `seamless`** du `--no`.

---

## Termes humanisants (à ajouter dans le prompt)

| Catégorie | Terme | Effet |
|---|---|---|
| Texture | `film grain`, `visible grain`, `paper texture` | Brise le lisse IA |
| Matière | `worn`, `weathered`, `aged`, `distressed` | Patine, temps |
| Composition | `asymmetry`, `off-center`, `rule of thirds` | Casse symétrie défaut |
| Éclairage | `harsh shadows`, `available light`, `rim lighting`, `single source` | Photographie réelle |
| Surface | `matte finish`, `no shine` | Anti-glossy |
| Détail | `visible (strands/threads/fiber)`, `individual fingers` | Texture perceptible |
| Défaut | `imperfect`, `slightly off`, `natural inconsistencies` | Inverse le bias IA |
| Print | `halftone dots`, `limited palette`, `slight ink bleed`, `registration imperfection` | Authenticité riso/print |

---

## Grain — humaniser le rendu

Ajouter systématiquement en fin de prompt (avant les params) :
```
subtle organic grain, slight paper texture, fine analog noise
```

**Règle d'intensité :**
- Style illustration/éditorial (défaut) → `subtle organic grain, slight paper texture`
- Style sombre/dramatique → `fine 35mm grain, analog noise, slightly rough surface`
- Ne jamais mettre `heavy grain` ou `strong noise` → écrase les aplats de couleur

---

## Vignette

Toujours spécifier une légère vignette pour concentrer l'attention :
```
subtle vignette, edges slightly darker
```

---

## Paramètres MJ V7 utiles (au-delà du défaut)

### Pour humaniser un rendu trop "MJ default"

| Flag | Valeur recommandée | Effet |
|---|---|---|
| `--chaos` | `15` | Micro-asymétries naturelles, micro-imperfections. > 25 = trop expérimental. |
| `--weird` | `150` | Brise les symétries MJ defaults, effet légèrement surréaliste sans chaos total. > 300 = hors prompt. |

### Pour cohérence personnage cross-images

| Param | Valeur | Notes critiques |
|---|---|---|
| `--oref <url>` | URL d'une image | Omni Reference V7. **Coût 2× GPU.** **Incompatible avec `--q 4`, `--draft`, Fast Mode.** Si `--oref` ajouté, RETIRER `--q 4`. |
| `--ow <N>` | `25` (style shift) à `400` (adhérence stricte), défaut 100 | 25 = ne garde que la silhouette/style, 400 = adhérence forte (max recommandé) |

### À éviter

| Flag | Pourquoi éviter |
|---|---|
| `--exp` | Destructif sur la précision aux valeurs hautes (50+). Sweet spot 5-25 si esthétique pure. JAMAIS pour compositions précises. |
| `--draft` | Pas de seed stable → non reproductible. Itération uniquement, jamais livrable. |
| `--moodboard` | **Ce param N'EXISTE PAS** comme standalone. Utiliser `--p mID` ou `--profile rXXX`. |

---

## Cas calibrés par mouvement conceptuel

### 1. INCARNATION (concept rendu visible par UN objet seul)
> Cadrage : objet seul, fond minimal, lumière latérale.

```
metal wire wastebasket prominent in foreground center, half-buried under scattered crumpled white paper balls covering the floor, frontal camera angle flat perspective, geometric grid of small lit yellow windows in distant night skyscrapers visible through window in background, single warm amber desk lamp casting hard directional shadow from upper right, deadpan editorial illustration, subtle vignette, subtle organic grain --v 7 --sref [SREF_DU_PROJET] --sw [SW] --stylize 30 --raw --ar [AR] --q 4 --p none --no text, watermark, symmetry, perfect, glossy, smooth, plastic, render, CGI, 3D, polished, digital painting, airbrushed, hyper-detailed
```

### 2. TRAHISON (l'objet trahit sa fonction attendue — bisociation)
> Cadrage : plan rapproché sur l'objet en train de trahir.

```
ornate wooden chair with one leg replaced by a stack of three thick philosophy books, balanced on a polished concrete floor, 35mm focal length natural perspective, warm cream off-white background wall with subtle paper grain, single overhead spotlight casting hard shadow on left, dignified pose with undignified context, formal framing of unlikely subject, deadpan composition, slight paper texture --v 7 --sref [SREF_DU_PROJET] --sw [SW] --stylize 30 --raw --ar [AR] --q 4 --p none --no text, watermark, symmetry, perfect, glossy, smooth, plastic, render, CGI, 3D, polished, digital painting, airbrushed, hyper-detailed, funny, cute
```

### 3. JUXTAPOSITION (objet + contexte incompatible)
> Cadrage : plan large — sujet et contexte visibles ensemble.

```
single white classical marble bust prominent on a checkered linoleum supermarket floor in foreground left, rows of brightly lit fluorescent supermarket shelves stocked with cereal boxes filling background right, 24mm wide angle environmental context visible, full establishing shot, harsh directional fluorescent overhead light casting hard shadows, anachronistic juxtaposition, formal framing of unlikely subject, editorial illustration, subtle organic grain --v 7 --sref [SREF_DU_PROJET] --sw [SW] --stylize 30 --raw --ar [AR] --q 4 --p none --no text, watermark, symmetry, perfect, glossy, smooth, plastic, render, CGI, 3D, polished, digital painting, airbrushed, hyper-detailed
```

### 4. RÉSISTANCE (l'absence/manque porte le sens)
> Cadrage : présence/absence — l'élément manquant porte le sens.

```
empty wooden chair facing a wide window in foreground center, faint warm dust particles drifting in the slanted morning light beam crossing the frame diagonally, sparse minimal interior, polished wooden floor with subtle scratches, cool blue-grey morning light from window left, generous negative space, single light source, deadpan editorial illustration, subtle organic grain, slight paper texture --v 7 --sref [SREF_DU_PROJET] --sw [SW] --stylize 30 --raw --ar [AR] --q 4 --p none --no text, watermark, symmetry, perfect, glossy, smooth, plastic, render, CGI, 3D, polished, digital painting, airbrushed, hyper-detailed, figure, person, character
```

---

## Checklist d'auto-vérification (OBLIGATOIRE avant output)

- [ ] **Zéro `::`** dans le prompt
- [ ] **Sujet grammatical en premier** (pas un modificateur, pas le décor)
- [ ] **Spécificité matérielle (E1)** sur le sujet (pas "wastebasket" → "metal wire wastebasket with rust spots")
- [ ] **Arrière-plan structuré géométriquement** (pas "city lights", "starry sky" — décrire le motif/la grille)
- [ ] **`--v 7`** présent
- [ ] **`--ar` présent** (format projet)
- [ ] **`[SREF_DU_PROJET]` adapté** (ou retiré si pas de style lock)
- [ ] **Bloc `--no` projet** présent
- [ ] **Aucun terme banni** (`photorealistic`, `cinematic 8k`, `cute`, `beautiful`, etc.)
- [ ] **Grain + vignette** spécifiés (`subtle organic grain, slight paper texture, subtle vignette`)
- [ ] **60-30-10 couleur** projet explicite (dominant + 1 pop + 1 accent)
- [ ] **Lumière** = source unique avec direction, vocabulaire photographe
- [ ] **Si figure visible** : pack anti-uncanny inclus
- [ ] **Si overhead/mode plein** : `seamless` retiré du `--no`
- [ ] **Moins de 12 commas dans le bloc texte** (au-delà = surcharge → MJ choisit pour toi)
- [ ] **Lisible en 1 seconde à 80px** (contraste fort sujet/fond)

Si une seule case est non → corriger avant de soumettre.

---

## Anti-patterns à éviter absolument

**Style :**
- **Rendu trop digital** → ajouter "bold graphic illustration, ink outlines, subtle grain"
- **"cinematic", "photorealistic", "8k", "hyperdetailed"** → écrase le style du Sref
- **Oublier le grain** → rendu trop propre, signature IA visible

**Figures :**
- **Vêtements formels/chics** → "plain coat", "simple t-shirt", "everyday clothes" — jamais "suit", "blazer", "elegant"
- **Émotions sur les visages** → MJ déforme systématiquement
- **Groupes de personnes aux relations floues** → MJ invente des interactions non voulues

**Composition :**
- **Idée séquentielle** → choisir l'instant le plus chargé (renvoyer à l'agent idéation)
- **Scènes de rue avec plusieurs plans** → trop de variables incontrôlables
- **Ciels détaillés + bâtiments + personnages** → rendu IA très visible
- **Trois couleurs pop en même temps** → perd la hiérarchie 60-30-10, rendu bruyant
- **Gris sur gris** → aucun contraste, illisible en miniature feed

**Humour visuel :**
- **Cringe** : plus d'un seul élément décalé. Le buste + écouteurs marche. Le buste + écouteurs + casquette + lunettes ne marche plus.
- **Termes cartoon dans le prompt** : `funny`, `comical`, `humorous`, `joke`, `cartoon-like`, `silly`, `whimsical` activent un beautify-filter cartoon. Utiliser `deadpan`, `formal framing of absurd subject`, `single incongruous detail` à la place.

---

## Voir aussi

- **`meta-creation-refs/ideation_protocol.md`** — étape précédente : génération de l'idée visuelle (protocole abductif)
- **`~/.claude/skills/midjourney/SKILL.md`** — skill global Claude (V7+V8.1, plus large que ce guide). À utiliser quand le modèle dit "génère un prompt MJ" en conv directe.
