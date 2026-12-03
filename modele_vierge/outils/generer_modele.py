# -*- coding: utf-8 -*-
"""Générateur du modèle vierge SYSCOHADA x FAST.
Usage : python generer_modele.py sortie.xlsx carte_inputs.json
"""
import re, sys, json
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.formatting.rule import CellIsRule
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.chart import BarChart, LineChart, Reference

N = 10
TCOLS = [chr(ord('K') + i) for i in range(N)]          # K..T
FIRST, LAST = TCOLS[0], TCOLS[-1]
SMU = "M FCFA"

FMT = {'num': '#,##0.0;[Red]-#,##0.0;"–"', 'pct': '0.0%;[Red]-0.0%;"–"', 'int': '0', 'flag': '0',
       'date': 'dd/mm/yyyy', 'text': '@', 'x': '0.00"x";[Red]-0.00"x";"–"', 'fcfa': '#,##0;[Red]-#,##0;"–"',
       'year': '0', 'days': '#,##0;[Red]-#,##0;"–"', 'raw': 'General'}
F_IN = PatternFill('solid', fgColor='FFF2CC')       # inputs : jaune pâle
F_CF = PatternFill('solid', fgColor='D9D9D9')       # contre-flux (soldes OUV) : gris
F_HD = PatternFill('solid', fgColor='1F3864')
F_SEC = PatternFill('solid', fgColor='D9E1F2')
FONT_IMP = Font(color='0070C0')                     # imports : bleu
FONT_EXP = Font(color='C00000')                     # exports : rouge
FONT_B = Font(bold=True)
FONT_H = Font(bold=True, color='FFFFFF')
WR = Alignment(wrap_text=True, vertical='top')

TOK = re.compile(r'\[([^\]]+)\]')


def q(name):
    return "'%s'" % name


class Line:
    def __init__(self, **kw):
        self.__dict__.update(kw)


class Sheet:
    def __init__(self, model, name, family, title, timed=True):
        self.m, self.name, self.family, self.title, self.timed = model, name, family, title, timed
        self.rows, self.lines, self.texts = {}, [], []
        self.r = 9 if timed else 4
        self.extra = []          # (cell, value, style) écritures libres
        model.sheets[name] = self
        model.order.append(name)

    # ---- structure
    def sec(self, title):
        self.r += 1
        self.texts.append((self.r, 'A', title, 'sec'))
        self.r += 1

    def sub(self, title):
        self.texts.append((self.r, 'B', title, 'sub'))
        self.r += 1

    def note(self, text):
        self.texts.append((self.r, 'D', text, 'note'))
        self.r += 1

    def gap(self):
        self.r += 1

    def line(self, key, label, unit='', code=None, codes=None, const=None, series=None, opening=None,
             total=False, comment='', inp=None, fmt='num', cf=False, valid=None, style=None, default=None):
        assert key not in self.rows, (self.name, key)
        ln = Line(key=key, label=label, unit=unit, code=code, codes=set(codes or ([code] if code and not str(code).startswith('=') else [])),
                  const=const, series=series, opening=opening, total=total, comment=comment, inp=inp,
                  fmt=fmt, cf=cf, valid=valid, style=style, default=default, row=self.r)
        self.rows[key] = self.r
        self.lines.append(ln)
        self.r += 1
        return ln

    def imp(self, key, src, skey, mode='series', label=None, unit=None, fmt=None):
        s = self.m.sheets[src]
        sl = s.get(skey)
        lab = label or sl.label
        u = unit if unit is not None else sl.unit
        f = fmt or sl.fmt
        if mode == 'series':
            return self.line(key, lab, u, series='=[%s!%s]' % (src, skey), fmt=f, style='imp',
                             opening=None)
        if mode == 'series+J':
            return self.line(key, lab, u, series='=[%s!%s]' % (src, skey), opening='=[%s!%s|J]' % (src, skey),
                             fmt=f, style='imp')
        if mode == 'const':
            return self.line(key, lab, u, const='=[%s!%s|E]' % (src, skey), fmt=f, style='imp')
        if mode == 'J':
            return self.line(key, lab, u, opening='=[%s!%s|J]' % (src, skey), fmt=f, style='imp')
        raise ValueError(mode)

    def get(self, key):
        for ln in self.lines:
            if ln.key == key:
                return ln
        raise KeyError((self.name, key))

    def corkscrew(self, base, label, unit, flows, code=None, codes=None, opening=None, comment='', closing_key=None):
        """flows : liste de (signe, token) ; crée OUV puis solde."""
        ck = closing_key or base
        ouv = self.line(base + '_ouv', label + ' — solde OUV', unit, series='=[%s|p]' % ck, cf=True)
        expr = '=[%s]' % (base + '_ouv') + ''.join(('+' if s > 0 else '-') + '[%s]' % t for s, t in flows)
        cl = self.line(ck, label + ' — solde', unit, series=expr, opening=opening, code=code, codes=codes, comment=comment)
        self.m.corks.append((self.name, base + '_ouv', ck, label))
        return cl


class Model:
    def __init__(self):
        self.sheets, self.order, self.corks = {}, [], []
        self.exported = set()     # (sheet,row) référencés ailleurs

    # ---- résolution des jetons
    def ref(self, cur_sheet, tok, col):
        m = re.match(r'^(?:([^!]+)!)?([^|]+)(?:\|(\w+))?$', tok)
        sh, key, mod = m.group(1), m.group(2), m.group(3) or ''
        sname = sh or cur_sheet
        s = self.sheets[sname]
        if key not in s.rows:
            raise KeyError('jeton inconnu %s dans %s' % (tok, cur_sheet))
        r = s.rows[key]
        cross = sname != cur_sheet
        if cross:
            self.exported.add((sname, r))
        pre = q(sname) + '!' if cross else ''
        if mod == 'E':
            return '%s$E$%d' % (pre, r)
        if mod == 'J':
            return '%s$J$%d' % (pre, r)
        if mod == 'H':
            return '%s$H$%d' % (pre, r)
        if mod == 'G':
            return '%s$G$%d' % (pre, r)
        if mod == 'R':
            return '%s$J$%d:$T$%d' % (pre, r, r)
        if mod == 'RK':
            return '%s$K$%d:$T$%d' % (pre, r, r)
        if mod == 'p':
            pc = chr(ord(col) - 1)
            return '%s%s%s%d' % (pre, pc, '$' if cross else '', r)
        if mod == '':
            return '%s%s%s%d' % (pre, col, '$' if cross else '', r)
        raise ValueError(mod)

    def resolve(self, cur, tmpl, col):
        if tmpl is None or not isinstance(tmpl, str):
            return tmpl
        return TOK.sub(lambda mm: self.ref(cur, mm.group(1), col), tmpl)


M = Model()

# =====================================================================================
# 1-3 Contrôle / Présentation en tête (contenu écrit plus loin)
# =====================================================================================
COUV = Sheet(M, 'Couverture', 'Contrôle', 'Couverture du modèle', timed=False)
SOMM = Sheet(M, 'Sommaire', 'Contrôle', 'Sommaire, flux du modèle et légende', timed=False)
TDB = Sheet(M, 'Tableau_de_bord', 'Présentation', 'Tableau de bord', timed=False)
TDB.r = 5
TDB.line('sel', 'Scénario actif (1 = base, 2 = bas, 3 = haut)', 'n°', const=1, inp='const', fmt='int',
         valid='"1,2,3"', comment='Sélecteur de scénario. Lu par l\'onglet Scénarios.')

# =====================================================================================
# 4 Temps (Fondation)
# =====================================================================================
T = Sheet(M, 'Temps', 'Fondation', 'Temps : dates, drapeaux, compteurs, facteurs d\'indexation')
T.sec('1. Paramètres de temps')
T.line('year0', 'Premier exercice prévisionnel', 'année', const=2027, inp='const', fmt='year',
       comment='Valeur par défaut — à remplacer. L\'ouverture (colonne J) est le bilan au 31/12 de l\'année précédente.')
T.line('horizon', 'Nombre d\'exercices prévisionnels actifs (10 au plus)', 'années', const=10, inp='const', fmt='int')
T.line('cod', 'Premier exercice d\'exploitation (mise en service)', 'année', const=2027, inp='const', fmt='year',
       comment='Égal au premier exercice prévisionnel si l\'entité est déjà en exploitation.')
T.line('days', 'Nombre de jours par exercice', 'jours', const=365, inp='const', fmt='int')
T.line('infl', 'Inflation générale', '%', series=None, inp='series', fmt='pct',
       comment='Hypothèse macro-économique, par exercice. Vide = 0 %.')
T.line('infls', 'Indexation des salaires', '%', series=None, inp='series', fmt='pct')
T.sec('2. Compteurs et dates')
T.line('counter', 'Compteur de périodes', 'n°', series='=[counter|p]+1', opening=0, fmt='int')
T.line('year', 'Exercice', 'année', series='=[year0|E]+[counter]-1', opening='=[year0|E]-1', fmt='year')
T.line('start', 'Date de début de période', 'date', series='=DATE([year],1,1)', fmt='date')
T.line('end', 'Date de fin de période', 'date', series='=DATE([year],12,31)', opening='=DATE([year|J],12,31)', fmt='date')
T.sec('3. Drapeaux')
T.line('f_fc', 'Drapeau : exercice prévisionnel actif', 'drapeau', series='=([counter]<=[horizon|E])*1', fmt='flag', total=True)
T.line('f_con', 'Drapeau : construction', 'drapeau', series='=([year]<[cod|E])*[f_fc]', fmt='flag', total=True)
T.line('f_op', 'Drapeau : exploitation', 'drapeau', series='=([year]>=[cod|E])*[f_fc]', fmt='flag', total=True)
T.line('f_op1', 'Drapeau : premier exercice d\'exploitation', 'drapeau', series='=([year]=[cod|E])*[f_fc]', fmt='flag', total=True)
T.line('f_last', 'Drapeau : dernier exercice actif', 'drapeau', series='=([counter]=[horizon|E])*1', fmt='flag', total=True)
T.sec('4. Facteurs d\'indexation')
T.line('idx', 'Facteur d\'indexation générale (base 1 à l\'ouverture)', 'facteur', series='=[idx|p]*(1+[infl])', opening=1, fmt='x')
T.line('idxs', 'Facteur d\'indexation des salaires (base 1 à l\'ouverture)', 'facteur', series='=[idxs|p]*(1+[infls])', opening=1, fmt='x')

# =====================================================================================
# 5 Inp_Général
# =====================================================================================
G = Sheet(M, 'Inp_Général', 'Fondation', 'Inputs généraux : identification, fiscalité par pays, conventions')
G.sec('1. Identification')
G.line('name', 'Nom du projet ou de l\'entité', 'texte', const=None, inp='const', fmt='text')
G.line('country', 'Pays', 'texte', const=None, inp='const', fmt='text')
G.line('cur', 'Devise', 'texte', const='FCFA', inp='const', fmt='text')
G.line('unit', 'Unité monétaire standard du modèle', 'texte', const=SMU, inp='const', fmt='text',
       comment='Rappelée en tête des feuilles. Changer aussi les libellés d\'unité si l\'unité change.')
G.line('factor', 'Unités monétaires par unité de compte du modèle', 'FCFA / M FCFA', const=1000000, inp='const', fmt='fcfa',
       comment='Convertit les prix unitaires (FCFA) en millions.')
G.line('system', 'Système comptable', 'texte', const='Système normal', inp='const', fmt='text',
       comment='Système normal par défaut. SMT seulement sous les seuils de l\'AUDCIF, art. 13.')
G.sec('2. Fiscalité (inputs pays — à confirmer avec le Code général des impôts et la loi de finances en vigueur)')
G.line('is', 'Taux de l\'impôt sur les sociétés', '%', inp='const', fmt='pct', comment='À renseigner et sourcer (CGI du pays).')
G.line('imf_rate', 'Impôt minimum : taux sur le chiffre d\'affaires', '%', inp='const', fmt='pct', comment='0 si le pays ne prévoit pas d\'impôt minimum.')
G.line('imf_min', 'Impôt minimum : montant plancher', SMU, inp='const', fmt='num')
G.line('loss_years', 'Durée de report des déficits (0 = illimitée)', 'années', inp='const', fmt='int')
G.line('part', 'Participation des travailleurs : taux sur le résultat avant impôt', '%', inp='const', fmt='pct',
       comment='0 si non applicable.')
G.line('irvm', 'Retenue à la source sur dividendes (IRVM)', '%', inp='const', fmt='pct')
G.line('taxpay', 'Part de l\'impôt sur le résultat payée l\'exercice suivant', '%', inp='const', fmt='pct')
G.line('reint', 'Réintégrations (+) ou déductions (−) fiscales nettes', SMU, inp='series', fmt='num')
G.sec('3. Droit des sociétés (AUSCGIE)')
G.line('rl_rate', 'Dotation à la réserve légale', '% du bénéfice', const=0.10, inp='const', fmt='pct',
       comment='AUSCGIE : 10 % du bénéfice diminué des pertes antérieures — à confirmer selon la forme sociale.')
G.line('rl_cap', 'Plafond de la réserve légale', '% du capital', const=0.20, inp='const', fmt='pct',
       comment='AUSCGIE : la dotation cesse lorsque la réserve atteint 20 % du capital.')
G.line('cp_alert', 'Seuil d\'alerte : capitaux propres / capital social', '%', const=0.50, inp='const', fmt='pct',
       comment='AUSCGIE : capitaux propres inférieurs à la moitié du capital social.')
G.sec('4. Trésorerie')
G.line('cash_rate', 'Taux de rémunération de la trésorerie-actif', '%', inp='const', fmt='pct')
G.line('od_rate', 'Taux du découvert (trésorerie-passif)', '%', inp='const', fmt='pct')
G.line('min_cash', 'Trésorerie minimale conservée avant dividendes', SMU, inp='const', fmt='num')
G.sec('5. Valorisation')
G.line('wacc', 'Taux d\'actualisation (CMPC, nominal, en FCFA)', '%', inp='const', fmt='pct')
G.line('g', 'Taux de croissance à l\'infini', '%', inp='const', fmt='pct')

POSTES = [
 # code, libellé, état, code TFT associé (actifs immobilisés)
 ('TA', 'Ventes de marchandises', 'CR', ''), ('RA', 'Achats de marchandises', 'CR', ''),
 ('RB', 'Variation de stocks de marchandises', 'CR', ''), ('TB', 'Ventes de produits fabriqués', 'CR', ''),
 ('TC', 'Travaux, services vendus', 'CR', ''), ('TD', 'Produits accessoires', 'CR', ''),
 ('TE', 'Production stockée (ou déstockage)', 'CR', ''), ('TF', 'Production immobilisée', 'CR', ''),
 ('TG', 'Subventions d\'exploitation', 'CR', ''), ('TH', 'Autres produits', 'CR', ''),
 ('TI', 'Transferts de charges d\'exploitation', 'CR', ''),
 ('RC', 'Achats de matières premières et fournitures liées', 'CR', ''),
 ('RD', 'Variation de stocks de matières premières et fournitures liées', 'CR', ''),
 ('RE', 'Autres achats', 'CR', ''), ('RF', 'Variation de stocks d\'autres approvisionnements', 'CR', ''),
 ('RG', 'Transports', 'CR', ''), ('RH', 'Services extérieurs', 'CR', ''), ('RI', 'Impôts et taxes', 'CR', ''),
 ('RJ', 'Autres charges', 'CR', ''), ('RK', 'Charges de personnel', 'CR', ''),
 ('TJ', 'Reprises d\'amortissements, provisions et dépréciations', 'CR', ''),
 ('RL', 'Dotations aux amortissements, aux provisions et dépréciations', 'CR', ''),
 ('TK', 'Revenus financiers et assimilés', 'CR', ''), ('TL', 'Reprises de provisions et dépréciations financières', 'CR', ''),
 ('TM', 'Transferts de charges financières', 'CR', ''), ('RM', 'Frais financiers et charges assimilées', 'CR', ''),
 ('RN', 'Dotations aux provisions et aux dépréciations financières', 'CR', ''),
 ('TN', 'Produits des cessions d\'immobilisations', 'CR', ''), ('TO', 'Autres produits HAO', 'CR', ''),
 ('RO', 'Valeurs comptables des cessions d\'immobilisations', 'CR', ''), ('RP', 'Autres charges HAO', 'CR', ''),
 ('RQ', 'Participation des travailleurs', 'CR', ''), ('RS', 'Impôts sur le résultat', 'CR', ''),
 ('AE', 'Frais de développement et de prospection', 'Bilan', 'FF'), ('AF', 'Brevets, licences, logiciels et droits similaires', 'Bilan', 'FF'),
 ('AG', 'Fonds commercial et droit au bail', 'Bilan', 'FF'), ('AH', 'Autres immobilisations incorporelles', 'Bilan', 'FF'),
 ('AJ', 'Terrains', 'Bilan', 'FG'), ('AK', 'Bâtiments', 'Bilan', 'FG'), ('AL', 'Aménagements, agencements et installations', 'Bilan', 'FG'),
 ('AM', 'Matériel, mobilier et actifs biologiques', 'Bilan', 'FG'), ('AN', 'Matériel de transport', 'Bilan', 'FG'),
 ('AP', 'Avances et acomptes versés sur immobilisations', 'Bilan', 'FG'), ('AR', 'Titres de participation', 'Bilan', 'FH'),
 ('AS', 'Autres immobilisations financières', 'Bilan', 'FH'), ('BA', 'Actif circulant HAO', 'Bilan', ''),
 ('BB', 'Stocks et encours', 'Bilan', ''), ('BH', 'Fournisseurs avances versées', 'Bilan', ''), ('BI', 'Clients', 'Bilan', ''),
 ('BJ', 'Autres créances', 'Bilan', ''), ('BQ', 'Titres de placement', 'Bilan', ''), ('BR', 'Valeurs à encaisser', 'Bilan', ''),
 ('BS', 'Banques, chèques postaux, caisse et assimilés', 'Bilan', ''), ('BU', 'Écart de conversion-Actif', 'Bilan', ''),
 ('CA', 'Capital', 'Bilan', ''), ('CB', 'Apporteurs capital non appelé (−)', 'Bilan', ''), ('CD', 'Primes liées au capital social', 'Bilan', ''),
 ('CE', 'Écarts de réévaluation', 'Bilan', ''), ('CF', 'Réserves indisponibles', 'Bilan', ''), ('CG', 'Réserves libres', 'Bilan', ''),
 ('CH', 'Report à nouveau (+ ou −)', 'Bilan', ''), ('CJ', 'Résultat net de l\'exercice (bénéfice + ou perte −)', 'Bilan', ''),
 ('CL', 'Subventions d\'investissement', 'Bilan', ''), ('CM', 'Provisions réglementées', 'Bilan', ''),
 ('DA', 'Emprunts et dettes financières diverses', 'Bilan', ''), ('DB', 'Dettes de location-acquisition', 'Bilan', ''),
 ('DC', 'Provisions pour risques et charges', 'Bilan', ''), ('DH', 'Dettes circulantes HAO', 'Bilan', ''),
 ('DI', 'Clients, avances reçues', 'Bilan', ''), ('DJ', 'Fournisseurs d\'exploitation', 'Bilan', ''),
 ('DK', 'Dettes fiscales et sociales', 'Bilan', ''), ('DM', 'Autres dettes', 'Bilan', ''),
 ('DN', 'Provisions pour risques à court terme', 'Bilan', ''), ('DQ', 'Banques, crédits d\'escompte', 'Bilan', ''),
 ('DR', 'Banques, établissements financiers et crédits de trésorerie', 'Bilan', ''), ('DV', 'Écart de conversion-Passif', 'Bilan', ''),
 ('FF', 'Décaissements liés aux acquisitions d\'immobilisations incorporelles', 'TFT', ''),
 ('FG', 'Décaissements liés aux acquisitions d\'immobilisations corporelles', 'TFT', ''),
 ('FH', 'Décaissements liés aux acquisitions d\'immobilisations financières', 'TFT', ''),
 ('FI', 'Encaissements liés aux cessions d\'immobilisations incorporelles et corporelles', 'TFT', ''),
 ('FJ', 'Encaissements liés aux cessions d\'immobilisations financières', 'TFT', ''),
 ('FK', 'Augmentations de capital par apports nouveaux', 'TFT', ''), ('FL', 'Subventions d\'investissement reçues', 'TFT', ''),
 ('FM', 'Prélèvements sur le capital', 'TFT', ''), ('FN', 'Dividendes versés', 'TFT', ''), ('FO', 'Emprunts', 'TFT', ''),
 ('FP', 'Autres dettes financières', 'TFT', ''), ('FQ', 'Remboursements des emprunts et autres dettes financières', 'TFT', ''),
]
PL = {c: l for c, l, e, t in POSTES}
G.sec('6. Table des postes SYSCOHADA révisé (référentiel du mapping — ne pas modifier)')
G.note('Colonne H : référence du poste. Colonne E : code TFT associé aux postes d\'immobilisations. Colonne I : état.')
code_first = G.r
for c, l, e, t in POSTES:
    G.line('code_' + c, l, 'code', const=t or None, code=c, comment=e, fmt='text')
code_last = G.r - 1
CODE_RANGE = "%s!$H$%d:$H$%d" % (q('Inp_Général'), code_first, code_last)
TFT_RANGE = "%s!$E$%d:$E$%d" % (q('Inp_Général'), code_first, code_last)

# =====================================================================================
# 6 Inp_Secteur
# =====================================================================================
S = Sheet(M, 'Inp_Secteur', 'Fondation', 'Inputs du module sectoriel : activités, charges, investissements par composant')
S.note('Module générique « volume × prix ». Chaque activité a son interrupteur. Pour un secteur précis, adapter les inducteurs en gardant l\'interface de sortie (CA par poste TA à TD, consommations RA/RC, jours de BFR, investissements par composant).')
NA = 3
for a in range(1, NA + 1):
    S.sec('1.%d Activité %d' % (a, a))
    S.line('a%d_on' % a, 'Activité %d : interrupteur (1 = active, 0 = inactive)' % a, '1/0', const=1 if a == 1 else 0, inp='const', fmt='int', valid='"0,1"')
    S.line('a%d_name' % a, 'Activité %d : libellé' % a, 'texte', inp='const', fmt='text')
    S.line('a%d_rev' % a, 'Activité %d : poste de produit (TA, TB, TC ou TD)' % a, 'code', const='TC', inp='const', fmt='text', valid='"TA,TB,TC,TD"',
           comment='Valeur par défaut TC (services) — à adapter.')
    S.line('a%d_buy' % a, 'Activité %d : poste d\'achat consommé (RA, RC ou RE)' % a, 'code', const='RC', inp='const', fmt='text', valid='"RA,RC,RE"',
           comment='RA = marchandises (négoce), RC = matières premières et fournitures liées, RE = autres achats (combustibles, fournitures consommables).')
    S.line('a%d_vunit' % a, 'Activité %d : unité de volume' % a, 'texte', inp='const', fmt='text')
    S.line('a%d_price' % a, 'Activité %d : prix de vente unitaire HT, conditions de l\'année de base' % a, 'FCFA / unité', inp='const', fmt='fcfa')
    S.line('a%d_pidx' % a, 'Activité %d : prix indexé sur l\'inflation (1 = oui, 0 = non)' % a, '1/0', const=1, inp='const', fmt='int', valid='"0,1"')
    S.line('a%d_cost' % a, 'Activité %d : coût d\'achat consommé unitaire HT, conditions de l\'année de base' % a, 'FCFA / unité', inp='const', fmt='fcfa')
    S.line('a%d_cidx' % a, 'Activité %d : coût indexé sur l\'inflation (1 = oui, 0 = non)' % a, '1/0', const=1, inp='const', fmt='int', valid='"0,1"')
    S.line('a%d_dso' % a, 'Activité %d : délai de paiement des clients' % a, 'jours de CA', inp='const', fmt='int')
    S.line('a%d_dio' % a, 'Activité %d : stock' % a, 'jours de consommation', inp='const', fmt='int')
    S.line('a%d_dpo' % a, 'Activité %d : délai de paiement des fournisseurs' % a, 'jours d\'achats', inp='const', fmt='int')
    S.line('a%d_vol' % a, 'Activité %d : volume vendu' % a, 'unités', inp='series', fmt='fcfa')
CH = [('RE', 'Autres achats'), ('RG', 'Transports'), ('RH', 'Services extérieurs'), ('RI', 'Impôts et taxes'), ('RJ', 'Autres charges')]
S.sec('2. Charges de structure')
for c, l in CH:
    S.line('c_%s_fix' % c, '%s : montant fixe annuel, conditions de l\'année de base' % l, SMU, inp='const', fmt='num')
    S.line('c_%s_var' % c, '%s : part variable' % l, '% du CA', inp='const', fmt='pct')
S.line('c_hc', 'Effectif moyen', 'personnes', inp='series', fmt='fcfa')
S.line('c_wage', 'Coût annuel moyen chargé par personne, conditions de l\'année de base', SMU + ' / personne', inp='const', fmt='num')
S.sec('3. Autres produits et éléments HAO')
S.line('c_tg', 'Subventions d\'exploitation', SMU, inp='series')
S.line('c_th', 'Autres produits', SMU, inp='series')
S.line('c_to', 'Autres produits HAO encaissables', SMU, inp='series', comment='Hors cessions d\'immobilisations (non modélisées).')
S.line('c_rp', 'Autres charges HAO décaissables', SMU, inp='series')
S.sec('4. BFR hors activités')
S.line('c_dpo_ext', 'Délai de paiement des fournisseurs sur charges externes (RE à RJ)', 'jours', inp='const', fmt='int')
S.line('c_dso_soc', 'Délai de paiement des charges de personnel', 'jours', inp='const', fmt='int')
NK = 6
DEFPOST = ['AF', 'AJ', 'AK', 'AL', 'AM', 'AN']
S.sec('5. Programme d\'investissement par composant (approche par composants)')
for k in range(1, NK + 1):
    S.sub('Composant %d' % k)
    S.line('k%d_name' % k, 'Composant %d : libellé' % k, 'texte', inp='const', fmt='text')
    S.line('k%d_post' % k, 'Composant %d : poste du bilan (AE à AS)' % k, 'code', const=DEFPOST[k - 1], inp='const', fmt='text',
           valid='"AE,AF,AG,AH,AJ,AK,AL,AM,AN,AP,AR,AS"')
    S.line('k%d_life' % k, 'Composant %d : durée d\'amortissement (0 = non amortissable)' % k, 'années', inp='const', fmt='int')
    S.line('k%d_capex' % k, 'Composant %d : investissements HT, montants courants' % k, SMU, inp='series')

# =====================================================================================
# 7 Inp_Financement
# =====================================================================================
FI = Sheet(M, 'Inp_Financement', 'Fondation', 'Inputs de financement : capital, dettes, location-acquisition, subventions, dividendes')
FI.sec('1. Capital')
FI.line('eq', 'Apports en capital en numéraire', SMU, inp='series')
ND = 3
FI.sec('2. Dettes financières (tranches)')
for i in range(1, ND + 1):
    FI.sub('Tranche %d' % i)
    FI.line('d%d_name' % i, 'Tranche %d : libellé' % i, 'texte', const='Dette existante (ouverture)' if i == 1 else None, inp='const', fmt='text',
            comment='La tranche 1 reprend l\'encours DA du bilan d\'ouverture.' if i == 1 else '')
    FI.line('d%d_draw' % i, 'Tranche %d : tirages' % i, SMU, inp='series')
    FI.line('d%d_rate' % i, 'Tranche %d : taux d\'intérêt' % i, '%', inp='const', fmt='pct')
    FI.line('d%d_start' % i, 'Tranche %d : premier exercice de remboursement' % i, 'année', inp='const', fmt='year')
    FI.line('d%d_n' % i, 'Tranche %d : nombre d\'échéances annuelles (amortissement constant)' % i, 'n°', inp='const', fmt='int')
FI.sec('3. Location-acquisition (preneur — inscrite à l\'actif et en dettes DB)')
FI.line('l_new', 'Nouveaux contrats de location-acquisition : valeur d\'entrée', SMU, inp='series',
        comment='Crédit-bail, location-vente, option d\'achat raisonnablement certaine (SYSCOHADA révisé, contrats de location).')
FI.line('l_post', 'Poste du bilan des biens pris en location-acquisition', 'code', const='AM', inp='const', fmt='text',
        valid='"AJ,AK,AL,AM,AN"')
FI.line('l_life', 'Durée des contrats (amortissement et remboursement)', 'années', inp='const', fmt='int')
FI.line('l_rate', 'Taux d\'intérêt implicite des contrats', '%', inp='const', fmt='pct')
FI.line('l_res', 'Durée résiduelle de la dette DB d\'ouverture', 'années', inp='const', fmt='int')
FI.sec('4. Subventions d\'investissement')
FI.line('sub_in', 'Subventions d\'investissement reçues', SMU, inp='series')
FI.line('sub_k', 'Composant financé par la subvention (n° 1 à 6)', 'n°', const=1, inp='const', fmt='int', valid='"1,2,3,4,5,6"',
        comment='Reprise au rythme des amortissements du composant (compte 799).')
FI.line('sub_res', 'Durée résiduelle de reprise de la subvention d\'ouverture (CL)', 'années', inp='const', fmt='int')
FI.sec('5. Politique de dividendes et covenants')
FI.line('div', 'Taux de distribution du bénéfice distribuable', '%', inp='const', fmt='pct')
FI.line('cov_dscr', 'Covenant : DSCR minimum', 'x', inp='const', fmt='x')

# =====================================================================================
# 8 Inp_Historique
# =====================================================================================
H = Sheet(M, 'Inp_Historique', 'Fondation', 'Historique : balance du dernier exercice clos et bilan d\'ouverture')
H.sec('1. Balance au 31/12 du dernier exercice clos (comptes de bilan, classes 1 à 5, résultat en compte 13)')
H.note('Colonne E : numéro de compte. Colonne J : solde (débiteur +, créditeur −). Colonne H : poste SYSCOHADA (voir la table indicative en section 4). Amortissements (28) et dépréciations (29, 39, 49, 59) : même poste que l\'actif concerné.')
NB = 80
for b in range(1, NB + 1):
    H.line('b%d' % b, 'Ligne de balance %d' % b, SMU, const=None, inp='bal', fmt='num')
bal_first, bal_last = H.rows['b1'], H.rows['b%d' % NB]
H.sec('2. Bilan d\'ouverture par poste (calculé depuis la balance)')
ACTIF = ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS', 'BA', 'BB', 'BH', 'BI', 'BJ', 'BQ', 'BR', 'BS', 'BU']
PASSIF = ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM', 'DA', 'DB', 'DC', 'DH', 'DI', 'DJ', 'DK', 'DM', 'DN', 'DQ', 'DR', 'DV']
for c in ACTIF:
    H.line('h_' + c, PL[c], SMU, opening='=SUMIF($H$%d:$H$%d,"%s",$J$%d:$J$%d)' % (bal_first, bal_last, c, bal_first, bal_last), fmt='num')
for c in PASSIF:
    H.line('h_' + c, PL[c], SMU, opening='=-1*SUMIF($H$%d:$H$%d,"%s",$J$%d:$J$%d)' % (bal_first, bal_last, c, bal_first, bal_last), fmt='num')
GROUPS = {
    'AZ': ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS'], 'BA': ['BA'], 'BB': ['BB'], 'BG': ['BH', 'BI', 'BJ'],
    'BT': ['BQ', 'BR', 'BS'], 'BU': ['BU'], 'CP': ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM'], 'DD': ['DA', 'DB', 'DC'],
    'DP': ['DH', 'DI', 'DJ', 'DK', 'DM', 'DN'], 'DT': ['DQ', 'DR'], 'DV': ['DV']}
GLAB = {'AZ': 'Total actif immobilisé', 'BA': 'Actif circulant HAO', 'BB': 'Stocks et encours', 'BG': 'Créances et emplois assimilés',
        'BT': 'Total trésorerie-actif', 'BU': 'Écart de conversion-Actif', 'CP': 'Total capitaux propres et ressources assimilées',
        'DD': 'Total dettes financières et ressources assimilées', 'DP': 'Total passif circulant', 'DT': 'Total trésorerie-passif',
        'DV': 'Écart de conversion-Passif'}
for gk, lst in GROUPS.items():
    H.line('hg_' + gk, GLAB[gk] + ' (ouverture)', SMU, opening='=' + '+'.join('[h_%s|J]' % c for c in lst), fmt='num')
H.line('h_BZ', 'Total général actif (ouverture)', SMU, opening='=[hg_AZ|J]+[hg_BA|J]+[hg_BB|J]+[hg_BG|J]+[hg_BT|J]+[hg_BU|J]')
H.line('h_DZ', 'Total général passif (ouverture)', SMU, opening='=[hg_CP|J]+[hg_DD|J]+[hg_DP|J]+[hg_DT|J]+[hg_DV|J]')
H.line('h_unmapped', 'Lignes de balance avec solde et sans poste', 'n°',
       opening='=SUMPRODUCT(($J$%d:$J$%d<>0)*($H$%d:$H$%d=""))' % (bal_first, bal_last, bal_first, bal_last), fmt='int')
H.line('h_badcode', 'Lignes de balance avec un poste inconnu', 'n°',
       opening='=SUMPRODUCT(($H$%d:$H$%d<>"")*(COUNTIF(%s,$H$%d:$H$%d)=0))' % (bal_first, bal_last, CODE_RANGE, bal_first, bal_last), fmt='int')
H.sec('3. Paramètres de l\'ouverture')
LIFEP = ['AE', 'AF', 'AG', 'AH', 'AK', 'AL', 'AM', 'AN']
for c in LIFEP:
    H.line('life_' + c, 'Durée résiduelle d\'amortissement des actifs existants : %s (%s)' % (PL[c], c), 'années', inp='const', fmt='int')
H.line('loss0', 'Déficits fiscaux reportables à l\'ouverture', SMU, inp='const', fmt='num',
       comment='Traités comme nés à l\'ouverture pour le calcul de leur péremption (hypothèse prudente).')
H.sec('4. Table de correspondance indicative compte → poste (à vérifier sur le plan de comptes de l\'entité)')
MAPREF = [('101-104', 'CA'), ('109', 'CB'), ('105', 'CD'), ('106', 'CE'), ('111-113', 'CF'), ('118', 'CG'), ('12', 'CH'), ('13', 'CJ'),
          ('14', 'CL'), ('15', 'CM'), ('16, 18', 'DA'), ('17', 'DB'), ('19', 'DC'), ('211', 'AE'), ('212-214', 'AF'), ('215-216', 'AG'),
          ('217-219', 'AH'), ('22', 'AJ'), ('231-234', 'AK'), ('235, 237-238', 'AL'), ('241-244, 246', 'AM'), ('245', 'AN'),
          ('25', 'AP'), ('26', 'AR'), ('27', 'AS'), ('28, 29', 'poste de l\'actif concerné'), ('31-38 (et 39)', 'BB'), ('409', 'BH'),
          ('411-418 (et 491)', 'BI'), ('419', 'DI'), ('401-408', 'DJ'), ('42, 43, 44 créditeurs', 'DK'), ('42-47 débiteurs', 'BJ'),
          ('46-47 créditeurs', 'DM'), ('481-482', 'DH'), ('485-488', 'BA'), ('499', 'DN'), ('478', 'BU'), ('479', 'DV'), ('50', 'BQ'),
          ('51', 'BR'), ('52-58 débiteurs', 'BS'), ('561, 564 (crédits de trésorerie)', 'DR'), ('565 (escompte)', 'DQ')]
for i, (rac, po) in enumerate(MAPREF):
    H.texts.append((H.r, 'D', 'Racine %s → %s' % (rac, po), 'note'))
    H.r += 1

# =====================================================================================
# 9 Scénarios
# =====================================================================================
SC = Sheet(M, 'Scénarios', 'Fondation', 'Scénarios : jeux d\'hypothèses en colonnes, sélection par INDEX', timed=False)
SC.r = 9
SCN = [('sc_vol', 'Ajustement des volumes', '%'), ('sc_price', 'Ajustement des prix de vente', '%'),
       ('sc_vcost', 'Ajustement des coûts d\'achat unitaires', '%'), ('sc_fix', 'Ajustement des charges de structure et de personnel', '%'),
       ('sc_capex', 'Ajustement des investissements', '%'), ('sc_rate', 'Écart de taux d\'intérêt des dettes', '%')]
SC.line('sel', 'Scénario actif (lien vers le tableau de bord)', 'n°', const='=[Tableau_de_bord!sel|E]', fmt='int', style='imp')
for k, l, u in SCN:
    SC.line(k, l + ' (valeur active)', u, const='=INDEX($K{r}:$M{r},1,[sel|E])', inp='scen', fmt='pct',
            comment='Colonnes K, L, M : base, bas, haut. Vide = 0.')

# =====================================================================================
# 10 Cal_Activité
# =====================================================================================
CA_ = Sheet(M, 'Cal_Activité', 'Calculs', 'Calculs du module sectoriel : volumes, prix, chiffre d\'affaires, consommations')
CA_.sec('Imports communs')
CA_.imp('idx', 'Temps', 'idx')
CA_.imp('f_op', 'Temps', 'f_op')
CA_.imp('factor', 'Inp_Général', 'factor', 'const')
CA_.imp('sc_vol', 'Scénarios', 'sc_vol', 'const')
CA_.imp('sc_price', 'Scénarios', 'sc_price', 'const')
CA_.imp('sc_vcost', 'Scénarios', 'sc_vcost', 'const')
for a in range(1, NA + 1):
    CA_.sec('Activité %d' % a)
    for f in ['on', 'price', 'pidx', 'cost', 'cidx']:
        CA_.imp('a%d_%s' % (a, f), 'Inp_Secteur', 'a%d_%s' % (a, f), 'const')
    CA_.imp('a%d_revc' % a, 'Inp_Secteur', 'a%d_rev' % a, 'const')
    CA_.imp('a%d_vol' % a, 'Inp_Secteur', 'a%d_vol' % a)
    CA_.line('a%d_volr' % a, 'Activité %d : volume retenu' % a, 'unités',
             series='=[a%d_vol]*(1+[sc_vol|E])*[a%d_on|E]*[f_op]' % (a, a), fmt='fcfa', total=True)
    CA_.line('a%d_pf' % a, 'Activité %d : facteur d\'indexation du prix' % a, 'facteur', series='=1+[a%d_pidx|E]*([idx]-1)' % a, fmt='x')
    CA_.line('a%d_pr' % a, 'Activité %d : prix unitaire retenu' % a, 'FCFA / unité',
             series='=[a%d_price|E]*(1+[sc_price|E])*[a%d_pf]' % (a, a), fmt='fcfa')
    CA_.line('a%d_ca' % a, 'Activité %d : chiffre d\'affaires' % a, SMU, series='=[a%d_volr]*[a%d_pr]/[factor|E]' % (a, a),
             code='=[a%d_revc|E]' % a, codes=['TA', 'TB', 'TC', 'TD'], total=True)
    CA_.line('a%d_cf' % a, 'Activité %d : facteur d\'indexation du coût' % a, 'facteur', series='=1+[a%d_cidx|E]*([idx]-1)' % a, fmt='x')
    CA_.line('a%d_cr' % a, 'Activité %d : coût unitaire retenu' % a, 'FCFA / unité',
             series='=[a%d_cost|E]*(1+[sc_vcost|E])*[a%d_cf]' % (a, a), fmt='fcfa')
    CA_.line('a%d_cons' % a, 'Activité %d : achats consommés' % a, SMU, series='=[a%d_volr]*[a%d_cr]/[factor|E]' % (a, a), total=True,
             comment='Exporté vers Cal_BFR, qui en déduit achats et variation de stocks.')
CA_.sec('Totaux du module')
CA_.line('ca_tot', 'Chiffre d\'affaires total', SMU, series='=' + '+'.join('[a%d_ca]' % a for a in range(1, NA + 1)), total=True)
CA_.line('cons_tot', 'Achats consommés totaux', SMU, series='=' + '+'.join('[a%d_cons]' % a for a in range(1, NA + 1)), total=True)

# =====================================================================================
# 11 Cal_Charges
# =====================================================================================
CC = Sheet(M, 'Cal_Charges', 'Calculs', 'Calculs des charges de structure, du personnel, des autres produits et du HAO')
CC.sec('Imports')
CC.imp('idx', 'Temps', 'idx')
CC.imp('idxs', 'Temps', 'idxs')
CC.imp('f_op', 'Temps', 'f_op')
CC.imp('ca', 'Cal_Activité', 'ca_tot')
CC.imp('sc_fix', 'Scénarios', 'sc_fix', 'const')
CC.sec('Charges externes et impôts et taxes')
for c, l in CH:
    CC.imp('%s_fix' % c, 'Inp_Secteur', 'c_%s_fix' % c, 'const')
    CC.imp('%s_var' % c, 'Inp_Secteur', 'c_%s_var' % c, 'const')
    CC.line('ch_' + c, l, SMU, series='=([%s_fix|E]*[idx]*(1+[sc_fix|E])+[%s_var|E]*[ca])*[f_op]' % (c, c), code=c, total=True)
CC.line('ext_tot', 'Total charges externes et impôts et taxes (RE à RJ)', SMU, series='=' + '+'.join('[ch_%s]' % c for c, l in CH), total=True)
CC.sec('Personnel')
CC.imp('hc', 'Inp_Secteur', 'c_hc')
CC.imp('wage', 'Inp_Secteur', 'c_wage', 'const')
CC.line('ch_RK', 'Charges de personnel', SMU, series='=[hc]*[wage|E]*[idxs]*(1+[sc_fix|E])', code='RK', total=True)
CC.sec('Autres produits et HAO')
CC.line('pr_TG', 'Subventions d\'exploitation', SMU, series='=[Inp_Secteur!c_tg]', code='TG', total=True, style='imp')
CC.line('pr_TH', 'Autres produits', SMU, series='=[Inp_Secteur!c_th]', code='TH', total=True, style='imp')
CC.line('pr_TO', 'Autres produits HAO encaissables', SMU, series='=[Inp_Secteur!c_to]', code='TO', total=True, style='imp')
CC.line('ch_RP', 'Autres charges HAO décaissables', SMU, series='=[Inp_Secteur!c_rp]', code='RP', total=True, style='imp')

# =====================================================================================
# 12 Cal_Invest
# =====================================================================================
CI = Sheet(M, 'Cal_Invest', 'Calculs', 'Investissements par composant, amortissements, location-acquisition (actif), reprises de subventions')
CI.sec('Imports')
CI.imp('counter', 'Temps', 'counter')
CI.imp('f_fc', 'Temps', 'f_fc')
CI.imp('sc_capex', 'Scénarios', 'sc_capex', 'const')
CI.imp('sub_in', 'Inp_Financement', 'sub_in')
CI.imp('sub_k', 'Inp_Financement', 'sub_k', 'const')
COMP = list(range(1, NK + 1)) + ['L']
for k in COMP:
    lease = k == 'L'
    CI.sec('Composant %s' % ('location-acquisition (biens pris en location-acquisition)' if lease else k))
    if lease:
        CI.imp('kL_life', 'Inp_Financement', 'l_life', 'const')
        CI.imp('kL_post', 'Inp_Financement', 'l_post', 'const')
        CI.imp('kL_src', 'Inp_Financement', 'l_new')
        CI.line('kL_inv', 'Location-acquisition : entrées d\'actifs (sans effet de trésorerie)', SMU, series='=[kL_src]*[f_fc]', total=True)
    else:
        CI.imp('k%s_life' % k, 'Inp_Secteur', 'k%s_life' % k, 'const')
        CI.imp('k%s_post' % k, 'Inp_Secteur', 'k%s_post' % k, 'const')
        CI.imp('k%s_src' % k, 'Inp_Secteur', 'k%s_capex' % k)
        CI.line('k%s_inv' % k, 'Composant %s : investissements décaissés' % k, SMU, series='=[k%s_src]*(1+[sc_capex|E])*[f_fc]' % k,
                code='=IF(COUNTIF(%s,[k%s_post|E])=0,"",INDEX(%s,MATCH([k%s_post|E],%s,0)))' % (CODE_RANGE, k, TFT_RANGE, k, CODE_RANGE),
                codes=['FF', 'FG', 'FH'], total=True)
    kk = 'k%s' % k
    lab = 'Location-acquisition' if lease else 'Composant %s' % k
    CI.line(kk + '_cum', lab + ' : entrées cumulées', SMU, series='=[%s_cum|p]+[%s_inv]' % (kk, kk), opening=0)
    CI.line(kk + '_lag', lab + ' : entrées cumulées décalées de la durée d\'amortissement', SMU,
            series='=INDEX([%s_cum|R],1,MAX(1,[counter]-[%s_life|E]+1))*([counter]>=[%s_life|E])' % (kk, kk, kk))
    CI.line(kk + '_dot', lab + ' : dotations aux amortissements', SMU,
            series='=([%s_cum]-[%s_lag])/MAX(1,[%s_life|E])*([%s_life|E]>0)' % (kk, kk, kk, kk), code='RL', total=True,
            comment='Linéaire par millésime, année pleine l\'année d\'entrée.')
    CI.corkscrew(kk + '_gb', lab + ' : valeur brute', SMU, [(1, kk + '_inv')], opening=0)
    CI.corkscrew(kk + '_am', lab + ' : amortissements cumulés', SMU, [(1, kk + '_dot')], opening=0)
    CI.line(kk + '_vnc', lab + ' : valeur nette comptable — solde', SMU, series='=[%s_gb]-[%s_am]' % (kk, kk), opening=0,
            code='=[%s_post|E]' % kk, codes=['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS'])
    if not lease:
        CI.line(kk + '_sub', lab + ' : subventions cumulées affectées (colonne E : n° du composant)', SMU, const=k,
                series='=[%s_sub|p]+[sub_in]*([sub_k|E]=[%s_sub|E])' % (kk, kk), opening=0)
        CI.line(kk + '_rep', lab + ' : reprise de subvention d\'investissement (compte 799)', SMU,
                series='=IF([%s_gb]>0,[%s_dot]*MIN(1,[%s_sub]/[%s_gb]),0)' % (kk, kk, kk, kk), code='TJ', total=True,
                comment='Dotation × subvention / valeur d\'entrée (SYSCOHADA révisé, subventions d\'investissement).')
CI.sec('Immobilisations existantes à l\'ouverture (par poste)')
EXIST = ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS']
for c in EXIST:
    CI.imp('e%s_v0' % c, 'Inp_Historique', 'h_' + c, 'J', label='Immobilisations existantes %s : VNC d\'ouverture' % c)
    if c in LIFEP:
        CI.imp('e%s_life' % c, 'Inp_Historique', 'life_' + c, 'const')
        CI.line('e%s_dot' % c, 'Immobilisations existantes %s : dotations aux amortissements' % c, SMU,
                series='=MIN([e%s_ouv],[e%s_v0|J]/MAX(1,[e%s_life|E]))*([e%s_life|E]>0)' % (c, c, c, c), code='RL', total=True)
        CI.corkscrew('e%s' % c, 'Immobilisations existantes %s : VNC' % c, SMU, [(-1, 'e%s_dot' % c)], code=c, opening='=[e%s_v0|J]' % c,
                     closing_key='e%s_vnc' % c)
    else:
        CI.corkscrew('e%s' % c, 'Immobilisations existantes %s : VNC (non amortissable)' % c, SMU, [], code=c, opening='=[e%s_v0|J]' % c,
                     closing_key='e%s_vnc' % c)
# réordonner : la dotation des existants référence _ouv défini après — autorisé (même colonne).
CI.sec('Totaux')
CI.line('inv_tot', 'Total des investissements décaissés', SMU, series='=' + '+'.join('[k%d_inv]' % k for k in range(1, NK + 1)), total=True)
dots = ['[k%s_dot]' % k for k in COMP] + ['[e%s_dot]' % c for c in LIFEP]
CI.line('dot_tot', 'Total des dotations aux amortissements', SMU, series='=SUM(' + ','.join(dots) + ')', total=True)
CI.line('rep_tot', 'Total des reprises de subventions (composants)', SMU, series='=' + '+'.join('[k%d_rep]' % k for k in range(1, NK + 1)), total=True)

# =====================================================================================
# 13 Cal_BFR
# =====================================================================================
CB = Sheet(M, 'Cal_BFR', 'Calculs', 'Besoin en fonds de roulement : stocks, créances, dettes d\'exploitation')
CB.sec('Imports')
CB.imp('days', 'Temps', 'days', 'const')
CB.imp('hBB', 'Inp_Historique', 'h_BB', 'J')
CB.imp('hBI', 'Inp_Historique', 'h_BI', 'J')
CB.imp('hDJ', 'Inp_Historique', 'h_DJ', 'J')
CB.imp('hDK', 'Inp_Historique', 'h_DK', 'J')
for a in range(1, NA + 1):
    CB.sec('Activité %d' % a)
    CB.imp('a%d_ca' % a, 'Cal_Activité', 'a%d_ca' % a)
    CB.imp('a%d_cons' % a, 'Cal_Activité', 'a%d_cons' % a)
    CB.imp('a%d_buyc' % a, 'Inp_Secteur', 'a%d_buy' % a, 'const')
    for f in ['dso', 'dio', 'dpo']:
        CB.imp('a%d_%s' % (a, f), 'Inp_Secteur', 'a%d_%s' % (a, f), 'const')
    op = lambda h: ('=[%s|J]' % h) if a == 1 else 0
    CB.line('a%d_st_ouv' % a, 'Activité %d : stocks — solde OUV' % a, SMU, series='=[a%d_st|p]' % a, cf=True)
    CB.line('a%d_st' % a, 'Activité %d : stocks — solde' % a, SMU, series='=[a%d_cons]*[a%d_dio|E]/[days|E]' % (a, a), opening=op('hBB'),
            code='BB', comment='Activité 1 : reprend le stock d\'ouverture.' if a == 1 else '')
    M.corks.append(('Cal_BFR', 'a%d_st_ouv' % a, 'a%d_st' % a, 'Activité %d : stocks' % a))
    CB.line('a%d_var' % a, 'Activité %d : variation de stocks (stock initial − stock final)' % a, SMU, series='=[a%d_st_ouv]-[a%d_st]' % (a, a),
            code='=IF([a%d_buyc|E]="RA","RB",IF([a%d_buyc|E]="RC","RD","RF"))' % (a, a), codes=['RB', 'RD', 'RF'], total=True)
    CB.line('a%d_buy' % a, 'Activité %d : achats' % a, SMU, series='=[a%d_cons]-[a%d_var]' % (a, a), code='=[a%d_buyc|E]' % a,
            codes=['RA', 'RC', 'RE'], total=True)
    CB.line('a%d_cli' % a, 'Activité %d : créances clients — solde' % a, SMU, series='=[a%d_ca]*[a%d_dso|E]/[days|E]' % (a, a),
            opening=op('hBI'), code='BI')
    CB.line('a%d_frs' % a, 'Activité %d : dettes fournisseurs sur achats — solde' % a, SMU,
            series='=MAX(0,[a%d_buy])*[a%d_dpo|E]/[days|E]' % (a, a), opening=op('hDJ'), code='DJ')
CB.sec('Dettes d\'exploitation hors activités')
CB.imp('ext', 'Cal_Charges', 'ext_tot')
CB.imp('rk', 'Cal_Charges', 'ch_RK')
CB.imp('dpo_ext', 'Inp_Secteur', 'c_dpo_ext', 'const')
CB.imp('dso_soc', 'Inp_Secteur', 'c_dso_soc', 'const')
CB.line('frs_ext', 'Dettes fournisseurs sur charges externes — solde', SMU, series='=[ext]*[dpo_ext|E]/[days|E]', opening=0, code='DJ')
CB.line('dk_soc', 'Dettes fiscales et sociales d\'exploitation — solde', SMU, series='=[rk]*[dso_soc|E]/[days|E]', opening='=[hDK|J]', code='DK',
        comment='Reprend à l\'ouverture la totalité du poste DK.')
CB.sec('Postes du bilan maintenus constants (non modélisés)')
CONST_BFR = ['BA', 'BH', 'BJ', 'BU', 'DH', 'DI', 'DM', 'DN', 'DV']
for c in CONST_BFR:
    CB.imp('h' + c, 'Inp_Historique', 'h_' + c, 'J')
    CB.corkscrew('cst_' + c, '%s (%s)' % (PL[c], c), SMU, [], code=c, opening='=[h%s|J]' % c)
CB.sec('Synthèse du BFR')
bfr_a = '+'.join('[a%d_st]+[a%d_cli]-[a%d_frs]' % (a, a, a) for a in range(1, NA + 1))
cst_a = '+'.join('[cst_%s]' % c for c in ['BA', 'BH', 'BJ', 'BU'])
cst_p = '+'.join('[cst_%s]' % c for c in ['DH', 'DI', 'DM', 'DN', 'DV'])
CB.line('bfr', 'BFR d\'exploitation — solde (hors dette d\'impôt sur le résultat)', SMU,
        series='=%s-[frs_ext]-[dk_soc]+%s-(%s)' % (bfr_a, cst_a, cst_p),
        opening='=%s-[frs_ext|J]-[dk_soc|J]+%s-(%s)' % (bfr_a.replace(']', '|J]'), cst_a.replace(']', '|J]'), cst_p.replace(']', '|J]')))
CB.line('bfr_ouv', 'BFR d\'exploitation — solde OUV', SMU, series='=[bfr|p]', cf=True)
CB.line('dbfr', 'Variation du BFR d\'exploitation (augmentation = emploi)', SMU, series='=[bfr]-[bfr_ouv]', total=True)

# =====================================================================================
# 14 Cal_Financement
# =====================================================================================
CF = Sheet(M, 'Cal_Financement', 'Calculs', 'Dettes et intérêts, location-acquisition (dette), capital, subventions, intérêts de trésorerie')
CF.sec('Imports')
CF.imp('year', 'Temps', 'year')
CF.imp('counter', 'Temps', 'counter')
CF.imp('f_fc', 'Temps', 'f_fc')
CF.imp('sc_rate', 'Scénarios', 'sc_rate', 'const')
CF.sec('Capital et capitaux propres non modélisés')
CF.imp('eq', 'Inp_Financement', 'eq')
CF.line('fk', 'Augmentations de capital par apports nouveaux', SMU, series='=[eq]*[f_fc]', code='FK', total=True)
CF.imp('hCA', 'Inp_Historique', 'h_CA', 'J')
CF.corkscrew('cap', 'Capital social', SMU, [(1, 'fk')], code='CA', opening='=[hCA|J]')
for c in ['CB', 'CD', 'CE', 'CG', 'CM', 'DC']:
    CF.imp('h' + c, 'Inp_Historique', 'h_' + c, 'J')
    CF.corkscrew('cst_' + c, '%s (%s), maintenu constant' % (PL[c], c), SMU, [], code=c, opening='=[h%s|J]' % c)
CF.imp('hDA', 'Inp_Historique', 'h_DA', 'J')
for i in range(1, ND + 1):
    d = 'd%d' % i
    CF.sec('Dette — tranche %d' % i)
    CF.imp(d + '_drawi', 'Inp_Financement', d + '_draw')
    for f in ['rate', 'start', 'n']:
        CF.imp('%s_%s' % (d, f), 'Inp_Financement', '%s_%s' % (d, f), 'const')
    CF.line(d + '_frep', 'Tranche %d : drapeau de remboursement' % i, 'drapeau',
            series='=([year]>=[%s_start|E])*([year]<=[%s_start|E]+[%s_n|E]-1)' % (d, d, d), fmt='flag', total=True)
    CF.line(d + '_rem', 'Tranche %d : nombre d\'échéances restantes' % i, 'n°', series='=MAX(1,[%s_start|E]+[%s_n|E]-[year])' % (d, d), fmt='int')
    CF.line(d + '_draw', 'Tranche %d : tirages' % i, SMU, series='=[%s_drawi]*[f_fc]' % d, code='FO', total=True)
    CF.line(d + '_rep', 'Tranche %d : remboursements' % i, SMU, series='=[%s_frep]*[%s_ouv]/[%s_rem]' % (d, d, d), code='FQ', total=True)
    CF.corkscrew(d, 'Tranche %d : encours' % i, SMU, [(1, d + '_draw'), (-1, d + '_rep')], code='DA',
                 opening='=[hDA|J]' if i == 1 else 0, closing_key=d + '_bal')
    CF.line(d + '_int', 'Tranche %d : intérêts sur encours moyen' % i, SMU,
            series='=([%s_ouv]+[%s_bal])/2*([%s_rate|E]+[sc_rate|E])' % (d, d, d), code='RM', total=True)
    CF.line(d + '_after', 'Tranche %d : encours restant après la dernière échéance' % i, SMU,
            series='=[%s_bal]*([year]>=[%s_start|E]+[%s_n|E]-1)*([%s_n|E]>0)' % (d, d, d, d), comment='Contrôle : doit être nul.')
CF.sec('Location-acquisition — dette (DB)')
CF.imp('l_rate', 'Inp_Financement', 'l_rate', 'const')
CF.imp('l_life', 'Inp_Financement', 'l_life', 'const')
CF.imp('l_res', 'Inp_Financement', 'l_res', 'const')
CF.imp('l_in', 'Cal_Invest', 'kL_inv')
CF.line('l_cum', 'Nouveaux contrats cumulés', SMU, series='=[l_cum|p]+[l_in]', opening=0)
CF.line('l_lag', 'Nouveaux contrats cumulés décalés de la durée + 1 an', SMU,
        series='=INDEX([l_cum|R],1,MAX(1,[counter]-[l_life|E]))*([counter]>=[l_life|E]+1)')
CF.line('l_repn', 'Remboursements des nouveaux contrats (à partir de l\'exercice suivant l\'entrée)', SMU,
        series='=([l_cum|p]-[l_lag])/MAX(1,[l_life|E])*([l_life|E]>0)', code='FQ', total=True)
CF.corkscrew('ln', 'Dette de location-acquisition (nouveaux contrats)', SMU, [(1, 'l_in'), (-1, 'l_repn')], code='DB', opening=0, closing_key='ln_bal')
CF.imp('hDB', 'Inp_Historique', 'h_DB', 'J')
CF.line('l_repe', 'Remboursements de la dette DB d\'ouverture', SMU,
        series='=MIN([le_ouv],[hDB|J]/MAX(1,[l_res|E]))*([l_res|E]>0)', code='FQ', total=True)
CF.corkscrew('le', 'Dette de location-acquisition (ouverture)', SMU, [(-1, 'l_repe')], code='DB', opening='=[hDB|J]', closing_key='le_bal')
CF.line('l_int', 'Intérêts de location-acquisition sur encours moyen', SMU,
        series='=([ln_ouv]+[ln_bal]+[le_ouv]+[le_bal])/2*[l_rate|E]', code='RM', total=True)
CF.sec('Subventions d\'investissement (CL)')
CF.imp('sub_ini', 'Inp_Financement', 'sub_in')
CF.imp('sub_res', 'Inp_Financement', 'sub_res', 'const')
CF.imp('rep_k', 'Cal_Invest', 'rep_tot')
CF.line('sub_fl', 'Subventions d\'investissement reçues', SMU, series='=[sub_ini]*[f_fc]', code='FL', total=True)
CF.corkscrew('cln', 'Subventions d\'investissement (nouvelles)', SMU, [(1, 'sub_fl'), (-1, 'rep_k')], code='CL', opening=0, closing_key='cln_bal')
CF.imp('hCL', 'Inp_Historique', 'h_CL', 'J')
CF.line('rep_e', 'Reprise de la subvention d\'ouverture (compte 799)', SMU,
        series='=MIN([cle_ouv],[hCL|J]/MAX(1,[sub_res|E]))*([sub_res|E]>0)', code='TJ', total=True)
CF.corkscrew('cle', 'Subventions d\'investissement (ouverture)', SMU, [(-1, 'rep_e')], code='CL', opening='=[hCL|J]', closing_key='cle_bal')
CF.sec('Intérêts de trésorerie (calculés sur les soldes d\'ouverture, sans circularité)')
CF.imp('cash_rate', 'Inp_Général', 'cash_rate', 'const')
CF.imp('od_rate', 'Inp_Général', 'od_rate', 'const')
CF.line('bs_ouv', 'Trésorerie-actif — solde OUV (lien vers Cal_Affectation)', SMU, series='=[Cal_Affectation!bs|p]', cf=True)
CF.line('dr_ouv', 'Découvert — solde OUV (lien vers Cal_Affectation)', SMU, series='=[Cal_Affectation!dr|p]', cf=True)
CF.line('tk', 'Revenus de la trésorerie-actif', SMU, series='=[bs_ouv]*[cash_rate|E]', code='TK', total=True)
CF.line('od_int', 'Intérêts du découvert', SMU, series='=[dr_ouv]*[od_rate|E]', code='RM', total=True)
CF.sec('Totaux')
CF.line('rm_debt', 'Intérêts des dettes financières (DA et DB)', SMU,
        series='=' + '+'.join('[d%d_int]' % i for i in range(1, ND + 1)) + '+[l_int]', total=True)
CF.line('rm_tot', 'Total des frais financiers', SMU, series='=[rm_debt]+[od_int]', total=True)
CF.line('rep_tot', 'Total des reprises de subventions', SMU, series='=[rep_k]+[rep_e]', total=True)
CF.line('fin_in', 'Ressources de financement encaissées (capital, subventions, emprunts)', SMU,
        series='=[fk]+[sub_fl]+' + '+'.join('[d%d_draw]' % i for i in range(1, ND + 1)), total=True)
CF.line('fin_out', 'Remboursements des dettes financières (DA et DB)', SMU,
        series='=' + '+'.join('[d%d_rep]' % i for i in range(1, ND + 1)) + '+[l_repn]+[l_repe]', total=True)

# =====================================================================================
# 15 Cal_Impôts
# =====================================================================================
CX = Sheet(M, 'Cal_Impôts', 'Calculs', 'Résultat fiscal, déficits reportables, impôt minimum, participation')
CX.sec('Imports')
CX.imp('counter', 'Temps', 'counter')
CX.imp('f_op', 'Temps', 'f_op')
CX.imp('ca', 'Cal_Activité', 'ca_tot')
CX.imp('cons', 'Cal_Activité', 'cons_tot')
CX.imp('tg', 'Cal_Charges', 'pr_TG')
CX.imp('th', 'Cal_Charges', 'pr_TH')
CX.imp('ext', 'Cal_Charges', 'ext_tot')
CX.imp('rk', 'Cal_Charges', 'ch_RK')
CX.imp('dot', 'Cal_Invest', 'dot_tot')
CX.imp('rep', 'Cal_Financement', 'rep_tot')
CX.imp('tk', 'Cal_Financement', 'tk')
CX.imp('rm', 'Cal_Financement', 'rm_tot')
CX.imp('to', 'Cal_Charges', 'pr_TO')
CX.imp('rp', 'Cal_Charges', 'ch_RP')
CX.imp('reint', 'Inp_Général', 'reint')
for f in ['is', 'imf_rate', 'imf_min', 'loss_years', 'part', 'taxpay']:
    CX.imp(f, 'Inp_Général', f, 'const')
CX.imp('loss0', 'Inp_Historique', 'loss0', 'const')
CX.sec('Résultat avant impôt')
CX.line('ebe', 'Excédent brut d\'exploitation', SMU, series='=[ca]+[tg]+[th]-[cons]-[ext]-[rk]', total=True)
CX.line('rex', 'Résultat d\'exploitation', SMU, series='=[ebe]+[rep]-[dot]', total=True)
CX.line('rfi', 'Résultat financier', SMU, series='=[tk]-[rm]', total=True)
CX.line('rhao', 'Résultat HAO', SMU, series='=[to]-[rp]', total=True)
CX.line('rav', 'Résultat avant participation et impôt', SMU, series='=[rex]+[rfi]+[rhao]', total=True)
CX.line('rq', 'Participation des travailleurs', SMU, series='=MAX(0,[rav])*[part|E]', code='RQ', total=True)
CX.line('base0', 'Résultat fiscal avant imputation des déficits', SMU, series='=[rav]-[rq]+[reint]', total=True)
CX.sec('Déficits reportables (péremption FIFO)')
CX.line('l_gen', 'Déficits nés dans l\'exercice', SMU, series='=MAX(0,-[base0])', total=True)
CX.line('l_cgen', 'Déficits nés cumulés (y compris ouverture)', SMU, series='=[l_cgen|p]+[l_gen]', opening='=[loss0|E]')
CX.line('l_lag', 'Déficits nés cumulés, décalés de la durée de report + 1 an', SMU,
        series='=INDEX([l_cgen|R],1,MAX(1,[counter]-[loss_years|E]))*([counter]>=[loss_years|E]+1)')
CX.line('l_ouv', 'Déficits reportables — solde OUV', SMU, series='=[l_bal|p]', cf=True)
CX.line('l_exp', 'Déficits périmés', SMU, series='=MAX(0,[l_lag]-[l_cuse|p]-[l_cexp|p])*([loss_years|E]>0)', total=True)
CX.line('l_use', 'Déficits imputés', SMU, series='=MIN(MAX(0,[base0]),[l_ouv]-[l_exp])', total=True)
CX.line('l_bal', 'Déficits reportables — solde', SMU, series='=[l_ouv]+[l_gen]-[l_use]-[l_exp]', opening='=[loss0|E]')
M.corks.append(('Cal_Impôts', 'l_ouv', 'l_bal', 'Déficits reportables'))
CX.line('l_cuse', 'Déficits imputés cumulés', SMU, series='=[l_cuse|p]+[l_use]', opening=0)
CX.line('l_cexp', 'Déficits périmés cumulés', SMU, series='=[l_cexp|p]+[l_exp]', opening=0)
CX.sec('Impôt sur le résultat')
CX.line('base', 'Base imposable', SMU, series='=MAX(0,[base0])-[l_use]', total=True)
CX.line('is_c', 'Impôt sur les sociétés calculé', SMU, series='=[base]*[is|E]', total=True)
CX.line('imf', 'Impôt minimum', SMU, series='=MAX([imf_min|E],[imf_rate|E]*[ca])*[f_op]', total=True,
        comment='Appliqué en exploitation ; adapter selon le CGI (exonérations, plafonds).')
CX.line('rs', 'Impôt sur le résultat dû = MAX(impôt calculé ; impôt minimum)', SMU, series='=MAX([is_c],[imf])', code='RS', total=True)
CX.line('f_imf', 'Drapeau : impôt minimum appliqué', 'drapeau', series='=([imf]>[is_c])*1', fmt='flag', total=True)
CX.line('rn', 'Résultat net', SMU, series='=[rav]-[rq]-[rs]', total=True)
CX.sec('Dette d\'impôt sur le résultat')
CX.line('tax_bal', 'Impôt sur le résultat restant dû — solde', SMU, series='=[rs]*[taxpay|E]', opening=0, code='DK')
CX.line('tax_ouv', 'Impôt sur le résultat restant dû — solde OUV', SMU, series='=[tax_bal|p]', cf=True)
CX.line('dtax', 'Variation de la dette d\'impôt (augmentation = ressource)', SMU, series='=[tax_bal]-[tax_ouv]', total=True)

# =====================================================================================
# 16 Cal_Affectation (affectation du résultat + trésorerie)
# =====================================================================================
AF = Sheet(M, 'Cal_Affectation', 'Calculs', 'Affectation du résultat (réserve légale, dividendes, report à nouveau) et trésorerie')
AF.sec('Imports')
AF.imp('f_fc', 'Temps', 'f_fc')
AF.imp('rn', 'Cal_Impôts', 'rn')
AF.imp('dot', 'Cal_Invest', 'dot_tot')
AF.imp('rep', 'Cal_Financement', 'rep_tot')
AF.imp('dbfr', 'Cal_BFR', 'dbfr')
AF.imp('dtax', 'Cal_Impôts', 'dtax')
AF.imp('inv', 'Cal_Invest', 'inv_tot')
AF.imp('fin_in', 'Cal_Financement', 'fin_in')
AF.imp('fin_out', 'Cal_Financement', 'fin_out')
AF.imp('cap_ouv', 'Cal_Financement', 'cap_ouv')
for f in ['rl_rate', 'rl_cap', 'min_cash']:
    AF.imp(f, 'Inp_Général', f, 'const')
AF.imp('divr', 'Inp_Financement', 'div', 'const')
for c in ['CF', 'CH', 'CJ', 'BQ', 'BR', 'BS', 'DQ', 'DR']:
    AF.imp('h' + c, 'Inp_Historique', 'h_' + c, 'J')
AF.sec('Résultat de l\'exercice et résultat à affecter')
AF.line('cj', 'Résultat net de l\'exercice — solde', SMU, series='=[rn]', opening='=[hCJ|J]', code='CJ')
AF.line('res_prev', 'Résultat de l\'exercice précédent à affecter — solde OUV', SMU, series='=[cj|p]', cf=True)
AF.sec('Réserve légale')
AF.line('rl_ouv', 'Réserves indisponibles (réserve légale) — solde OUV', SMU, series='=[rl|p]', cf=True)
AF.line('rl_dot', 'Dotation à la réserve légale', SMU,
        series='=MIN(MAX(0,[res_prev]+MIN(0,[ran_ouv]))*[rl_rate|E],MAX(0,[rl_cap|E]*[cap_ouv]-[rl_ouv]))', total=True,
        comment='Base : bénéfice diminué des pertes antérieures reportées.')
AF.line('rl', 'Réserves indisponibles (réserve légale) — solde', SMU, series='=[rl_ouv]+[rl_dot]', opening='=[hCF|J]', code='CF')
M.corks.append(('Cal_Affectation', 'rl_ouv', 'rl', 'Réserve légale'))
AF.sec('Dividendes')
AF.line('ran_ouv', 'Report à nouveau — solde OUV', SMU, series='=[ran|p]', cf=True)
AF.line('distr', 'Bénéfice distribuable', SMU, series='=MAX(0,[res_prev]-[rl_dot]+[ran_ouv])', total=True)
AF.line('div_prop', 'Dividendes proposés', SMU, series='=[distr]*[divr|E]', total=True)
AF.line('cafg', 'Capacité d\'autofinancement globale (RN + dotations − reprises)', SMU, series='=[rn]+[dot]-[rep]', total=True)
AF.line('tn_ouv', 'Trésorerie nette — solde OUV', SMU, series='=[tn|p]', cf=True)
AF.line('cash_av', 'Trésorerie disponible avant dividendes (au-delà du minimum)', SMU,
        series='=[tn_ouv]+[cafg]-[dbfr]+[dtax]-[inv]+[fin_in]-[fin_out]-[min_cash|E]')
AF.line('div_paid', 'Dividendes versés (plafonnés par la trésorerie disponible)', SMU, series='=MIN([div_prop],MAX(0,[cash_av]))',
        code='FN', total=True)
AF.sec('Report à nouveau')
AF.line('ran', 'Report à nouveau — solde', SMU, series='=[ran_ouv]+[res_prev]-[rl_dot]-[div_paid]', opening='=[hCH|J]', code='CH')
M.corks.append(('Cal_Affectation', 'ran_ouv', 'ran', 'Report à nouveau'))
AF.sec('Trésorerie et découvert')
AF.line('dtn', 'Variation de la trésorerie nette', SMU, series='=[cafg]-[dbfr]+[dtax]-[inv]+[fin_in]-[fin_out]-[div_paid]', total=True)
AF.line('tn', 'Trésorerie nette — solde', SMU, series='=[tn_ouv]+[dtn]', opening='=[hBQ|J]+[hBR|J]+[hBS|J]-[hDQ|J]-[hDR|J]')
M.corks.append(('Cal_Affectation', 'tn_ouv', 'tn', 'Trésorerie nette'))
AF.line('bs', 'Trésorerie-actif (banques, caisse) — solde', SMU, series='=MAX(0,[tn])', opening='=[hBQ|J]+[hBR|J]+[hBS|J]', code='BS',
        comment='Titres de placement (BQ) et valeurs à encaisser (BR) d\'ouverture reclassés en BS.')
AF.line('dr', 'Découvert (crédits de trésorerie) — solde', SMU, series='=MAX(0,-[tn])', opening='=[hDQ|J]+[hDR|J]', code='DR',
        comment='Un besoin non couvert tire sur le découvert ; alerte dans Checks. Crédits d\'escompte (DQ) d\'ouverture reclassés en DR.')

CALC = ['Cal_Activité', 'Cal_Charges', 'Cal_Invest', 'Cal_BFR', 'Cal_Financement', 'Cal_Impôts', 'Cal_Affectation']


def sources(code):
    out = []
    for sn in CALC:
        for ln in M.sheets[sn].lines:
            if code in ln.codes:
                out.append(sn)
                break
    return out


def agg(code, col_letter=None):
    srcs = sources(code)
    if not srcs:
        return None
    return '+'.join("SUMIF(%s!$H:$H,$H{r},%s!{c}:{c})" % (q(s), q(s)) for s in srcs)


# =====================================================================================
# 17 CR_SYSCOHADA
# =====================================================================================
CR = Sheet(M, 'CR_SYSCOHADA', 'Présentation', 'Compte de résultat — SYSCOHADA révisé, Système normal')
CR.note('Produits positifs, charges négatives (convention entrées / sorties, FAST 1.01-09). Lignes de détail : SOMME.SI sur la colonne H des onglets de calcul.')
CR_LINES = [('TA', 1), ('RA', -1), ('RB', -1), ('XA', None), ('TB', 1), ('TC', 1), ('TD', 1), ('XB', None), ('TE', 1), ('TF', 1), ('TG', 1),
            ('TH', 1), ('TI', 1), ('RC', -1), ('RD', -1), ('RE', -1), ('RF', -1), ('RG', -1), ('RH', -1), ('RI', -1), ('RJ', -1), ('XC', None),
            ('RK', -1), ('XD', None), ('TJ', 1), ('RL', -1), ('XE', None), ('TK', 1), ('TL', 1), ('TM', 1), ('RM', -1), ('RN', -1),
            ('XF', None), ('XG', None), ('TN', 1), ('TO', 1), ('RO', -1), ('RP', -1), ('XH', None), ('RQ', -1), ('RS', -1), ('XI', None)]
XLAB = {'XA': 'MARGE COMMERCIALE (somme TA à RB)', 'XB': 'CHIFFRE D\'AFFAIRES (TA + TB + TC + TD)',
        'XC': 'VALEUR AJOUTÉE (XB + RA + RB) + (somme TE à RJ)', 'XD': 'EXCÉDENT BRUT D\'EXPLOITATION (XC + RK)',
        'XE': 'RÉSULTAT D\'EXPLOITATION (XD + TJ + RL)', 'XF': 'RÉSULTAT FINANCIER (somme TK à RN)',
        'XG': 'RÉSULTAT DES ACTIVITÉS ORDINAIRES (XE + XF)', 'XH': 'RÉSULTAT HORS ACTIVITÉS ORDINAIRES (somme TN à RP)',
        'XI': 'RÉSULTAT NET (XG + XH + RQ + RS)'}
XF_ = {'XA': '=[TA]+[RA]+[RB]', 'XB': '=[TA]+[TB]+[TC]+[TD]',
       'XC': '=[XB]+[RA]+[RB]+[TE]+[TF]+[TG]+[TH]+[TI]+[RC]+[RD]+[RE]+[RF]+[RG]+[RH]+[RI]+[RJ]',
       'XD': '=[XC]+[RK]', 'XE': '=[XD]+[TJ]+[RL]', 'XF': '=[TK]+[TL]+[TM]+[RM]+[RN]', 'XG': '=[XE]+[XF]',
       'XH': '=[TN]+[TO]+[RO]+[RP]', 'XI': '=[XG]+[XH]+[RQ]+[RS]'}
CR_SIGN = {}
for c, s in CR_LINES:
    if s is None:
        CR.line(c, XLAB[c], SMU, series=XF_[c], code=c, total=True, style='bold')
    else:
        CR_SIGN[c] = s
        a = agg(c)
        if a is None:
            CR.line(c, PL[c], SMU, series='=0', code=c, total=True, comment='Non modélisé dans le gabarit.')
        else:
            body = a if len(sources(c)) == 1 else '(' + a + ')'
            CR.line(c, PL[c], SMU, series=('=' + body) if s > 0 else ('=-1*' + body), code=c, total=True)

# =====================================================================================
# 18 Bilan_SYSCOHADA
# =====================================================================================
BI = Sheet(M, 'Bilan_SYSCOHADA', 'Présentation', 'Bilan — SYSCOHADA révisé, Système normal (montants nets)')
BI.note('Colonne J : bilan d\'ouverture (dernier bilan réel). Montants nets d\'amortissements et de dépréciations.')
B_ACT = [('AD', ['AE', 'AF', 'AG', 'AH'], 'IMMOBILISATIONS INCORPORELLES'), ('AE',), ('AF',), ('AG',), ('AH',),
         ('AI', ['AJ', 'AK', 'AL', 'AM', 'AN'], 'IMMOBILISATIONS CORPORELLES'), ('AJ',), ('AK',), ('AL',), ('AM',), ('AN',),
         ('AP',), ('AQ', ['AR', 'AS'], 'IMMOBILISATIONS FINANCIÈRES'), ('AR',), ('AS',),
         ('AZ', ['AD', 'AI', 'AP', 'AQ'], 'TOTAL ACTIF IMMOBILISÉ'), ('BA',), ('BB',),
         ('BG', ['BH', 'BI', 'BJ'], 'CRÉANCES ET EMPLOIS ASSIMILÉS'), ('BH',), ('BI',), ('BJ',),
         ('BK', ['BA', 'BB', 'BG'], 'TOTAL ACTIF CIRCULANT'), ('BQ',), ('BR',), ('BS',),
         ('BT', ['BQ', 'BR', 'BS'], 'TOTAL TRÉSORERIE-ACTIF'), ('BU',), ('BZ', ['AZ', 'BK', 'BT', 'BU'], 'TOTAL GÉNÉRAL ACTIF')]
B_PAS = [('CA',), ('CB',), ('CD',), ('CE',), ('CF',), ('CG',), ('CH',), ('CJ',), ('CL',), ('CM',),
         ('CP', ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM'], 'TOTAL CAPITAUX PROPRES ET RESSOURCES ASSIMILÉES'),
         ('DA',), ('DB',), ('DC',), ('DD', ['DA', 'DB', 'DC'], 'TOTAL DETTES FINANCIÈRES ET RESSOURCES ASSIMILÉES'),
         ('DF', ['CP', 'DD'], 'TOTAL RESSOURCES STABLES'), ('DH',), ('DI',), ('DJ',), ('DK',), ('DM',), ('DN',),
         ('DP', ['DH', 'DI', 'DJ', 'DK', 'DM', 'DN'], 'TOTAL PASSIF CIRCULANT'), ('DQ',), ('DR',),
         ('DT', ['DQ', 'DR'], 'TOTAL TRÉSORERIE-PASSIF'), ('DV',), ('DZ', ['DF', 'DP', 'DT', 'DV'], 'TOTAL GÉNÉRAL PASSIF')]
for title, spec in (('ACTIF', B_ACT), ('PASSIF', B_PAS)):
    BI.sec(title)
    for it in spec:
        c = it[0]
        if len(it) > 1:
            f = '=' + '+'.join('[%s]' % x for x in it[1])
            BI.line(c, it[2], SMU, series=f, opening=f.replace(']', '|J]'), code=c, style='bold')
        else:
            a = agg(c)
            if a is None:
                BI.line(c, PL[c], SMU, series='=0', opening=0, code=c, comment='Non alimenté (reclassé ou non modélisé).')
            else:
                BI.line(c, PL[c], SMU, series='=' + a, opening='=' + a.replace('{c}:{c}', 'J:J'), code=c)

# =====================================================================================
# 19 TFT_SYSCOHADA
# =====================================================================================
TF = Sheet(M, 'TFT_SYSCOHADA', 'Présentation', 'Tableau des flux de trésorerie — SYSCOHADA révisé')
TF.note('Entrées positives, sorties négatives. CAFG selon la formule SYSCOHADA (à partir de l\'EBE).')
B = 'Bilan_SYSCOHADA'
TF.line('ZA', 'Trésorerie nette au 1er janvier (trésorerie-actif N-1 − trésorerie-passif N-1)', SMU,
        series='=[%s!BT|p]-[%s!DT|p]' % (B, B), code='ZA', style='bold')
TF.sec('Capacité d\'autofinancement globale (CAFG)')
TF.line('c_ebe', 'Excédent brut d\'exploitation (XD)', SMU, series='=[CR_SYSCOHADA!XD]', total=True)
TF.line('c_tk', '+ Revenus financiers (TK)', SMU, series='=[CR_SYSCOHADA!TK]', total=True)
TF.line('c_tm', '+ Transferts de charges financières (TM)', SMU, series='=[CR_SYSCOHADA!TM]', total=True)
TF.line('c_to', '+ Produits HAO encaissables (TO)', SMU, series='=[CR_SYSCOHADA!TO]', total=True)
TF.line('c_rm', '− Frais financiers (RM)', SMU, series='=[CR_SYSCOHADA!RM]', total=True)
TF.line('c_rp', '− Charges HAO décaissables (RP)', SMU, series='=[CR_SYSCOHADA!RP]', total=True)
TF.line('c_rq', '− Participation des travailleurs (RQ)', SMU, series='=[CR_SYSCOHADA!RQ]', total=True)
TF.line('c_rs', '− Impôt sur le résultat (RS)', SMU, series='=[CR_SYSCOHADA!RS]', total=True)
TF.line('FA', 'Capacité d\'autofinancement globale (CAFG)', SMU, series='=SUM([c_ebe]:[c_rs])'.replace('[c_ebe]:[c_rs]', '[c_ebe]:[c_rs]'),
        code='FA', total=True, style='bold')
TF.sec('Flux de trésorerie provenant des activités opérationnelles')
TF.line('FB', '− Actif circulant HAO (variation)', SMU, series='=-1*([%s!BA]-[%s!BA|p])' % (B, B), code='FB', total=True)
TF.line('FC', '− Variation des stocks', SMU, series='=-1*([%s!BB]-[%s!BB|p])' % (B, B), code='FC', total=True)
TF.line('FD', '− Variation des créances', SMU, series='=-1*([%s!BG]-[%s!BG|p])' % (B, B), code='FD', total=True)
TF.line('FE', '+ Variation du passif circulant', SMU, series='=[%s!DP]-[%s!DP|p]' % (B, B), code='FE', total=True)
TF.line('ZB', 'Flux de trésorerie provenant des activités opérationnelles (somme FA à FE)', SMU, series='=[FA]+[FB]+[FC]+[FD]+[FE]',
        code='ZB', total=True, style='bold')
TF.sec('Flux de trésorerie provenant des activités d\'investissement')
for c in ['FF', 'FG', 'FH', 'FI', 'FJ']:
    a = agg(c)
    s = -1 if c in ('FF', 'FG', 'FH') else 1
    lab = ('− ' if s < 0 else '+ ') + PL[c]
    if a is None:
        TF.line(c, lab, SMU, series='=0', code=c, total=True, comment='Non modélisé dans le gabarit.')
    else:
        TF.line(c, lab, SMU, series='=-1*' + a if s < 0 else '=' + a, code=c, total=True)
TF.line('ZC', 'Flux de trésorerie provenant des activités d\'investissement (somme FF à FJ)', SMU, series='=[FF]+[FG]+[FH]+[FI]+[FJ]',
        code='ZC', total=True, style='bold')
TF.sec('Flux de trésorerie provenant du financement par les capitaux propres')
for c, s in [('FK', 1), ('FL', 1), ('FM', -1), ('FN', -1)]:
    a = agg(c)
    lab = ('− ' if s < 0 else '+ ') + PL[c]
    if a is None:
        TF.line(c, lab, SMU, series='=0', code=c, total=True, comment='Non modélisé dans le gabarit.')
    else:
        TF.line(c, lab, SMU, series='=-1*' + a if s < 0 else '=' + a, code=c, total=True)
TF.line('ZD', 'Flux de trésorerie provenant des capitaux propres (somme FK à FN)', SMU, series='=[FK]+[FL]+[FM]+[FN]', code='ZD', total=True, style='bold')
TF.sec('Flux de trésorerie provenant du financement par les capitaux étrangers')
for c, s in [('FO', 1), ('FP', 1), ('FQ', -1)]:
    a = agg(c)
    lab = ('− ' if s < 0 else '+ ') + PL[c]
    if a is None:
        TF.line(c, lab, SMU, series='=0', code=c, total=True, comment='Les entrées en location-acquisition sont sans effet de trésorerie.')
    else:
        body = a if len(sources(c)) == 1 else '(' + a + ')'
        TF.line(c, lab, SMU, series='=-1*' + body if s < 0 else '=' + body, code=c, total=True)
TF.line('ZE', 'Flux de trésorerie provenant des capitaux étrangers (somme FO à FQ)', SMU, series='=[FO]+[FP]+[FQ]', code='ZE', total=True, style='bold')
TF.line('ZF', 'Flux de trésorerie provenant des activités de financement (D + E)', SMU, series='=[ZD]+[ZE]', code='ZF', total=True, style='bold')
TF.line('ZG', 'VARIATION DE LA TRÉSORERIE NETTE DE LA PÉRIODE (B + C + F)', SMU, series='=[ZB]+[ZC]+[ZF]', code='ZG', total=True, style='bold')
TF.line('ZH', 'Trésorerie nette au 31 décembre (G + A)', SMU, series='=[ZG]+[ZA]', code='ZH', style='bold')
TF.line('ctl', 'Contrôle : trésorerie-actif − trésorerie-passif − ZH', SMU, series='=[%s!BT]-[%s!DT]-[ZH]' % (B, B))

# =====================================================================================
# 20 Ratios
# =====================================================================================
RA = Sheet(M, 'Ratios', 'Présentation', 'Ratios : soldes intermédiaires, rentabilité, structure, ratios bancaires')
RA.sec('Imports')
C_ = 'CR_SYSCOHADA'
RA.imp('days', 'Temps', 'days', 'const')
RA.imp('xb', C_, 'XB')
RA.imp('xc', C_, 'XC')
RA.imp('xd', C_, 'XD')
RA.imp('xe', C_, 'XE')
RA.imp('xi', C_, 'XI')
RA.imp('rs', C_, 'RS')
RA.imp('rl', C_, 'RL')
RA.imp('cp', B, 'CP')
RA.imp('capi', B, 'CA')
RA.imp('da', B, 'DA', 'series+J')
RA.imp('db', B, 'DB', 'series+J')
RA.imp('bt', B, 'BT', 'series+J')
RA.imp('dt', B, 'DT', 'series+J')
RA.imp('bb', B, 'BB')
RA.imp('bg', B, 'BG')
RA.imp('dp', B, 'DP')
RA.imp('fa', 'TFT_SYSCOHADA', 'FA')
RA.imp('zb', 'TFT_SYSCOHADA', 'ZB')
RA.imp('zc', 'TFT_SYSCOHADA', 'ZC')
RA.imp('fq', 'TFT_SYSCOHADA', 'FQ')
RA.imp('int', 'Cal_Financement', 'rm_debt')
RA.imp('cov', 'Inp_Financement', 'cov_dscr', 'const')
RA.imp('cpal', 'Inp_Général', 'cp_alert', 'const')
RA.sec('Soldes intermédiaires de gestion')
RA.line('g_ca', 'Croissance du chiffre d\'affaires', '%', series='=IF([xb|p]=0,0,[xb]/[xb|p]-1)', fmt='pct')
for k, lab, num in [('m_va', 'Valeur ajoutée / chiffre d\'affaires', 'xc'), ('m_ebe', 'EBE / chiffre d\'affaires', 'xd'),
                    ('m_re', 'Résultat d\'exploitation / chiffre d\'affaires', 'xe'), ('m_rn', 'Résultat net / chiffre d\'affaires', 'xi')]:
    RA.line(k, lab, '%', series='=IF([xb]=0,0,[%s]/[xb])' % num, fmt='pct')
RA.sec('Rentabilité et structure')
RA.line('roe', 'Rentabilité des capitaux propres (RN / CP)', '%', series='=IF([cp]<=0,0,[xi]/[cp])', fmt='pct')
RA.line('dn', 'Dette financière nette (DA + DB + DT − BT)', SMU, series='=[da]+[db]+[dt]-[bt]', opening='=[da|J]+[db|J]+[dt|J]-[bt|J]')
RA.line('gear', 'Endettement net / capitaux propres', 'x', series='=IF([cp]<=0,0,[dn]/[cp])', fmt='x')
RA.line('dn_ebe', 'Dette financière nette / EBE', 'x', series='=IF([xd]<=0,0,[dn]/[xd])', fmt='x')
RA.line('bfr_j', 'BFR (stocks + créances − passif circulant) en jours de CA', 'jours',
        series='=IF([xb]=0,0,([bb]+[bg]-[dp])/[xb]*[days|E])', fmt='days')
RA.line('capex_dot', 'Investissements / dotations aux amortissements', 'x', series='=IF([rl]=0,0,[zc]/[rl])', fmt='x')
RA.line('etr', 'Taux effectif d\'impôt (RS / résultat avant impôt)', '%', series='=IF([xi]-[rs]<=0,0,-1*[rs]/([xi]-[rs]))', fmt='pct')
RA.line('cp_cap', 'Capitaux propres / capital social', '%', series='=IF([capi]=0,0,[cp]/[capi])', fmt='pct')
RA.line('a_cp', 'Alerte : capitaux propres inférieurs au seuil (AUSCGIE)', 'drapeau',
        series='=([capi]>0)*([cp_cap]<[cpal|E])*1', fmt='flag', total=True)
RA.sec('Ratios bancaires')
RA.line('cfads', 'Flux disponible pour le service de la dette (ZB + intérêts des dettes financières)', SMU, series='=[zb]+[int]', total=True,
        comment='Définition retenue : hors investissements, supposés financés par ailleurs — à adapter à la documentation de crédit.')
RA.line('ds', 'Service de la dette (intérêts + remboursements DA et DB)', SMU, series='=[int]-[fq]', total=True)
RA.line('dscr', 'DSCR (flux disponible / service de la dette)', 'x', series='=IF([ds]>0,[cfads]/[ds],0)', fmt='x')
RA.line('a_dscr', 'Alerte : DSCR sous le covenant', 'drapeau', series='=([ds]>0)*([dscr]<[cov|E])*1', fmt='flag', total=True)

# =====================================================================================
# 21 Valorisation
# =====================================================================================
VA = Sheet(M, 'Valorisation', 'Présentation', 'Valorisation : DCF par facteurs d\'actualisation explicites, TRI')
VA.sec('Imports')
VA.imp('counter', 'Temps', 'counter')
VA.imp('f_last', 'Temps', 'f_last')
VA.imp('f_fc', 'Temps', 'f_fc')
VA.imp('wacc', 'Inp_Général', 'wacc', 'const')
VA.imp('g', 'Inp_Général', 'g', 'const')
VA.imp('is', 'Inp_Général', 'is', 'const')
VA.imp('irvm', 'Inp_Général', 'irvm', 'const')
VA.imp('xe', C_, 'XE')
VA.imp('rl', C_, 'RL')
VA.imp('tj', C_, 'TJ')
TFn = 'TFT_SYSCOHADA'
VA.imp('fb', TFn, 'FB')
VA.imp('fc', TFn, 'FC')
VA.imp('fd', TFn, 'FD')
VA.imp('fe', TFn, 'FE')
VA.imp('zc', TFn, 'ZC')
VA.imp('fk', TFn, 'FK')
VA.imp('fn', TFn, 'FN')
VA.imp('dn', 'Ratios', 'dn', 'series+J')
VA.sec('Flux de trésorerie disponible pour l\'entreprise (FTDE)')
VA.line('nopat', 'Résultat d\'exploitation après impôt normatif', SMU, series='=[xe]*(1-[is|E])', total=True)
VA.line('fcff', 'FTDE = résultat d\'exploitation après impôt − RL − TJ + variation du BFR + ZC', SMU,
        series='=([nopat]-[rl]-[tj]+[fb]+[fc]+[fd]+[fe]+[zc])*[f_fc]', total=True)
VA.line('df', 'Facteur d\'actualisation (fin d\'exercice)', 'facteur', series='=1/(1+[wacc|E])^[counter]', fmt='x')
VA.line('pv', 'FTDE actualisés', SMU, series='=[fcff]*[df]', total=True)
VA.line('tv', 'Valeur terminale (Gordon-Shapiro, dernier exercice actif)', SMU,
        series='=IF([wacc|E]>[g|E],[fcff]*(1+[g|E])/([wacc|E]-[g|E]),0)*[f_last]', total=True)
VA.line('pvtv', 'Valeur terminale actualisée', SMU, series='=[tv]*[df]', total=True)
VA.sec('Synthèse')
VA.line('ev', 'Valeur d\'entreprise', SMU, const='=[pv|G]+[pvtv|G]')
VA.line('dn0', 'Dette financière nette d\'ouverture', SMU, const='=[dn|J]')
VA.line('eqv', 'Valeur des fonds propres', SMU, const='=[ev|E]-[dn0|E]')
VA.line('tvw', 'Poids de la valeur terminale dans la valeur d\'entreprise', '%', const='=IF([ev|E]=0,0,[pvtv|G]/[ev|E])', fmt='pct')
VA.line('irr_p_fl', 'Flux pour le TRI projet (FTDE + valeur terminale)', SMU, series='=[fcff]+[tv]', total=True)
VA.line('irr_p', 'TRI projet', '%', const='=IFERROR(IRR([irr_p_fl|RK]),"n.d.")', fmt='pct',
        comment='« n.d. » si la série ne change pas de signe (exception documentée dans Journal).')
VA.line('irr_e_fl', 'Flux pour le TRI actionnaire (−apports + dividendes nets + valeur des fonds propres finale)', SMU,
        series='=-1*[fk]-[fn]*(1-[irvm|E])+([tv]-[dn])*[f_last]', total=True)
VA.line('irr_e', 'TRI actionnaire', '%', const='=IFERROR(IRR([irr_e_fl|RK]),"n.d.")', fmt='pct')

# =====================================================================================
# Mapping (Contrôle)
# =====================================================================================
MP = Sheet(M, 'Mapping', 'Contrôle', 'Contrôle de couverture du mapping : postes de flux du CR et du TFT', timed=False)
MP.r = 9
FLOWCODES = [c for c, s in CR_LINES if s is not None] + ['FF', 'FG', 'FH', 'FI', 'FJ', 'FK', 'FL', 'FM', 'FN', 'FO', 'FP', 'FQ']
TFT_SIGN = {'FF': -1, 'FG': -1, 'FH': -1, 'FI': 1, 'FJ': 1, 'FK': 1, 'FL': 1, 'FM': -1, 'FN': -1, 'FO': 1, 'FP': 1, 'FQ': -1}
MAPROWS = {}
for c in FLOWCODES:
    MAPROWS[c] = MP.r
    MP.r += 1

# =====================================================================================
# Checks (Contrôle)
# =====================================================================================
CK = Sheet(M, 'Checks', 'Contrôle', 'Contrôles d\'intégrité et alertes')
CK.sec('Synthèse')
CK.line('master', 'CONTRÔLE MAÎTRE : somme des écarts bloquants hors tolérance (0 = OK)', SMU, const=None, style='bold')
CK.line('alerts', 'ALERTES MÉTIER : nombre de périodes en alerte (non bloquant)', 'n°', const=None, style='bold', fmt='int')
CHECKS = []   # (key, tol)
ALERTS = []


def chk(key, label, series=None, opening=None, tol=0.001, unit=SMU, j=True):
    CK.line(key, label, unit, series=series, opening=opening, fmt='num')
    CHECKS.append((key, tol, j))


CK.sec('A. Équilibres')
chk('c_bal', 'Équilibre du bilan : total actif (BZ) − total passif (DZ)', series='=[%s!BZ]-[%s!DZ]' % (B, B), opening='=[%s!BZ|J]-[%s!DZ|J]' % (B, B))
chk('c_cash', 'Trésorerie : ZH du TFT − (BT − DT) du bilan', series='=[TFT_SYSCOHADA!ZH]-([%s!BT]-[%s!DT])' % (B, B), j=False)
chk('c_res', 'Résultat : XI du CR − CJ du bilan', series='=[CR_SYSCOHADA!XI]-[%s!CJ]' % B, j=False)
chk('c_rn', 'Résultat calculé (Cal_Impôts) − XI du CR', series='=[Cal_Impôts!rn]-[CR_SYSCOHADA!XI]', j=False)
chk('c_cafg', 'CAFG calculée (Cal_Affectation) − FA du TFT', series='=[Cal_Affectation!cafg]-[TFT_SYSCOHADA!FA]', j=False)
CK.sec('B. Historique')
chk('c_hbal', 'Balance d\'ouverture équilibrée : total actif − total passif', opening='=[Inp_Historique!h_BZ|J]-[Inp_Historique!h_DZ|J]')
for gk in GROUPS:
    chk('c_h_' + gk, 'Bilan d\'ouverture modélisé − dernier bilan réel : %s (%s)' % (GLAB[gk], gk),
        opening='=[%s!%s|J]-[Inp_Historique!hg_%s|J]' % (B, gk, gk))
CK.sec('C. Mapping')
chk('c_unm', 'Lignes de balance avec solde et sans poste', opening='=[Inp_Historique!h_unmapped|J]', tol=0, unit='n°')
chk('c_badh', 'Lignes de balance avec un poste inconnu', opening='=[Inp_Historique!h_badcode|J]', tol=0, unit='n°')
for sn in CALC:
    chk('c_code_' + sn, 'Codes de poste inconnus dans %s' % sn,
        opening='=SUMPRODUCT((%s!$H$9:$H$400<>"")*(COUNTIF(%s,%s!$H$9:$H$400)=0))' % (q(sn), CODE_RANGE, q(sn)), tol=0, unit='n°')
chk('c_cov', 'Couverture du mapping des flux (onglet Mapping) : somme des écarts absolus',
    opening='=SUMPRODUCT(ABS(%s!$E$%d:$E$%d))' % (q('Mapping'), min(MAPROWS.values()), max(MAPROWS.values())))
CK.sec('D. Dettes')
for i in range(1, ND + 1):
    chk('c_d%dneg' % i, 'Tranche %d : encours négatif' % i, series='=MIN(0,[Cal_Financement!d%d_bal])' % i, j=False)
    chk('c_d%dmat' % i, 'Tranche %d : encours restant après la dernière échéance' % i, series='=[Cal_Financement!d%d_after]' % i, j=False)
chk('c_dbneg', 'Location-acquisition : encours négatif', series='=MIN(0,[Cal_Financement!ln_bal])+MIN(0,[Cal_Financement!le_bal])', j=False)
CK.sec('E. Ouverture des soldes (corkscrews) : solde OUV − clôture précédente')
for (sn, ok, ck_, lab) in M.corks:
    chk('c_ouv_%s_%s' % (sn, ok), lab, series='=[%s!%s]-[%s!%s|p]' % (sn, ok, sn, ck_), tol=0, j=False)
CK.sec('F. Alertes métier (non bloquantes)')
for key, lab, ser in [('a_od', 'Découvert utilisé (trésorerie nette négative)', '=([Cal_Affectation!dr]>0)*1'),
                      ('a_dscr', 'DSCR sous le covenant', '=[Ratios!a_dscr]'),
                      ('a_cp', 'Capitaux propres inférieurs à la moitié du capital social', '=[Ratios!a_cp]'),
                      ('a_imf', 'Impôt minimum appliqué (information)', '=[Cal_Impôts!f_imf]'),
                      ('a_cl', 'Subventions d\'investissement : solde négatif', '=([Cal_Financement!cln_bal]<0)*1'),
                      ('a_dfin', 'Dettes financières restant dues à la fin de l\'horizon (information)', '=(([Bilan_SYSCOHADA!DA]+[Bilan_SYSCOHADA!DB])>0.001)*[Temps!f_last]')]:
    CK.line(key, lab, 'drapeau', series=ser, fmt='flag', total=True)
    ALERTS.append(key)
CK.line('a_tv', 'Valorisation : CMPC inférieur ou égal au taux de croissance à l\'infini', 'drapeau',
        const='=([Inp_Général!wacc|E]<=[Inp_Général!g|E])*([Inp_Général!wacc|E]>0)', fmt='flag')
ALERTS.append('a_tv')

JR = Sheet(M, 'Journal', 'Contrôle', 'Journal : versions, limites, exceptions FAST, points en suspens', timed=False)

# =====================================================================================
# Écriture
# =====================================================================================
wb = Workbook()
wb.remove(wb.active)
thin = Side(style='thin', color='BFBFBF')
inputs_map = {}


def write_header(ws, s):
    ws['A1'] = s.title
    ws['A1'].font = Font(bold=True, size=14, color='1F3864')
    ws['A2'] = 'Famille FAST : %s · Unité monétaire standard : %s (sauf mention contraire)' % (s.family, SMU)
    ws['A2'].font = Font(italic=True, color='595959')
    if s.name != 'Checks' or True:
        ws['D3'] = 'Contrôle maître (0 = OK)'
        ws['E3'] = M.resolve(s.name, '=[Checks!master|E]', 'E')
        ws['F3'] = 'Alertes'
        ws['G3'] = M.resolve(s.name, '=[Checks!alerts|E]', 'E')
        for a in ('D3', 'F3'):
            ws[a].font = FONT_B
        ws['E3'].number_format = FMT['num']
        ws.conditional_formatting.add('E3', CellIsRule(operator='notEqual', formula=['0'], fill=PatternFill('solid', fgColor='FF9999')))
        ws.conditional_formatting.add('E3', CellIsRule(operator='equal', formula=['0'], fill=PatternFill('solid', fgColor='C6EFCE')))
        ws.conditional_formatting.add('G3', CellIsRule(operator='greaterThan', formula=['0'], fill=PatternFill('solid', fgColor='FFEB9C')))
    if s.timed:
        labs = [(4, 'Date de fin de période', 'end', FMT['date']), (5, 'Drapeau : exercice prévisionnel actif', 'f_fc', '0'),
                (6, 'Compteur de périodes', 'counter', '0')]
        for r, lab, key, nf in labs:
            ws.cell(r, 4, lab).font = Font(italic=True)
            cols = ['J'] + TCOLS
            for col in cols:
                if s.name == 'Temps':
                    v = '=%s%d' % (col, T.rows[key])
                else:
                    v = '=%s!%s$%d' % (q('Temps'), col, T.rows[key])
                if col == 'J' and key == 'f_fc':
                    continue
                c = ws['%s%d' % (col, r)]
                c.value = v
                c.number_format = nf
        heads = {'A': 'Section', 'D': 'Libellé', 'E': 'Constante', 'F': 'Unité', 'G': 'Total', 'H': 'Réf. SYSCOHADA',
                 'I': 'Commentaire / source', 'J': 'Ouverture'}
        for col, v in heads.items():
            ws['%s7' % col] = v
        for col in TCOLS:
            ws['%s7' % col] = ('=%s%d' % (col, T.rows['year'])) if s.name == 'Temps' else '=%s!%s$%d' % (q('Temps'), col, T.rows['year'])
            ws['%s7' % col].number_format = '0'
        for col in ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] + TCOLS:
            ws['%s7' % col].font = FONT_H
            ws['%s7' % col].fill = F_HD
        ws.freeze_panes = 'K8'
        widths = {'A': 3, 'B': 3, 'C': 3, 'D': 62, 'E': 13, 'F': 14, 'G': 12, 'H': 9, 'I': 46, 'J': 12}
        for k, v in widths.items():
            ws.column_dimensions[k].width = v
        for col in TCOLS:
            ws.column_dimensions[col].width = 11


def write_lines(ws, s):
    for (r, col, text, kind) in s.texts:
        c = ws['%s%d' % (col, r)]
        c.value = text
        if kind == 'sec':
            c.font = Font(bold=True, color='1F3864', size=11)
            for cc in ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] + (TCOLS if s.timed else []):
                ws['%s%d' % (cc, r)].fill = F_SEC
        elif kind == 'sub':
            c.font = Font(bold=True, italic=True)
        else:
            c.font = Font(italic=True, color='595959')
    for ln in s.lines:
        r = ln.row
        ws['D%d' % r] = ln.label
        ws['F%d' % r] = ln.unit
        if ln.comment:
            ws['I%d' % r] = ln.comment
            ws['I%d' % r].alignment = Alignment(wrap_text=False)
        if ln.code is not None:
            ws['H%d' % r] = M.resolve(s.name, ln.code, 'H')
        nf = FMT.get(ln.fmt, FMT['num'])
        # constante
        if ln.inp == 'const':
            c = ws['E%d' % r]
            c.value = ln.const
            c.fill = F_IN
            c.number_format = nf
            inputs_map.setdefault(s.name, {})[ln.key] = {'row': r, 'kind': 'const'}
            if ln.valid:
                dv = DataValidation(type='list', formula1=ln.valid, allow_blank=True)
                ws.add_data_validation(dv)
                dv.add('E%d' % r)
        elif ln.inp == 'scen':
            ws['E%d' % r] = M.resolve(s.name, ln.const.replace('{r}', str(r)), 'E')
            ws['E%d' % r].number_format = nf
            for col in ['K', 'L', 'M']:
                ws['%s%d' % (col, r)].fill = F_IN
                ws['%s%d' % (col, r)].number_format = nf
            inputs_map.setdefault(s.name, {})[ln.key] = {'row': r, 'kind': 'scen'}
        elif ln.const is not None:
            ws['E%d' % r] = M.resolve(s.name, ln.const, 'E')
            ws['E%d' % r].number_format = nf
        # série
        if ln.inp == 'series':
            for col in TCOLS:
                ws['%s%d' % (col, r)].fill = F_IN
                ws['%s%d' % (col, r)].number_format = nf
            inputs_map.setdefault(s.name, {})[ln.key] = {'row': r, 'kind': 'series'}
        elif ln.inp == 'bal':
            for col in ['E', 'H', 'J']:
                ws['%s%d' % (col, r)].fill = F_IN
            ws['J%d' % r].number_format = nf
            ws['E%d' % r].number_format = '@'
            inputs_map.setdefault(s.name, {})[ln.key] = {'row': r, 'kind': 'bal'}
            if True:
                pass
        elif ln.series is not None:
            for col in TCOLS:
                c = ws['%s%d' % (col, r)]
                c.value = M.resolve(s.name, ln.series.replace('{r}', str(r)).replace('{c}', col), col)
                c.number_format = nf
                if ln.cf:
                    c.fill = F_CF
        if ln.opening is not None:
            c = ws['J%d' % r]
            c.value = M.resolve(s.name, ln.opening.replace('{r}', str(r)).replace('{c}', 'J'), 'J') if isinstance(ln.opening, str) else ln.opening
            c.number_format = nf
        if ln.total and s.timed and ln.inp != 'series':
            ws['G%d' % r] = '=SUM(K%d:T%d)' % (r, r)
            ws['G%d' % r].number_format = nf
        elif ln.total and ln.inp == 'series':
            ws['G%d' % r] = '=SUM(K%d:T%d)' % (r, r)
            ws['G%d' % r].number_format = nf
        if ln.style == 'imp':
            for col in ['D', 'E', 'J'] + TCOLS:
                ws['%s%d' % (col, r)].font = FONT_IMP
        if ln.style == 'bold':
            for col in ['D', 'E', 'G', 'H', 'J'] + TCOLS:
                ws['%s%d' % (col, r)].font = FONT_B
                ws['%s%d' % (col, r)].border = Border(top=thin)


# résolution préalable de toutes les formules pour connaître les exports
for name in M.order:
    s = M.sheets[name]
    for ln in s.lines:
        for t in (ln.series, ln.opening, ln.code):
            if isinstance(t, str):
                M.resolve(name, t.replace('{r}', str(ln.row)).replace('{c}', 'K'), 'K')
        if isinstance(ln.const, str):
            M.resolve(name, ln.const.replace('{r}', str(ln.row)), 'E')

for name in M.order:
    s = M.sheets[name]
    ws = wb.create_sheet(name)
    ws.sheet_view.showGridLines = False
    if s.timed:
        write_header(ws, s)
    else:
        ws['A1'] = s.title
        ws['A1'].font = Font(bold=True, size=14, color='1F3864')
        ws['A2'] = 'Famille FAST : %s · Unité monétaire standard : %s' % (s.family, SMU)
        ws['A2'].font = Font(italic=True, color='595959')
        ws['D3'] = 'Contrôle maître (0 = OK)'
        ws['D3'].font = FONT_B
        ws['E3'] = M.resolve(name, '=[Checks!master|E]', 'E')
        ws['F3'] = 'Alertes'
        ws['F3'].font = FONT_B
        ws['G3'] = M.resolve(name, '=[Checks!alerts|E]', 'E')
        ws.conditional_formatting.add('E3', CellIsRule(operator='notEqual', formula=['0'], fill=PatternFill('solid', fgColor='FF9999')))
        ws.conditional_formatting.add('E3', CellIsRule(operator='equal', formula=['0'], fill=PatternFill('solid', fgColor='C6EFCE')))
        for k, v in {'A': 3, 'B': 3, 'C': 3, 'D': 62, 'E': 14, 'F': 14, 'G': 12, 'H': 9, 'I': 60}.items():
            ws.column_dimensions[k].width = v
    write_lines(ws, s)
    # exports en rouge
    for ln in s.lines:
        if (name, ln.row) in M.exported and ln.style != 'imp':
            ws['D%d' % ln.row].font = FONT_EXP
        if ln.code is not None and name in CALC:
            ws['D%d' % ln.row].font = FONT_EXP
            ws['H%d' % ln.row].font = FONT_EXP

# ---- Scénarios : en-têtes
ws = wb['Scénarios']
for col, v in {'D': 'Paramètre', 'E': 'Valeur active', 'F': 'Unité', 'I': 'Commentaire', 'K': '1 Base', 'L': '2 Bas', 'M': '3 Haut'}.items():
    ws['%s8' % col] = v
    ws['%s8' % col].font = FONT_H
    ws['%s8' % col].fill = F_HD
for col in 'KLM':
    ws.column_dimensions[col].width = 11
ws.freeze_panes = 'E9'

# ---- Inp_Historique : colonnes de la balance
ws = wb['Inp_Historique']
for ln in H.lines:
    if ln.inp == 'bal':
        ws['D%d' % ln.row] = None
        ws['D%d' % ln.row].fill = F_IN
ws['E8'] = 'N° de compte'
ws['D8'] = 'Libellé du compte'
ws['H8'] = 'Poste'
ws['J8'] = 'Solde (D +, C −)'
for a in ('D8', 'E8', 'H8', 'J8'):
    ws[a].font = FONT_B
dvp = DataValidation(type='list', formula1='=%s' % CODE_RANGE.replace("'", "'"), allow_blank=True)
ws.add_data_validation(dvp)
dvp.add('H%d:H%d' % (bal_first, bal_last))

# ---- Mapping
ws = wb['Mapping']
heads = {'D': 'Poste', 'E': 'Écart', 'F': 'Unité', 'H': 'Code', 'I': 'État', 'J': 'Signe de présentation'}
for i, sn in enumerate(CALC):
    heads[chr(ord('K') + i)] = sn
heads['R'] = 'Total des calculs'
heads['S'] = 'Total de l\'état × signe'
for col, v in heads.items():
    ws['%s8' % col] = v
    ws['%s8' % col].font = FONT_H
    ws['%s8' % col].fill = F_HD
    ws['%s8' % col].alignment = WR
ws.note = None
ws['A4'] = 'Pour chaque poste de flux : somme des lignes codées de tous les onglets de calcul (colonne G) − montant de l\'état. Tout écart signale une ligne codée non reprise par l\'état.'
ws['A4'].font = Font(italic=True, color='595959')
for c, r in MAPROWS.items():
    ws['D%d' % r] = PL[c]
    ws['H%d' % r] = c
    ws['F%d' % r] = SMU
    st = 'CR_SYSCOHADA' if c in CR_SIGN else 'TFT_SYSCOHADA'
    ws['I%d' % r] = 'CR' if c in CR_SIGN else 'TFT'
    sg = CR_SIGN.get(c, TFT_SIGN.get(c))
    ws['J%d' % r] = sg
    for i, sn in enumerate(CALC):
        col = chr(ord('K') + i)
        ws['%s%d' % (col, r)] = "=SUMIF(%s!$H:$H,$H%d,%s!$G:$G)" % (q(sn), r, q(sn))
        ws['%s%d' % (col, r)].number_format = FMT['num']
    ws['R%d' % r] = '=SUM(K%d:Q%d)' % (r, r)
    ws['S%d' % r] = '=J%d*%s!$G$%d' % (r, q(st), M.sheets[st].rows[c])
    ws['E%d' % r] = '=R%d-S%d' % (r, r)
    for col in 'ERS':
        ws['%s%d' % (col, r)].number_format = FMT['num']
for i in range(len(CALC) + 2):
    ws.column_dimensions[chr(ord('K') + i)].width = 14
ws.column_dimensions['J'].width = 10
ws.freeze_panes = 'E9'

# ---- Checks : colonne E = somme des valeurs absolues, maître, alertes
ws = wb['Checks']
ws['E8'] = 'Écart absolu cumulé'
ws['E8'].font = FONT_B
ws['F8'] = 'Tolérance'
ws['F8'].font = FONT_B
for key, tol, j in CHECKS:
    r = CK.rows[key]
    rng = ('J%d:T%d' if j else 'K%d:T%d') % (r, r)
    ws['E%d' % r] = '=IF(SUMPRODUCT(ABS(%s))>$F$%d,SUMPRODUCT(ABS(%s)),0)' % (rng, r, rng)
    ws['E%d' % r].number_format = FMT['num']
    ws['F%d' % r] = tol
    ws.conditional_formatting.add('E%d' % r, CellIsRule(operator='notEqual', formula=['0'], fill=PatternFill('solid', fgColor='FF9999')))
for key in ALERTS:
    r = CK.rows[key]
    if key != 'a_tv':
        ws['E%d' % r] = '=SUM(K%d:T%d)' % (r, r)
    ws.conditional_formatting.add('E%d' % r, CellIsRule(operator='greaterThan', formula=['0'], fill=PatternFill('solid', fgColor='FFEB9C')))
rm_ = CK.rows['master']
ws['E%d' % rm_] = '=SUM(' + ','.join('E%d' % CK.rows[k] for k, t, j in CHECKS) + ')'
ws['E%d' % rm_].number_format = FMT['num']
ra_ = CK.rows['alerts']
ws['E%d' % ra_] = '=SUM(' + ','.join('E%d' % CK.rows[k] for k in ALERTS) + ')'
for a in (rm_, ra_):
    ws.conditional_formatting.add('E%d' % a, CellIsRule(operator='notEqual', formula=['0'], fill=PatternFill('solid', fgColor='FF9999')))
ws['F%d' % rm_] = None
ws['I%d' % rm_] = 'Remonté en en-tête (cellule E3) de chaque feuille.'

# ---- Tableau de bord
ws = wb['Tableau_de_bord']
r = TDB.rows['sel']
ws['A4'] = 'Pilotage'
ws['A4'].font = Font(bold=True, color='1F3864')
KPI = [
    ('Statut des contrôles', '=IF(%s!$E$%d=0,"OK","ERREUR — voir Checks")' % (q('Checks'), rm_), 'texte', '@'),
    ('Nombre d\'alertes métier', '=%s!$E$%d' % (q('Checks'), ra_), 'n°', '0'),
    ('Chiffre d\'affaires cumulé', '=%s!$G$%d' % (q(C_), CR.rows['XB']), SMU, FMT['num']),
    ('EBE cumulé', '=%s!$G$%d' % (q(C_), CR.rows['XD']), SMU, FMT['num']),
    ('Marge d\'EBE moyenne', '=IF(%s!$G$%d=0,0,%s!$G$%d/%s!$G$%d)' % (q(C_), CR.rows['XB'], q(C_), CR.rows['XD'], q(C_), CR.rows['XB']), '%', FMT['pct']),
    ('Résultat net cumulé', '=%s!$G$%d' % (q(C_), CR.rows['XI']), SMU, FMT['num']),
    ('CAFG cumulée', '=%s!$G$%d' % (q('TFT_SYSCOHADA'), TF.rows['FA']), SMU, FMT['num']),
    ('Investissements cumulés', '=-1*%s!$G$%d' % (q('TFT_SYSCOHADA'), TF.rows['ZC']), SMU, FMT['num']),
    ('Dette financière nette maximale', '=MAX(%s!$K$%d:$T$%d)' % (q('Ratios'), RA.rows['dn'], RA.rows['dn']), SMU, FMT['num']),
    ('Trésorerie nette minimale', '=MIN(%s!$K$%d:$T$%d)' % (q('TFT_SYSCOHADA'), TF.rows['ZH'], TF.rows['ZH']), SMU, FMT['num']),
    ('DSCR minimum (périodes avec service de la dette)', '=_xlfn.MINIFS(%s!$K$%d:$T$%d,%s!$K$%d:$T$%d,">0")' % (q('Ratios'), RA.rows['dscr'], RA.rows['dscr'], q('Ratios'), RA.rows['ds'], RA.rows['ds']), 'x', FMT['x']),
    ('Valeur d\'entreprise', '=%s!$E$%d' % (q('Valorisation'), VA.rows['ev']), SMU, FMT['num']),
    ('Valeur des fonds propres', '=%s!$E$%d' % (q('Valorisation'), VA.rows['eqv']), SMU, FMT['num']),
    ('TRI projet', '=%s!$E$%d' % (q('Valorisation'), VA.rows['irr_p']), '%', FMT['pct']),
    ('TRI actionnaire', '=%s!$E$%d' % (q('Valorisation'), VA.rows['irr_e']), '%', FMT['pct']),
]
ws['A8'] = 'Indicateurs clés (scénario actif)'
ws['A8'].font = Font(bold=True, color='1F3864')
for i, (lab, f, u, nf) in enumerate(KPI):
    rr = 9 + i
    ws['D%d' % rr] = lab
    ws['E%d' % rr] = f
    ws['E%d' % rr].number_format = nf
    ws['F%d' % rr] = u
    ws['E%d' % rr].font = FONT_IMP
ws['E9'].font = FONT_B
# graphiques
def add_chart(kind, title, series_refs, anchor, ytitle):
    ch = BarChart() if kind == 'bar' else LineChart()
    ch.title = title
    ch.y_axis.title = ytitle
    ch.height, ch.width = 7.5, 16
    for sname, row, lab in series_refs:
        data = Reference(wb[sname], min_col=11, max_col=20, min_row=row, max_row=row)
        ch.add_data(data, from_rows=True, titles_from_data=False)
        ch.series[-1].tx = None
        from openpyxl.chart.series import SeriesLabel
        ch.series[-1].tx = SeriesLabel(v=lab)
    cats = Reference(wb[C_], min_col=11, max_col=20, min_row=7, max_row=7)
    ch.set_categories(cats)
    ws.add_chart(ch, anchor)
add_chart('bar', 'Chiffre d\'affaires et EBE', [(C_, CR.rows['XB'], 'Chiffre d\'affaires (XB)'), (C_, CR.rows['XD'], 'EBE (XD)')], 'H4', SMU)
add_chart('line', 'Résultat net et CAFG', [(C_, CR.rows['XI'], 'Résultat net (XI)'), ('TFT_SYSCOHADA', TF.rows['FA'], 'CAFG (FA)')], 'H20', SMU)
add_chart('line', 'Trésorerie nette et dette financière nette', [('TFT_SYSCOHADA', TF.rows['ZH'], 'Trésorerie nette (ZH)'), ('Ratios', RA.rows['dn'], 'Dette financière nette')], 'R4', SMU)
add_chart('line', 'DSCR', [('Ratios', RA.rows['dscr'], 'DSCR')], 'R20', 'x')

# ---- Couverture
ws = wb['Couverture']
COV = [('Projet / entité', '=IF(%s!$E$%d="","[à renseigner dans Inp_Général]",%s!$E$%d)' % (q('Inp_Général'), G.rows['name'], q('Inp_Général'), G.rows['name'])),
       ('Pays', '=IF(%s!$E$%d="","[à renseigner]",%s!$E$%d)' % (q('Inp_Général'), G.rows['country'], q('Inp_Général'), G.rows['country'])),
       ('Version', 'v0.1 — modèle vierge'), ('Date', '03/12/2026'), ('Auteur', '[à renseigner]'),
       ('Unité monétaire standard', '=%s!$E$%d' % (q('Inp_Général'), G.rows['unit'])),
       ('Système comptable', '=%s!$E$%d' % (q('Inp_Général'), G.rows['system'])),
       ('Référentiels', 'SYSCOHADA révisé et AUDCIF (2017) pour le fond ; FAST Standard 02d (février 2022) pour la forme.'),
       ('Scénario actif', '=INDEX({"Base","Bas","Haut"},1,%s!$E$%d)' % (q('Tableau_de_bord'), TDB.rows['sel'])),
       ('Statut des contrôles', '=IF(%s!$E$%d=0,"OK — tous les contrôles à zéro","ERREUR — voir l\'onglet Checks")' % (q('Checks'), rm_)),
       ('Alertes métier', '=%s!$E$%d' % (q('Checks'), ra_))]
for i, (k, v) in enumerate(COV):
    ws['D%d' % (5 + i)] = k
    ws['D%d' % (5 + i)].font = FONT_B
    ws['E%d' % (5 + i)] = v
ws.column_dimensions['E'].width = 90
for a in ('E7', 'E8', 'E9'):
    ws[a].fill = F_IN

# ---- Sommaire
ws = wb['Sommaire']
DESC = {
 'Couverture': 'Projet, version, date, auteur, unité, statut des contrôles',
 'Sommaire': 'Table des matières, flux du modèle, légende',
 'Tableau_de_bord': 'Sélecteur de scénario, indicateurs clés, graphiques',
 'Temps': 'Dates, compteurs, drapeaux (construction, exploitation, horizon), facteurs d\'indexation',
 'Inp_Général': 'Identification, fiscalité par pays, AUSCGIE, trésorerie, valorisation, table des postes',
 'Inp_Secteur': 'Module sectoriel : activités, charges de structure, HAO, BFR, investissements par composant',
 'Inp_Financement': 'Capital, tranches de dette, location-acquisition, subventions, dividendes, covenant',
 'Inp_Historique': 'Balance du dernier exercice clos, correspondance compte → poste, bilan d\'ouverture',
 'Scénarios': 'Jeux d\'hypothèses base / bas / haut, sélection par INDEX',
 'Cal_Activité': 'Volumes, prix, chiffre d\'affaires, achats consommés',
 'Cal_Charges': 'Charges externes, impôts et taxes, personnel, autres produits, HAO',
 'Cal_Invest': 'Investissements par composant, amortissements, location-acquisition (actif), reprises de subventions',
 'Cal_BFR': 'Stocks, achats et variation de stocks, créances, dettes d\'exploitation, postes constants',
 'Cal_Financement': 'Capital, dettes et intérêts, location-acquisition (dette), subventions, intérêts de trésorerie',
 'Cal_Impôts': 'Résultat fiscal, déficits reportables, impôt minimum, participation, dette d\'impôt',
 'Cal_Affectation': 'Réserve légale, dividendes, report à nouveau, trésorerie et découvert',
 'CR_SYSCOHADA': 'Compte de résultat TA à XI',
 'Bilan_SYSCOHADA': 'Bilan AD à DZ (ouverture et clôtures)',
 'TFT_SYSCOHADA': 'Tableau des flux de trésorerie ZA à ZH, CAFG',
 'Ratios': 'SIG, rentabilité, structure, ratios bancaires',
 'Valorisation': 'DCF par facteurs d\'actualisation, valeur terminale, TRI',
 'Mapping': 'Contrôle de couverture des postes de flux',
 'Checks': 'Contrôles d\'intégrité et alertes, contrôle maître',
 'Journal': 'Versions, limites, exceptions FAST, rappel fiscal, points en suspens',
}
ws['A4'] = '1. Table des matières (ordre de calcul de gauche à droite ; pilotage regroupé en tête, FAST 1.02-01)'
ws['A4'].font = Font(bold=True, color='1F3864')
rr = 5
for name in M.order:
    s = M.sheets[name]
    ws['C%d' % rr] = s.family
    ws['D%d' % rr] = name
    ws['D%d' % rr].hyperlink = "#'%s'!A1" % name
    ws['D%d' % rr].font = Font(color='0563C1', underline='single')
    ws['E%d' % rr] = DESC.get(name, '')
    rr += 1
ws.column_dimensions['C'].width = 14
ws.column_dimensions['D'].width = 22
ws.column_dimensions['E'].width = 110
rr += 1
ws['A%d' % rr] = '2. Flux du modèle'
ws['A%d' % rr].font = Font(bold=True, color='1F3864')
FLOW = ['Temps et inputs (Fondation) → Cal_Activité (CA, consommations) → Cal_Charges → Cal_Invest (actifs, dotations, reprises)',
        '→ Cal_BFR (stocks, achats, créances, dettes) → Cal_Financement (dettes, intérêts, capital, subventions)',
        '→ Cal_Impôts (résultat, déficits, impôt) → Cal_Affectation (réserve légale, dividendes, RAN, trésorerie, découvert)',
        '→ États SYSCOHADA : chaque ligne de calcul exportée porte son poste en colonne H ; les états agrègent par SOMME.SI.',
        '→ Ratios, Valorisation, Tableau de bord ; Mapping et Checks contrôlent l\'ensemble.',
        'Seul contre-flux entre onglets : les intérêts de trésorerie (Cal_Financement) lisent les soldes d\'ouverture calculés dans Cal_Affectation (cellules grisées).']
for f in FLOW:
    rr += 1
    ws['D%d' % rr] = f
rr += 2
ws['A%d' % rr] = '3. Légende'
ws['A%d' % rr].font = Font(bold=True, color='1F3864')
LEG = [('Input (à saisir)', F_IN, None), ('Solde OUV / contre-flux limité aux ouvertures', F_CF, None),
       ('Import (lien depuis un autre onglet)', None, FONT_IMP), ('Export (ligne lue par un autre onglet ou par un état)', None, FONT_EXP)]
for lab, fill, font in LEG:
    rr += 1
    ws['D%d' % rr] = lab
    if fill:
        ws['D%d' % rr].fill = fill
    if font:
        ws['D%d' % rr].font = font
rr += 2
ws['A%d' % rr] = '4. Abréviations'
ws['A%d' % rr].font = Font(bold=True, color='1F3864')
for ab in ['OUV : solde d\'ouverture · CAFG : capacité d\'autofinancement globale · EBE : excédent brut d\'exploitation',
           'HAO : hors activités ordinaires · BFR : besoin en fonds de roulement · RAN : report à nouveau · VNC : valeur nette comptable',
           'FTDE : flux de trésorerie disponible pour l\'entreprise · CMPC : coût moyen pondéré du capital · DSCR : ratio de couverture du service de la dette',
           'IMF : impôt minimum forfaitaire · IRVM : impôt sur le revenu des valeurs mobilières · AUSCGIE : Acte uniforme sur les sociétés commerciales et le GIE']:
    rr += 1
    ws['D%d' % rr] = ab

# ---- Journal
ws = wb['Journal']
JOURNAL = [
 ('1. Versions', None),
 ('v0.1 · 03/12/2026 · Modèle vierge généré : architecture, inputs, calculs, états, contrôles. Testé avec un jeu de données fictif (hors livrable) : contrôle maître à 0.', 'v'),
 ('2. Rappel fiscal', None),
 ('Les taux et règles fiscales (IS, impôt minimum, report des déficits, participation, IRVM) sont des inputs pays, vides par défaut. Les confirmer avec le Code général des impôts et la loi de finances en vigueur avant usage.', 'v'),
 ('3. Limites du modèle (FAST 2.06-02)', None),
 ('L1 · Périodicité annuelle sur 10 exercices ; pas de sous-périodes mensuelles ou trimestrielles pendant la construction.', 'v'),
 ('L2 · Cessions d\'immobilisations (TN, RO, FI, FJ), production stockée et immobilisée (TE, TF), transferts de charges (TI, TM), provisions et dépréciations (TL, RN, DC, DN, CM) : non modélisées. Les postes du bilan correspondants sont maintenus constants.', 'v'),
 ('L3 · Démantèlement et remise en état, coûts d\'emprunt incorporables, contrats pluri-exercices à l\'avancement, écarts de conversion (BU, DV), TVA : non modélisés. À ajouter en module selon le secteur.', 'v'),
 ('L4 · Amortissement linéaire par millésime, année pleine l\'année d\'entrée ; pas de prorata temporis.', 'v'),
 ('L5 · Location-acquisition : remboursement linéaire du principal à partir de l\'exercice suivant l\'entrée, intérêts sur encours moyen (approximation d\'un échéancier à annuités constantes).', 'v'),
 ('L6 · Intérêts des dettes sur encours moyen ; intérêts de trésorerie et de découvert sur soldes d\'ouverture : aucune circularité.', 'v'),
 ('L7 · Déficits fiscaux d\'ouverture traités comme nés à l\'ouverture pour leur péremption.', 'v'),
 ('L8 · Dividendes versés l\'exercice suivant, sur le bénéfice distribuable (résultat − réserve légale + report à nouveau), plafonnés par la trésorerie disponible au-delà du minimum. Les réserves libres (CG) ne sont pas distribuées.', 'v'),
 ('L9 · Trésorerie : titres de placement (BQ), valeurs à encaisser (BR) et crédits d\'escompte (DQ) d\'ouverture reclassés en BS et DR à partir du premier exercice.', 'v'),
 ('L10 · DSCR : flux disponible = ZB + intérêts des dettes financières, hors investissements. À adapter à la documentation de crédit.', 'v'),
 ('L11 · Prix et coûts unitaires saisis aux conditions de l\'année de base et indexés ; investissements saisis en montants courants.', 'v'),
 ('L12 · Pas de tableaux de sensibilité (tables de données Excel) : les sensibilités passent par l\'onglet Scénarios.', 'v'),
 ('4. Exceptions FAST motivées', None),
 ('E1 · FAST 1.01-02 (même structure de colonnes) : Scénarios, Mapping, Couverture, Sommaire, Tableau_de_bord et Journal n\'ont pas de série temporelle ; leurs colonnes ont un usage propre.', 'v'),
 ('E2 · FAST 1.02-01 (calcul de gauche à droite) : les intérêts de trésorerie (Cal_Financement) lisent les soldes d\'ouverture de Cal_Affectation ; contre-flux limité aux soldes d\'ouverture et grisé (FAST 2.01-06).', 'v'),
 ('E3 · Le découvert est calculé dans Cal_Affectation et non dans Cal_Financement, car il dépend de l\'impôt et des dividendes : cela évite un contre-flux sur des flux.', 'v'),
 ('E4 · FAST 3.03-11 : SIERREUR limité au TRI (IRR renvoie une erreur sans changement de signe des flux).', 'v'),
 ('E5 · FAST 3.03-04 : MINIFS (Excel 2019 ou 365) utilisé pour le DSCR minimum du tableau de bord.', 'v'),
 ('E6 · FAST 2.02-04 (ingrédients juste au-dessus) : les états SYSCOHADA agrègent par SOMME.SI sur la colonne H des onglets de calcul, comme le prévoit l\'architecture de mapping.', 'v'),
 ('E7 · Les états, Ratios et Valorisation lisent directement les onglets de calcul et le Bilan (imports bleus) ; pas d\'onglet d\'import dédié.', 'v'),
 ('5. Points en suspens', None),
 ('P1 · Cadrage à fixer avant de renseigner les inputs : réponses aux 10 questions en section 6.', 'v'),
 ('P2 · Renseigner et sourcer les paramètres fiscaux du pays (colonne I d\'Inp_Général).', 'v'),
]
rr = 4
for t, kind in JOURNAL:
    ws['A%d' % rr] = t if kind is None else None
    if kind is None:
        ws['A%d' % rr].font = Font(bold=True, color='1F3864')
    else:
        ws['D%d' % rr] = t
    rr += 1
# Section 6 : réponses au cadrage (écrites par l'outil web modele43 à l'export)
CADRAGE = [('finalite', '1. Finalité du modèle'), ('secteur', '2. Secteur et inducteurs d\'activité'), ('pays', '3. Pays (fiscalité, TVA)'),
           ('devise', '4. Devise et flux en devises'), ('horizon_txt', '5. Horizon et périodicité'), ('historique', '6. Historique disponible'),
           ('financement', '7. Structure de financement'), ('scenarios', '8. Scénarios et sensibilités'), ('indicateurs', '9. Indicateurs attendus'),
           ('contraintes', '10. Usage et contraintes')]
ws['A%d' % rr] = '6. Cadrage (réponses aux 10 questions du prompt maître)'
ws['A%d' % rr].font = Font(bold=True, color='1F3864')
rr += 1
inputs_map['Journal'] = {}
for k, lab in CADRAGE:
    ws['D%d' % rr] = lab + ' : à renseigner'
    ws['D%d' % rr].alignment = Alignment(wrap_text=True, vertical='top')
    inputs_map['Journal']['cad_' + k] = {'row': rr, 'kind': 'text', 'label': lab}
    rr += 1
ws.column_dimensions['D'].width = 160

for name in wb.sheetnames:
    wb[name].sheet_properties.tabColor = {'Contrôle': '7F7F7F', 'Présentation': '70AD47', 'Fondation': 'FFC000', 'Calculs': '4472C4'}[M.sheets[name].family]

wb.calculation.fullCalcOnLoad = True
wb.save(sys.argv[1])
json.dump({'inputs': inputs_map, 'rows': {n: M.sheets[n].rows for n in M.order}}, open(sys.argv[2], 'w'), ensure_ascii=False, indent=0)
print('OK', len(M.order), 'onglets ; corkscrews', len(M.corks), '; contrôles', len(CHECKS))
