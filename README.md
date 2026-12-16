# Signe — avatar 3D traducteur en langue des signes (prototype)

Un avatar 3D écoute la parole (ou lit un texte) et la traduit en signes.

## Langue cible : Burkina Faso

- L'école des sourds au Burkina Faso s'appuie sur l'**ASL** (introduite par Andrew Foster) et le français écrit.
  La variante parlée en Afrique de l'Ouest francophone est appelée **LSAF** (Langue des Signes d'Afrique Francophone).
- Il existe aussi une **langue des signes burkinabè** (ou « langue des signes mossi ») propre à la communauté
  sourde de Ouagadougou.
- L'alphabet manuel du prototype est de type ASL, ce qui correspond à l'usage de la LSAF.
- Le vocabulaire est encore approximatif. Il faut le **valider avec des signeurs sourds burkinabè**
  (associations de sourds, écoles, CEFISE…).

## Lancer le prototype

Dans ce dossier :

```powershell
python tools/serve.py
```

Puis ouvrir **http://localhost:8765** dans **Chrome** ou **Edge** (nécessaires pour la reconnaissance vocale).
Autoriser le micro quand le navigateur le demande. Une connexion internet est nécessaire (Three.js et MediaPipe
sont chargés depuis un CDN).

- **Traduire** (`index.html`) : parole ou texte → l'avatar signe.
- **Enregistrer des signes** (`record.html`) : un signeur fait un signe devant la webcam (ou dans une vidéo),
  l'avatar l'imite, et le signe est ajouté au dictionnaire.

## Enregistrer de vrais signes

1. Ouvrir **Enregistrer des signes**, cliquer **Démarrer la caméra** (ou **Importer une vidéo** filmée au téléphone).
2. Le signeur se place face à la caméra, buste et mains visibles. L'avatar l'imite en direct (mode « Miroir »).
3. **● Enregistrer** → compte à rebours 3-2-1 → faire le signe → baisser les mains → **■ Arrêter**.
   Les moments où les mains sont baissées, au début et à la fin, sont coupés automatiquement.
4. L'avatar rejoue le signe. Donner un **nom** (glose), les **mots français** correspondants, l'**expression du visage**,
   puis **Ajouter au dictionnaire**.
5. Le signe est immédiatement utilisable dans la page **Traduire** (pastille ● dans « Signes disponibles »).
6. Pour garder les signes dans le projet ou les partager : **Exporter (JSON)**, puis enregistrer le fichier
   sous `data/signes.json`. Ce fichier est chargé au démarrage par la page Traduire.

Un signe enregistré remplace un signe intégré du même nom (par ex. enregistrer `MERCI` remplace le `MERCI` approximatif).

## Comment ça marche

```
voix ──► texte ──► suite de signes (glose) ──► animation de l'avatar 3D
       speech.js     translator.js              animator.js + avatar.js
```

| Fichier | Rôle |
|---|---|
| `js/speech.js` | Reconnaissance vocale (API Web Speech du navigateur) |
| `js/translator.js` | Texte français → signes (mots connus, expressions, sinon épellation) |
| `js/signs.js` | **Dictionnaire de signes** : positions et mouvements des mains |
| `js/handshapes.js` | Configurations de la main (alphabet manuel, chiffres, formes) |
| `js/animator.js` | Enchaîne et interpole les étapes de chaque signe |
| `js/avatar.js` | Avatar 3D (Three.js) : bras en cinématique inverse, doigts articulés, visage |
| `tools/make_avatar.py` | Script Blender + MakeHuman qui fabrique `models/avatar.glb` |
| `js/glbAvatar.js` | Avatar réaliste : charge un personnage `.glb` (squelette Mixamo) et lui applique les signes |
| `js/boxaLook.js` | Look de Box'A : lunettes, casque-micro et style mascotte en option |
| `tools/boxa_textures.py` | Recolore la tenue et les cheveux MakeHuman aux couleurs de Box'A (`tools/boxa/`) |
| `tools/build_site.py` | Prépare le dossier `site/` à mettre en ligne |
| `tools/publish_site.py` | Envoie `site/` sur GitHub Pages (branche `gh-pages`) |
| `js/stage.js` | Scène 3D partagée (caméra, lumières, avatar) |
| `record.html`, `js/recorder.js` | Page d'enregistrement (webcam / vidéo, MediaPipe) |
| `js/capture.js` | Conversion des points détectés (corps + mains) en poses de l'avatar, découpage et lissage |
| `js/storage.js` | Signes enregistrés : navigateur (localStorage) et `data/signes.json` |
| `js/debug.js` | Outil de mise au point (ouvrir `?debug`, puis `sheet([['merci', 1]])` dans la console, ou `hands(['O', 'S'], { yaw: -60 })` pour un gros plan des formes de main) |

## L'avatar 3D : Box'A, la mascotte

L'avatar est **Box'A**, la mascotte de Signe : une jeune femme africaine à lunettes rondes, aux cheveux
afro, avec une veste bleu marine, une chemise blanche et une cravate rouge. Le rendu est réaliste.
- Le corps est créé avec **MakeHuman** (extension MPFB de Blender), dont les modèles sont sous licence libre CC0 :
  peau « young african female », cheveux `afro01`, costume `male_elegantsuit01` recoloré et resserré sur le corps.
- Squelette de type **Mixamo** avec les doigts.
- 52 expressions du visage **ARKit** (sourcils, clignements, sourire…), que suivent aussi les sourcils et les cils.
- `js/boxaLook.js` ajoute les lunettes dans le navigateur (et le casque-micro en option).
- L'icône de la mascotte est `img/boxa.svg` : carte « Box'A · en ligne » et icône d'onglet.
  L'état affiché change en direct : « en ligne », « j'écoute… », « je signe… ».

Variantes, dans l'adresse :
- `?avatar=models/boxa_long.glb` : la même Box'A avec les cheveux longs bordeaux ;
- `?avatar=models/awa.glb` : l'ancienne Awa (cheveux afro, t-shirt) ;
- `?casque=1` : avec le casque-micro ;
- `?style=mascotte` : tête et rendu de dessin animé.

Box'A se fabrique en deux temps : d'abord les couleurs, puis le personnage. La variable `HAIR` choisit la coiffure
(`afro01`, `long01`, `braid01`, `bob01`, `ponytail01`…).

```powershell
$b = "C:\Users\HP\Tools\blender-4.5.17-windows-x64"
python tools/boxa_textures.py "$b\portable\extensions\.user\user_default\mpfb\data"
$env:HAIR = "afro01"
& "$b\blender.exe" -b --python tools/make_avatar.py -- models/avatar.glb
```

Ce Blender est une version portable : l'extension MPFB et les paquets MakeHuman `makehuman_system_assets` et `faceunits01` sont installés dans son dossier `portable`.

### Utiliser un autre personnage

Remplacez `models/avatar.glb` par un autre fichier `.glb`.
Il doit avoir :
- un squelette humanoïde de type **Mixamo**, avec les doigts (`LeftArm`, `LeftForeArm`, `LeftHand`, `LeftHandIndex1`…) ;
- si possible les **blendshapes ARKit** (`eyeBlinkLeft`, `browInnerUp`, `mouthSmileLeft`…), pour que le visage bouge.

Avaturn (avatar réaliste à partir d'une photo) ou Character Creator produisent ce format.
Si le visage d'une vraie personne sert de modèle, demandez son accord écrit.

Dans l'adresse :
- `?avatar=simple` affiche l'avatar en formes simples ;
- `?avatar=URL` charge un autre fichier `.glb`.

Sans `models/avatar.glb`, l'appli prend un personnage de démonstration de Three.js.

## Mettre en ligne

Le site est hébergé par GitHub Pages, à partir de la branche `gh-pages` : https://billyhamid.github.io/verse/

```powershell
python tools/publish_site.py
```

Cette commande prépare le dossier `site/` avec `tools/build_site.py` (seulement les fichiers utiles à l'appli, et
un avatar allégé d'environ 3 Mo au lieu de 10), puis l'envoie sur `gh-pages`. Le projet complet reste sur `main`.

Le dossier `site/` convient aussi à n'importe quel autre hébergeur de sites statiques. Le site doit être en
**https**, sinon le navigateur bloque le micro et la webcam.

## Ajouter un signe

Dans `js/signs.js`, ajouter une entrée :

```js
MON_SIGNE: {
  words: ['mot1', 'mot2'],          // mots français qui déclenchent ce signe
  face: 'smile',                    // expression : smile, q, wh, yes, neg
  frames: [                         // étapes successives
    { d: 0.35, R: { at: [0.15, 1.3, 0.3], f: [0, 1, 0], p: [0, 0, 1], s: 'B' } },
    { d: 0.3, h: 0.1, R: { at: [0.15, 1.4, 0.3] } },
  ],
},
```

- `at` : position du centre de la paume (u = vers le côté de la main, y = hauteur, z = vers l'avant)
- `f` : direction des doigts, `p` : direction de la paume, `s` : configuration (voir `handshapes.js`)
- `R` = main droite, `L` = main gauche (en miroir), `d` = durée, `h` = temps de tenue

## Limites connues

- **Les signes sont approximatifs** (inspirés de l'ASL et de gestes courants). Il faut les faire valider,
  et les corriger, par des personnes sourdes qui pratiquent la langue des signes visée.
- La traduction est mot à mot : elle ne suit pas la grammaire de la langue des signes.
- La reconnaissance vocale de Chrome et Edge envoie l'audio aux serveurs de Google ou Microsoft.
- La détection des mains (MediaPipe) tourne dans le navigateur : l'image de la caméra n'est envoyée nulle part.
- La capture ne prend pas encore le visage (l'expression est choisie à la main) et la profondeur
  (avant / arrière) estimée par la caméra est approximative.

## Pistes pour la suite

1. Choisir la langue des signes cible et constituer le dictionnaire avec des signeurs sourds.
2. Enregistrer le vocabulaire de base avec des signeurs sourds grâce à la page « Enregistrer des signes ».
3. Utiliser un modèle de langue pour passer du français à une glose qui respecte la grammaire de la langue des signes.
4. Remplacer l'avatar par un personnage riggé (format glTF ou VRM) plus réaliste.
