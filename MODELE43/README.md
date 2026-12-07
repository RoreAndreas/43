# modele43 · Modélisation et revue financière (SYSCOHADA révisé × FAST 02d)

Plateforme web interactive, dans le style de wacc43, en une seule page statique : `site/index.html`.
Tout se calcule et se lit dans le navigateur : aucune donnée n'est envoyée à un serveur.

## Les deux outils

**01 · Construire un modèle (Mode A du prompt maître)**

- Cinq étapes, puis les résultats : Projet, Activité, Investissements, Financement, Ouverture, Résultats.
  Les options rarement utiles sont repliées ; activités, composants et emprunts s'ajoutent à la demande.
- **Modèles sectoriels** (Générique, Distribution, Énergie, Industrie). Un modèle fixe la structure et jamais les montants :
  - libellés et postes SYSCOHADA des activités, dont « Autres achats » (RE) pour les combustibles ;
  - composants d'investissement ;
  - indicateurs du panneau de droite (marge commerciale, DSCR, valeur ajoutée…) ;
  - aide au calcul des volumes : puissance × facteur de charge pour l'énergie, capacité × taux d'utilisation pour l'industrie.
- Ouverture : projet nouveau (bilan vide) ou entreprise existante (balance d'ouverture collée depuis Excel).
- Le moteur JavaScript (`presentation/js/moteur.js`) reproduit ligne à ligne le gabarit Excel :
  compte de résultat (TA à XI), bilan (AD à DZ), TFT (ZA à ZH), ratios, valorisation (FTDE, TRI).
  Les calculs se mettent à jour à chaque saisie.
- Le panneau de droite affiche le contrôle maître, le sélecteur de scénario (base, bas, haut),
  les indicateurs clés et les alertes.
- **Exporter le modèle Excel** remplit les cellules d'input du gabarit FAST embarqué. Les formules restent
  celles du modèle : Excel les recalcule à l'ouverture (24 onglets, 90 contrôles).
- Les hypothèses sont conservées dans le stockage local du navigateur, et s'exportent ou se rechargent en `.json`.
- Le cadrage (usage, secteur, puis les questions facultatives du prompt maître) est écrit dans l'onglet Journal (section 6) de l'Excel exporté ; il n'entre pas dans le calcul.
- Le jeu de démonstration est **fictif** et signalé comme tel. Aucun taux fiscal n'est proposé par défaut.

**02 · Revoir un modèle (Mode B)**

- Déposer un `.xlsx` ou `.xlsm`. Le fichier est lu localement et n'est jamais modifié.
- Le moteur de revue (`presentation/js/revue.js`) détecte des signaux sur quatre axes :
  structure, intégrité mécanique, conformité SYSCOHADA, cohérence économique.
  Exemples : formules incohérentes sur une ligne, valeurs écrasées, constantes dans les formules,
  fonctions à risque, erreurs, liens externes, identités BZ = DZ, XI = CJ et ZH = BT − DT, marqueurs IFRS.
- **Audit sectoriel** (`presentation/js/audit.js`). Un référentiel décrit, pour un secteur :
  - les blocs du business model ;
  - les indicateurs à lire dans le classeur (libellés recherchés, unités, seuils) ;
  - les indicateurs calculés et les règles d'alerte ;
  - la matrice des risques, les tests de sensibilité attendus et la checklist.

  Référentiels intégrés : Générique, Distribution, Industrie, et Énergie — centrale solaire PV.
  Les seuils intégrés sont des repères indicatifs. L'utilisateur télécharge la trame (.xlsx),
  y met ses propres seuils et sources, puis l'importe (.xlsx ou .json). Le référentiel reste dans le navigateur.
- La revue se lit en huit onglets :
  1. Dépôt ;
  2. Synthèse, avec deux verdicts distincts : la mécanique du modèle (axes 1 à 3) et le projet (axe 4) ;
  3. Business model, le chemin de la valeur bloc par bloc ;
  4. Indicateurs, chaque valeur avec sa cellule source, corrigeable et validable par l'analyste ;
  5. Risques, avec mitigants attendus et évaluation ;
  6. Sensibilités ;
  7. Checklist ;
  8. Intégrité, le registre technique.
- Pour un modèle de financement de projet (profil « projet »), l'absence d'états SYSCOHADA est un constat mineur.
  Seule la zone chronologique est testée pour la cohérence des formules le long d'une ligne.
- Le registre est filtrable. Pour chaque constat, l'analyste peut :
  - ajouter une note ;
  - requalifier la sévérité ;
  - l'écarter comme faux positif.

  Il peut aussi ajouter un constat manuel.
- Une carte de chaleur, dans l'onglet Intégrité, croise les feuilles et les axes.
- Les exports sont le registre `.xlsx` (Synthèse, Registre, Carte_chaleur) et la synthèse `.md`.
- Une finalité externe (banque, investisseur, évaluation) fait passer les constats SYSCOHADA majeurs en critiques.

## Arborescence

```
MODELE43/
├── presentation/
│   ├── modele43.html      gabarit de page (CSS, structure, aide), avec marqueurs d'insertion
│   └── js/
│       ├── zip.js         lecture et écriture xlsx sans bibliothèque (CompressionStream, CRC32)
│       ├── moteur.js      moteur de calcul du modèle
│       ├── gabarit.js     remplissage du gabarit Excel
│       ├── revue.js       moteur de revue (intégrité, SYSCOHADA)
│       ├── audit.js       audit sectoriel et référentiels
│       └── app.js         interface
├── moteur/build_static.py construit site/index.html
├── tests/                 tests de non-régression (Node, LibreOffice)
├── site/index.html        page publiée (générée : ne pas éditer à la main)
└── requirements.txt
```

Le gabarit Excel vient de `modele_vierge/outils/generer_modele.py`, qui reste la source unique du modèle.

## Construire la page

```bash
pip install -r MODELE43/requirements.txt
```

```bash
python3 MODELE43/moteur/build_static.py
```

Le workflow `.github/workflows/build_modele43.yml` reconstruit la page sur `main` dès qu'un fichier source
change, puis committe `site/index.html`.

## Tests

| Test | Commande | Vérifie |
|---|---|---|
| Moteur JS contre Excel | `python3 MODELE43/tests/test_moteur.py gabarit.xlsx carte.json dossier` | Remplit le gabarit pour les 3 scénarios et une variante en autres achats (RE), recalcule avec LibreOffice et compare toutes les valeurs (0 écart sur 5 944 valeurs). |
| Remplissage | `node MODELE43/tests/remplir_demo.cjs gabarit.xlsx carte.json dossier` | Produit les classeurs de démonstration. |
| Revue | `node MODELE43/tests/test_revue.cjs fichier.xlsx` | Affiche le registre (`EXPORT=1` écrit aussi le .xlsx et le .md). |
| Audit sectoriel | `node MODELE43/tests/test_audit.cjs [fichier.xlsx [energie]]` | Teste les expressions, l'aller-retour du référentiel en .xlsx et .json, la lecture des indicateurs et les règles ; audite un classeur s'il est fourni. |

Pour obtenir `gabarit.xlsx` et `carte.json` :

```bash
python3 modele_vierge/outils/generer_modele.py gabarit.xlsx carte.json
```

## Déploiement (Cloudflare Pages)

Même principe que wacc43 : Cloudflare ne construit rien, il publie le fichier tel qu'il est dans le dépôt.

1. Cloudflare → Workers & Pages → Create → Pages → Connect to Git, puis choisir ce dépôt.
2. Production branch : `main`. Build command : vide. Build output directory : `MODELE43/site`.
3. Chaque push sur `main` qui modifie `MODELE43/site/index.html` redéploie la page.

## Limites

- Navigateurs récents seulement : la lecture et l'écriture xlsx utilisent `DecompressionStream` (Chrome 80+, Firefox 113+, Safari 16.4+).
- La revue est une détection automatique de signaux. Chaque constat est à confirmer par l'analyste,
  et l'axe 4 (cohérence économique) reste surtout humain.
- Les fichiers `.xls` (ancien format binaire) ne sont pas lus : les convertir d'abord en `.xlsx`.
- Le gabarit exporté suit le Système normal. Il prévoit 3 activités, 6 composants, 3 tranches de dette,
  80 lignes de balance et 10 exercices.
