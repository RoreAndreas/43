// Tests du module d'audit sectoriel : expressions, aller-retour du référentiel (.xlsx), lecture d'indicateurs.
// Usage : node test_audit.cjs [classeur.xlsx [identifiant_referentiel]]
const fs = require('fs');
const assert = require('assert');
const Rv = require('../presentation/js/revue.js');
const Au = require('../presentation/js/audit.js');
const Z = require('../presentation/js/zip.js');

(async () => {
  // 1. expressions : arithmétique, comparaisons, valeurs absentes propagées
  const ev = (e, env = {}) => Au.evaluer(Au.compiler(e), env);
  assert.strictEqual(ev('2 + 3 * 4'), 14);
  assert.strictEqual(ev('(a + b) / c', { a: 1, b: 3, c: 2 }), 2);
  assert.strictEqual(ev('a > 1 et b < 1', { a: 2, b: 0 }), true);
  assert.strictEqual(ev('a > 1 et b < 1', { a: 2 }), null);
  assert.strictEqual(ev('present(b) et b > 1', {}), false);
  assert.strictEqual(ev('nz(a) + 1', {}), 1);
  assert.strictEqual(ev('si(a >= 0.995; 1; 0)'.replace(/;/g, ','), { a: 1 }), 1);
  assert.throws(() => Au.compiler('a +'));
  assert.throws(() => Au.compiler('process.exit(1)'));
  console.log('expressions : ok');

  // 2. référentiels intégrés valides, et aller-retour par la trame Excel
  for (const [k, r] of Object.entries(Au.REFERENTIELS)) assert.deepStrictEqual(Au.valider(r), [], k);
  const E = Au.REFERENTIELS.energie;
  const octets = await Au.versClasseur(E);
  const R = await Au.lireReferentiel(octets, 'trame.xlsx');
  for (const cle of ['blocs', 'indicateurs', 'calculs', 'regles', 'risques', 'sensibilites', 'questions']) assert.strictEqual(R[cle].length, E[cle].length, cle);
  assert.strictEqual(R.profil, 'projet');
  assert.deepStrictEqual(R.indicateurs.find((x) => x.id === 'puissance').conversions, E.indicateurs.find((x) => x.id === 'puissance').conversions);
  assert.strictEqual(R.indicateurs.find((x) => x.id === 'disponibilite').max, 0.995);
  assert.deepStrictEqual(Au.valider(R), []);
  const J = Au.depuisJson(JSON.stringify(E));
  assert.strictEqual(J.regles.length, E.regles.length);
  console.log('référentiel : aller-retour xlsx et json ok (' + R.indicateurs.length + ' indicateurs, ' + R.regles.length + ' règles)');

  // 3. lecture d'indicateurs sur un petit classeur synthétique
  const feuille = (lignes) => '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    lignes.map((l, i) => '<row r="' + (i + 1) + '">' + l.map((v, j) => v === null ? '' : '<c r="' + Z.numVersCol(j + 1) + (i + 1) + '"' +
      (typeof v === 'number' ? '><v>' + v + '</v></c>' : ' t="inlineStr"><is><t>' + Z.echapperXml(v) + '</t></is></c>')).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const f = new Map();
  f.set('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  f.set('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns:r="r"><sheets><sheet name="TdB" sheetId="1" r:id="rId1"/><sheet name="Hyp" sheetId="2" r:id="rId2"/></sheets></workbook>');
  f.set('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>');
  f.set('xl/worksheets/sheet1.xml', feuille([['TRI Projet', 0.081], ['ADSCR', null], ['Minimum', 1.05], ['Maximum', 3.2], ['LLCR', null], ['Minimum', 1.4],
    [null, null, 'Phase 1', 'Total'], ['Coût total du projet', null, 40e6, 50e6], ['Dette senior', null, 36e6, 45e6]]));
  f.set('xl/worksheets/sheet2.xml', feuille([['Puissance', 'kWc', 30000], ['Production annuelle', 'kWh/an', 52e6], ['Disponibilité', '%', 1], ['Dégradation', '%', 0.005]]));
  const C = await Rv.lireClasseur(await Z.ecrireZip(f));
  const X = Au.auditer(C, E);
  const v = (id) => X.parId[id].v;
  assert.strictEqual(v('puissance'), 30);
  assert.strictEqual(v('production'), 52000);
  assert.strictEqual(v('dscr_min'), 1.05);
  assert.strictEqual(v('llcr_min'), 1.4);
  assert.strictEqual(v('capex'), 50e6);
  assert.strictEqual(X.parId.capex.source.ref, 'TdB!D8');
  assert.ok(Math.abs(v('facteur_charge') - 52000 / (30 * 8760)) < 1e-12);
  const decl = X.regles.filter((r) => r.etat).map((r) => r.id).sort();
  assert.deepStrictEqual(decl, ['P01', 'P05', 'P08']);
  assert.strictEqual(v('quasi_fp'), null);
  const X2 = Au.auditer(C, E, { puissance: { valeur: 40 }, dscr_min: { adresse: 'TdB!B6' } });
  assert.strictEqual(X2.parId.puissance.v, 40);
  assert.strictEqual(X2.parId.dscr_min.v, 1.4);
  console.log('lecture des indicateurs, surcharges et règles : ok');

  // 4. données de marché : trame aller-retour et position dans la fourchette
  const marche = { capex_mwc: { bas: 600000, central: 750000, haut: 900000, source: 'Test', date: '2026-11' }, facteur_charge: { bas: 0.17, haut: 0.22, source: 'Test' } };
  const Rm = await Au.lireReferentiel(await Au.versClasseur(E, marche), 'trame.xlsx');
  assert.strictEqual(Rm.marche.capex_mwc.central, 750000);
  assert.strictEqual(Rm.marche.facteur_charge.haut, 0.22);
  assert.strictEqual(Rm.marche.capex_mwc.source, 'Test');
  assert.strictEqual(Object.keys(Au.REFERENTIELS.energie.marche).length, 0);   // rien n'est livré pré-rempli
  assert.strictEqual(Au.comparer(810000, marche.capex_mwc).position, 'dans');
  assert.ok(Math.abs(Au.comparer(810000, marche.capex_mwc).ecart - 0.08) < 1e-9);
  assert.strictEqual(Au.comparer(0.25, marche.facteur_charge).position, 'dessus');
  assert.strictEqual(Au.comparer(0.1, marche.facteur_charge).position, 'dessous');
  assert.strictEqual(Au.comparer(0.1, null).position, 'nd');
  console.log('données de marché : ok');

  // 4. audit d'un classeur fourni (facultatif)
  if (process.argv[2]) {
    const C3 = await Rv.lireClasseur(new Uint8Array(fs.readFileSync(process.argv[2])));
    const X3 = Au.auditer(C3, Au.REFERENTIELS[process.argv[3] || 'energie']);
    for (const k of X3.kpis) console.log([k.id, Au.formater(k.v, k.unite), k.statut, k.source ? k.source.ref : ''].join(' | '));
    console.log('bilan', JSON.stringify(Au.bilan(X3)));
  }
  console.log('test_audit : tout est vert');
})().catch((e) => { console.error(e); process.exit(1); });
