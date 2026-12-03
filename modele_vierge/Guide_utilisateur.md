# Guide d'utilisation : modèle vierge SYSCOHADA × FAST

**Fichier :** `Modele_vierge_SYSCOHADA_FAST.xlsx`, version 0.1 vierge.
**Paramètres :** unité M FCFA, Système normal, 10 exercices annuels.
**Logiciel :** Excel 2019 ou 365, à cause de MINIFS dans le tableau de bord. Le calcul se fait à l'ouverture et ne demande pas de calcul itératif.

## 1. Lire le classeur

| Couleur | Signification |
|---|---|
| Fond jaune pâle | Input : seule zone à saisir |
| Police bleue | Import : lien vers un autre onglet, ne pas modifier |
| Police rouge | Export : ligne lue par un autre onglet ou un état |
| Fond gris | Solde d'ouverture (OUV) |

Toutes les feuilles ont les mêmes colonnes :

| Colonne(s) | Contenu |
|---|---|
| D | Libellé |
| E | Constante |
| F | Unité |
| G | Total |
| H | Poste SYSCOHADA |
| I | Commentaire et source |
| J | Ouverture, c'est-à-dire le dernier bilan réel |
| K à T | Les 10 exercices |

La cellule **E3 de chaque feuille** affiche le contrôle maître : 0 signifie que tout est en ordre.

## 2. Ordre de saisie

1. **Inp_Général**
   - Identification du projet.
   - **Fiscalité du pays** : IS, impôt minimum, report des déficits, participation, IRVM, délai de paiement de l'impôt. Ces champs sont vides par défaut. Sourcez chaque taux en colonne I (CGI, loi de finances).
   - Trésorerie et CMPC.
2. **Temps** : premier exercice prévisionnel, horizon, année de mise en service, inflation, indexation des salaires.
3. **Inp_Historique**
   - Saisissez la balance au 31/12 du dernier exercice clos (classes 1 à 5, résultat en 13) : compte en E, libellé en D, poste en H (liste déroulante), solde en J (débit +, crédit −).
   - Utilisez la table indicative compte → poste en bas de la feuille.
   - Saisissez ensuite les durées résiduelles d'amortissement et les déficits reportables.
   - Contrôles attendus à 0 : « Lignes sans poste », « Poste inconnu », « Balance équilibrée ».
4. **Inp_Secteur**
   - Activités 1 à 3 : interrupteur, poste de produit TA, TB, TC ou TD, poste d'achat RA, RC ou RE (autres achats : combustibles, fournitures consommables), prix et coût unitaires en FCFA de l'année de base, délais en jours, volumes.
   - Charges de structure RE à RJ (fixe et variable), effectif et coût par personne, éléments HAO.
   - Investissements par composant : poste, durée, montants.
5. **Inp_Financement** : apports en capital, trois tranches de dette (la tranche 1 reprend l'encours DA d'ouverture), location-acquisition, subventions d'investissement, taux de distribution, covenant DSCR.
6. **Scénarios** : ajustements en colonnes K (base), L (bas) et M (haut). Le scénario actif se choisit dans **Tableau_de_bord**, cellule E5.

## 3. Lire les sorties

- **CR_SYSCOHADA** (TA à XI), **Bilan_SYSCOHADA** (AD à DZ, ouverture et clôtures) et **TFT_SYSCOHADA** (ZA à ZH).
  - Les lignes de détail s'alimentent par SOMME.SI sur la colonne H des onglets Cal_.
  - Une ligne de calcul n'arrive dans un état que si elle porte un code de poste.
- **Ratios** et **Valorisation** : DCF par facteurs d'actualisation, TRI projet et TRI actionnaire.
- **Tableau_de_bord** : indicateurs clés et graphiques.

## 4. Contrôles

**Checks** regroupe les contrôles bloquants :
- équilibre du bilan ;
- trésorerie ZH = BT − DT ;
- résultat XI = CJ ;
- CAFG ;
- bilan d'ouverture = balance ;
- mapping et codes inconnus ;
- dettes ;
- corkscrews.

Il comprend aussi des alertes non bloquantes :
- découvert ;
- DSCR inférieur au covenant ;
- capitaux propres inférieurs à la moitié du capital ;
- impôt minimum appliqué ;
- dette restant due en fin d'horizon ;
- CMPC inférieur ou égal à g.

**Ne jamais livrer avec un contrôle maître différent de 0.**

## 5. Adapter sans casser

- **Nouvelle ligne de calcul :** copiez une ligne existante sur toute la largeur (K à T), puis mettez son poste en colonne H. L'onglet Mapping vérifie qu'elle est reprise par l'état.
- **Module sectoriel spécifique :** remplacez les inducteurs de Cal_Activité, mais gardez les lignes exportées (CA par poste, achats consommés).
- **À ne pas faire :**
  - écrire une valeur dans une cellule de formule ;
  - fusionner des cellules ;
  - ajouter une ligne d'équilibrage du bilan.
- **Si un écart apparaît :** cherchez-en la cause dans Checks, puis dans Mapping.
- **Toute exception aux règles FAST** se documente dans **Journal**.
- **Régénérer le classeur :** `python outils/generer_modele.py sortie.xlsx carte.json` (openpyxl requis).
