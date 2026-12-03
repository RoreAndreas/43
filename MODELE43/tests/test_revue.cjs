// Lance la revue automatique sur un ou plusieurs classeurs et affiche le registre.
// Usage : node test_revue.cjs fichier.xlsx [...]
const fs = require('fs');
const Rv = require('../presentation/js/revue.js');
(async () => {
  for (const p of process.argv.slice(2)) {
    const C = await Rv.lireClasseur(new Uint8Array(fs.readFileSync(p)));
    const A = Rv.analyser(C);
    const S = Rv.synthese(A);
    console.log('\n=== ' + p);
    console.log('verdict:', S.verdict, '| notes:', S.notes.join(' / '), '| nb:', JSON.stringify(S.nb), '| stats:', JSON.stringify(A.stats), '| états:', JSON.stringify(A.reperes));
    for (const s of A.signaux) console.log([s.id, 'A' + (s.axe + 1), s.sev, s.feuille, s.cellules.slice(0, 70), s.constat.slice(0, 110)].join(' | '));
    if (process.env.EXPORT) {
      fs.writeFileSync(process.env.EXPORT + '.xlsx', await Rv.exporterRegistre(A, { fichier: p, date: '2026-12-03' }));
      fs.writeFileSync(process.env.EXPORT + '.md', Rv.markdown(A, { fichier: p, date: '2026-12-03' }));
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
