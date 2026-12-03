# Auto-revue du modèle vierge : constats résiduels et limites

J'ai passé le modèle livré au crible de la grille du Mode B (4 axes).

## Tests effectués

**Modèle vierge, recalculé sous LibreOffice :**
- 0 cellule en erreur ;
- contrôle maître à 0 ;
- 0 alerte.

**Jeu de données fictif, injecté dans une copie hors livrable :**
- Contenu : 2 activités, 5 composants d'investissement, 2 tranches de dette, location-acquisition, subvention d'investissement, balance d'ouverture de 16 comptes.
- Résultat : contrôle maître à 0 et aucune erreur, dans les 3 scénarios.
- Mécanismes vérifiés à la main :
  - déficits reportés puis imputés ;
  - impôt minimum (IMF) ;
  - réserve légale ;
  - dividendes plafonnés par la trésorerie ;
  - reprise de subvention (compte 799) ;
  - remboursement de la location-acquisition ;
  - dette nette d'ouverture.

**Erreurs provoquées volontairement :** chacune est signalée par le contrôle maître.

| Erreur provoquée | Contrôle qui la signale |
|---|---|
| Balance déséquilibrée | Équilibre du bilan et balance d'ouverture |
| Poste inconnu | Codes inconnus, bilan |
| Compte sans poste | Contrôle de mapping |
| Ligne du CR écrasée | Contrôles XI, CAFG et Mapping |

## Constats résiduels

| N° | Axe | Sévérité | Constat | Traitement |
|---|---|---|---|---|
| RS-01 | Cohérence | Mineur | Les dotations commencent l'année d'entrée de l'actif, même pendant la construction (année pleine, sans prorata). | Limite L4. Décaler les investissements à la mise en service si nécessaire. |
| RS-02 | Mécanique | Mineur | MINIFS exige Excel 2019 ou 365. | Exception E5 dans Journal. |
| RS-03 | SYSCOHADA | Mineur | Les stocks, créances et dettes fournisseurs d'ouverture sont tous rattachés à l'activité 1. | À répartir si plusieurs activités existent à l'ouverture. |
| RS-04 | SYSCOHADA | Mineur | L'impôt minimum est appliqué à chaque exercice d'exploitation, sans exonération ni plafond propre au pays. | À adapter selon le CGI (point ouvert). |
| RS-05 | Mécanique | Observation | Les intérêts des dettes sont calculés sur l'encours moyen (le « /2 » est la seule constante dans une formule) ; ceux de trésorerie sur le solde d'ouverture. | Choix délibéré pour éviter toute circularité (limite L6). |
| RS-06 | Mécanique | Observation | Les dettes fiscales et sociales d'ouverture (DK) sont remplacées dès le premier exercice par les dettes calculées. L'écart passe dans la variation du BFR. | Accepté. À détailler si la dette fiscale d'ouverture est significative. |
| RS-07 | Cohérence | Observation | La valeur terminale est calculée sur le FTDE du dernier exercice, qui peut contenir un renouvellement d'investissement ponctuel. Dans le jeu test, elle pèse 94 % de la valeur d'entreprise. | Lisser le dernier exercice ou ajouter un FTDE normatif. |
| RS-08 | Cohérence | Observation | Le DSCR est défini comme (ZB + intérêts) / service de la dette, investissements exclus. | À aligner sur la documentation de crédit (limite L10). |
| RS-09 | Structure | Observation | Les états lisent directement les onglets de calcul par SOMME.SI, sans onglet d'import. | Exceptions E6 et E7, inhérentes à l'architecture de mapping. |
| RS-10 | Structure | Observation | Les contrôles d'ouverture des corkscrews sont vrais par construction. Ils ne détectent qu'une formule écrasée. | Conservés comme garde-fou. |

Aucun constat critique ni majeur.

## Limites du modèle

Elles sont reprises dans l'onglet Journal, section 3.

| N° | Limite |
|---|---|
| L1 | Périodicité annuelle sur 10 exercices. |
| L2 | Postes non modélisés : cessions (TN, RO, FI, FJ), production stockée et immobilisée (TE, TF), transferts de charges (TI, TM), provisions et dépréciations (TL, RN, DC, DN, CM). Leurs postes de bilan restent constants. |
| L3 | Autres éléments non modélisés : démantèlement, coûts d'emprunt incorporables, contrats à l'avancement, écarts de conversion, TVA. |
| L4 | Amortissement linéaire par millésime, en année pleine. |
| L5 | Location-acquisition : principal remboursé de façon linéaire, intérêts sur l'encours moyen. |
| L6 | Aucune circularité : intérêts sur l'encours moyen ou sur le solde d'ouverture. |
| L7 | Déficits d'ouverture réputés nés à l'ouverture. |
| L8 | Dividendes versés l'exercice suivant, plafonnés par la trésorerie. |
| L9 | BQ, BR et DQ d'ouverture reclassés en BS et DR. |
| L10 | Le DSCR suit une définition standard. |
| L11 | Prix exprimés en conditions de l'année de base et indexés ; investissements en montants courants. |
| L12 | Les sensibilités passent par les scénarios ; pas de tables de données. |
