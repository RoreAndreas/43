#!/usr/bin/env python3
"""Construit MODELE43/site/index.html : une seule page autonome.

1. Génère le gabarit Excel vierge et sa carte d'inputs avec
   modele_vierge/outils/generer_modele.py (source unique du modèle).
2. Embarque le gabarit (base64) et la carte (JSON) dans la page.
3. Insère les scripts dans l'ordre : zip, moteur, gabarit, revue, audit, app.

Usage : python3 MODELE43/moteur/build_static.py
"""
import base64
import json
import pathlib
import subprocess
import sys
import tempfile

ICI = pathlib.Path(__file__).resolve().parent
RACINE = ICI.parent
DEPOT = RACINE.parent
GENERATEUR = DEPOT / 'modele_vierge' / 'outils' / 'generer_modele.py'
PAGE = RACINE / 'presentation' / 'modele43.html'
JS = RACINE / 'presentation' / 'js'
SORTIE = RACINE / 'site' / 'index.html'
ORDRE = ['zip.js', 'moteur.js', 'gabarit.js', 'revue.js', 'audit.js', 'app.js']


def main():
    with tempfile.TemporaryDirectory() as tmp:
        xlsx = pathlib.Path(tmp) / 'gabarit.xlsx'
        carte = pathlib.Path(tmp) / 'carte.json'
        subprocess.run([sys.executable, str(GENERATEUR), str(xlsx), str(carte)], check=True, stdout=subprocess.DEVNULL)
        b64 = base64.b64encode(xlsx.read_bytes()).decode('ascii')
        inputs = json.loads(carte.read_text(encoding='utf-8'))['inputs']

    html = PAGE.read_text(encoding='utf-8')
    for marque in ('/*__GABARIT_B64__*/', '/*__CARTE_JSON__*/', '<!--__SCRIPTS__-->'):
        if html.count(marque) != 1:
            raise SystemExit('Marqueur absent ou dupliqué dans la page : ' + marque)
    carte_json = json.dumps({'inputs': inputs}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    scripts = []
    for nom in ORDRE:
        code = (JS / nom).read_text(encoding='utf-8')
        if '</script' in code.lower():
            raise SystemExit(nom + ' contient « </script » : insertion impossible.')
        scripts.append('<script>\n/* ---- ' + nom + ' ---- */\n' + code + '\n</script>')
    html = (html.replace('/*__GABARIT_B64__*/', b64)
                .replace('/*__CARTE_JSON__*/', carte_json)
                .replace('<!--__SCRIPTS__-->', '\n'.join(scripts)))
    SORTIE.parent.mkdir(parents=True, exist_ok=True)
    SORTIE.write_text(html, encoding='utf-8')
    print('%s : %d Ko (gabarit %d Ko)' % (SORTIE.relative_to(DEPOT), len(html.encode('utf-8')) // 1024, len(b64) * 3 // 4 // 1024))


if __name__ == '__main__':
    main()
