// Remplit le gabarit avec le jeu de démonstration (fictif) et exporte les résultats du moteur JS.
// Usage : node remplir_demo.cjs gabarit.xlsx carte.json dossier_sortie
const fs = require('fs');
const path = require('path');
const M = require('../presentation/js/moteur.js');
const Gb = require('../presentation/js/gabarit.js');
(async () => {
  const [gab, carteP, out] = process.argv.slice(2);
  const carte = JSON.parse(fs.readFileSync(carteP, 'utf8'));
  const gabarit = new Uint8Array(fs.readFileSync(gab));
  fs.mkdirSync(out, { recursive: true });
  // cas 1 à 3 : scénarios base, bas, haut ; cas 4 : base avec l'activité 2 achetée en RE (autres achats)
  for (const sel of [1, 2, 3, 4]) {
    const H = M.hypothesesDemo();
    H.scen.sel = sel === 4 ? 1 : sel;
    if (sel === 4) H.sect.act[1].buy = 'RE';
    const r = M.calculer(H);
    const o = await Gb.remplir(gabarit, carte, H);
    fs.writeFileSync(path.join(out, 'demo' + sel + '.xlsx'), o);
    fs.writeFileSync(path.join(out, 'demo' + sel + '.json'), JSON.stringify({ CR: r.CR, BI: r.BI, TF: r.TF, RA: r.RA,
      VA: { ev: r.VA.ev, eqv: r.VA.eqv, dn0: r.VA.dn0, tvw: r.VA.tvw, irr_p: r.VA.irr_p, irr_e: r.VA.irr_e }, master: r.master, nAlertes: r.nAlertes }));
  }
  // modèle vierge : le moteur doit aussi donner zéro partout
  const rv = M.calculer(M.hypothesesVierges());
  console.log('vierge master', rv.master, 'alertes', rv.nAlertes);
})().catch((e) => { console.error(e); process.exit(1); });
