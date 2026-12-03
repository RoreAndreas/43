"""Compare le moteur JavaScript au classeur Excel recalculé par LibreOffice.

Usage : python test_moteur.py gabarit.xlsx carte.json dossier_travail
Étapes : node remplit le gabarit avec le jeu de démonstration (3 scénarios + une variante en autres achats RE) et
exporte les résultats du moteur ; LibreOffice recalcule ; on compare ligne à
ligne le CR, le bilan, le TFT, les ratios, la valorisation et le contrôle maître.
"""
import json, os, subprocess, sys
import openpyxl

gab, carte_p, work = sys.argv[1:4]
ici = os.path.dirname(os.path.abspath(__file__))
subprocess.run(['node', os.path.join(ici, 'remplir_demo.cjs'), gab, carte_p, work], check=True)
carte = json.load(open(carte_p))
rows = carte['rows']
COLS = list(range(10, 21))  # J..T
ecarts, n = [], 0
for sel in (1, 2, 3, 4):
    x = os.path.join(work, 'demo%d.xlsx' % sel)
    subprocess.run(['soffice', '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', os.path.join(work, 'calc'), x],
                   check=True, capture_output=True, timeout=300)
    wb = openpyxl.load_workbook(os.path.join(work, 'calc', 'demo%d.xlsx' % sel), data_only=True)
    js = json.load(open(os.path.join(work, 'demo%d.json' % sel)))
    def cmp(sheet, key, arr, debut=0):
        global n
        r = rows[sheet][key]
        for i, col in enumerate(COLS):
            if i < debut:
                continue
            v = wb[sheet].cell(r, col).value
            v = 0 if v is None else v
            n += 1
            if not isinstance(v, (int, float)) or abs(v - arr[i]) > 1e-6 * max(1, abs(v)):
                ecarts.append((sel, sheet, key, i, v, arr[i]))
    for k, a in js['CR'].items():
        cmp('CR_SYSCOHADA', k, a, 1)
    for k, a in js['BI'].items():
        cmp('Bilan_SYSCOHADA', k, a, 0)
    for k, a in js['TF'].items():
        cmp('TFT_SYSCOHADA', k, a, 1)
    for k, a in js['RA'].items():
        cmp('Ratios', k, a, 0 if k == 'dn' else 1)
    va = wb['Valorisation']
    for k in ('ev', 'eqv', 'dn0', 'tvw', 'irr_p', 'irr_e'):
        v = va.cell(rows['Valorisation'][k], 5).value
        n += 1
        if abs((v or 0) - (js['VA'][k] or 0)) > 1e-6 * max(1, abs(v or 0)):
            ecarts.append((sel, 'Valorisation', k, 'E', v, js['VA'][k]))
    m = wb['Checks'].cell(rows['Checks']['master'], 5).value
    al = wb['Checks'].cell(rows['Checks']['alerts'], 5).value
    n += 2
    if abs(m - js['master']) > 1e-6 or m != 0:
        ecarts.append((sel, 'Checks', 'master', 'E', m, js['master']))
    if al != js['nAlertes']:
        ecarts.append((sel, 'Checks', 'alerts', 'E', al, js['nAlertes']))
print('valeurs comparées :', n, '— écarts :', len(ecarts))
for e in ecarts[:30]:
    print(e)
sys.exit(1 if ecarts else 0)
