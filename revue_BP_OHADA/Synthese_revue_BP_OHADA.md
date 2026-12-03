# Synthèse de revue : « BP OHADA.xlsx »

**Mode B (revue), livrable complet.** Classeur revu : `BP OHADA.xlsx` (commit 9653e86). Le fichier n'a pas été modifié. Unité : millions de LC (monnaie locale).

## Verdict

**Utilisable sous réserve des corrections listées**, et seulement pour le pont IFRS → OHADA du compte de résultat.

En l'état, le classeur n'est pas fiable comme business plan SYSCOHADA : il n'a ni bilan, ni tableau des flux de trésorerie, ni contrôles.

**Finalité supposée (à confirmer) :** présentation interne du BP en base OHADA. Si le classeur va à un prêteur, R-06 et R-07 deviennent critiques.

## Ce qu'est le classeur

C'est un pont IFRS → OHADA du compte de résultat d'un opérateur télécom. Il couvre les colonnes Act'24, Act'25, Bud'26, FC 2026, Bud'27 et Bud'28.

Les retraitements sont :
- IFRS 16 (loyers, amortissements, intérêts) ;
- IFRS 15 ;
- IFRS 9 ;
- remises ;
- change ;
- impôt différé.

Il compte 6 onglets, dont un masqué (Conso). Il n'a ni nom défini, ni lien externe, ni macro, ni calcul itératif.

**Ce qui fonctionne :**
- Pour 2024 et 2025, le pont retombe sur le résultat net OHADA publié : 13 842 et 22 713 M LC.
- Il retombe aussi sur l'EBE et le résultat d'exploitation publiés.
- Les principes de retraitement sont conformes au SYSCOHADA révisé :
  - les loyers IFRS 16 passent en charges (location simple) ;
  - l'impôt différé est supprimé (comptes personnels) ;
  - les remises sont déduites du CA (7019).

## Notes par axe

| Axe | Note /5 | Constats | En bref |
|---|---|---|---|
| 1. Structure et lisibilité | 2 | 6 | Inputs, calculs et sortie sur une même feuille ; onglet masqué ; ni unités, ni sources, ni sommaire |
| 2. Intégrité mécanique | 2 | 11 | Ratios OHADA faux ; RAI 2025 en écart de 1 000 M LC ; nombreuses constantes en dur |
| 3. Conformité SYSCOHADA | 2 | 4 | Format non SYSCOHADA (pas de XA à XI ni de HAO) ; sens de l'IFRS 15 douteux ; ni bilan ni TFT |
| 4. Cohérence économique | 2 | 2 | Retraitements figés au niveau 2025 sur un plan de 263 Md LC de capex |

**Constats par sévérité : 1 critique, 6 majeurs, 13 mineurs, 3 observations (23 au total).**

## Trois corrections prioritaires

1. **R-01 / R-03 : recalculer tous les ratios par formule.** Le bloc « OHADA » recopie les ratios IFRS. Par exemple, la marge d'EBE OHADA affichée est de 38,3 % au lieu de 29,9 % (Act'24), et de 47,0 % au lieu de 41,6 % (Bud'28). Les ratios IFRS saisis en dur sont eux aussi périmés : 41,6 % au lieu de 40,9 % en Act'25.
2. **R-02 : rétablir la répartition charges financières / impôt sur les comptes publiés.**
   - En 2025, les charges financières IFRS sont surévaluées de 1 000 M LC et l'impôt sous-évalué du même montant.
   - Conséquence : le RAI OHADA calculé est de 30 899 M LC au lieu de 31 899 publié, et le taux effectif de 26,5 % au lieu de 28,8 %.
   - Correction : ajouter un contrôle qui compare le RAI et le RN modélisés aux comptes publiés.
3. **R-04 / R-05 / R-08 : remplacer les retraitements figés par des blocs pilotés.**
   - Loyers IFRS 16 : chaque +1 % de loyers retire 259 M LC d'EBE OHADA par an.
   - Impôt différé : le lier au BP IFRS au lieu des −1 000 M LC saisis.
   - IFRS 15 : confirmer le sens du retraitement. S'il est inversé, l'EBE OHADA 2025 est surévalué de 4 246 M LC.

## Carte de chaleur (nombre de constats)

| Onglet | Axe 1 | Axe 2 | Axe 3 | Axe 4 | Total | dont critiques et majeurs |
|---|---|---|---|---|---|---|
| Stand-Ohada | 2 | 7 | 1 | 1 | 11 | 4 |
| Adjustments | 0 | 3 | 2 | 1 | 6 | 2 |
| Classeur (transverse) | 2 | 0 | 1 | 0 | 3 | 1 |
| 2024 | 0 | 1 | 0 | 0 | 1 | 0 |
| 2023 à 2025 | 1 | 0 | 0 | 0 | 1 | 0 |
| Conso (masqué) | 1 | 0 | 0 | 0 | 1 | 0 |

Le risque se concentre sur **Stand-Ohada**, la feuille de sortie.

## Périmètre et limites

- **Revu :** les 6 onglets, cellule par cellule, par code (openpyxl). Le classeur a été recalculé sous LibreOffice : 1 008 cellules comparées, 0 écart. EBE, résultat d'exploitation, RAI et RN ont été recalculés indépendamment.
- **Non revu :** le BP IFRS lui-même. Ses montants sont saisis en dur et le modèle source n'est pas fourni.
- **Contrôles impossibles sans bilan ni TFT :** l'équilibre du bilan, la trésorerie (ZH = BT − DT) et la dette.
- **Taux fiscaux :** non vérifiés. Ils sont à confirmer avec le Code général des impôts et la loi de finances en vigueur.

## Livrables

Ils se trouvent dans `Registre_constats_BP_OHADA.xlsx` :

| Onglet | Contenu |
|---|---|
| Synthèse | Verdict, notes et compteurs calculés |
| Registre | 23 constats localisés, référencés et chiffrés |
| Carte_chaleur | Formules NB.SI.ENS, avec contrôle de cohérence avec le registre |
| Formules_corrigées | Formule actuelle et formule proposée, côte à côte |
| Recalculs | Recalculs indépendants |
| Points_à_confirmer | 13 points |
| Méthode_limites | Méthode et limites de la revue |
