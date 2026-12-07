/* modele43 — revue automatique d'un classeur (Mode B du prompt maître).
   Le classeur est lu dans le navigateur : il ne quitte jamais la machine.
   L'outil produit des SIGNAUX vérifiables (cellule, formule, écart) classés
   par axe et par sévérité proposée ; l'analyste confirme, écarte ou complète. */
(function (racine) {
  'use strict';
  const Z = (typeof module !== 'undefined' && module.exports) ? require('./zip.js') : racine.M43.zip;
  const dec = new TextDecoder();

  const AXES = ['Structure et lisibilité', 'Intégrité mécanique', 'Conformité SYSCOHADA', 'Cohérence économique et sectorielle'];
  // constantes de conversion d'unité tolérées dans les formules (mois, pourcentages, milliers, millions, jours, heures)
  const CONVERSIONS = new Set([12, 100, 1000, 1000000, 1e9, 365, 360, 24, 8760, 8766]);
  const SEVERITES = ['Critique', 'Majeur', 'Mineur', 'Observation'];
  const POIDS = { Critique: 2, Majeur: 1, Mineur: 0.25, Observation: 0 };

  const CODES_CR = ['TA', 'RA', 'RB', 'XA', 'TB', 'TC', 'TD', 'XB', 'TE', 'TF', 'TG', 'TH', 'TI', 'RC', 'RD', 'RE', 'RF', 'RG', 'RH', 'RI', 'RJ',
    'XC', 'RK', 'XD', 'TJ', 'RL', 'XE', 'TK', 'TL', 'TM', 'RM', 'RN', 'XF', 'XG', 'TN', 'TO', 'RO', 'RP', 'XH', 'RQ', 'RS', 'XI'];
  const CODES_BI = ['AD', 'AE', 'AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AQ', 'AR', 'AS', 'AZ', 'BA', 'BB', 'BG', 'BH', 'BI', 'BJ',
    'BK', 'BQ', 'BR', 'BS', 'BT', 'BU', 'BZ', 'CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM', 'CP', 'DA', 'DB', 'DC', 'DD', 'DF', 'DH',
    'DI', 'DJ', 'DK', 'DM', 'DN', 'DP', 'DQ', 'DR', 'DT', 'DV', 'DZ'];
  const CODES_TFT = ['ZA', 'FA', 'FB', 'FC', 'FD', 'FE', 'ZB', 'FF', 'FG', 'FH', 'FI', 'FJ', 'ZC', 'FK', 'FL', 'FM', 'FN', 'ZD', 'FO', 'FP', 'FQ',
    'ZE', 'ZF', 'ZG', 'ZH'];

  /* ------------------------------------------------------------------ */
  /* Lecture du classeur                                                  */
  /* ------------------------------------------------------------------ */
  function texteSi(xml) {
    // concatène les <t> d'un <si> ou d'un <is>
    let s = '';
    for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) s += m[1];
    return Z.desechapperXml(s);
  }

  async function lireClasseur(octets) {
    const f = await Z.lireZip(octets);
    const lire = (p) => (f.has(p) ? dec.decode(f.get(p)) : null);
    const wb = lire('xl/workbook.xml');
    if (!wb) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx ou .xlsm).");
    const rels = {};
    for (const m of (lire('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /Id="([^"]+)"/.exec(m[0]), tg = /Target="([^"]+)"/.exec(m[0]);
      if (id && tg) rels[id[1]] = tg[1];
    }
    const ss = [];
    const ssx = lire('xl/sharedStrings.xml');
    if (ssx) for (const m of ssx.matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push(texteSi(m[1]));
    const feuilles = [];
    for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
      const nom = Z.desechapperXml(/name="([^"]*)"/.exec(m[0])[1]);
      const etat = (/state="([^"]+)"/.exec(m[0]) || [, 'visible'])[1];
      const rid = (/r:id="([^"]+)"/.exec(m[0]) || [])[1];
      let cible = rels[rid] || '';
      cible = cible.startsWith('/') ? cible.slice(1) : 'xl/' + cible;
      const xml = lire(cible);
      feuilles.push({ nom, etat, chemin: cible, ...(xml ? lireFeuille(xml, ss) : { cellules: new Map(), fusions: [] }) });
    }
    const noms = [...wb.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)].map((m) => ({
      nom: Z.desechapperXml((/name="([^"]+)"/.exec(m[1]) || [])[1] || ''), cible: Z.desechapperXml(m[2]), masque: /hidden="1"/.test(m[1]) }));
    const calc = /<calcPr\b[^>]*>/.exec(wb);
    const iteratif = !!(calc && /iterate="(1|true)"/.test(calc[0]));
    const liensExternes = [...f.keys()].filter((k) => /^xl\/externalLinks\/externalLink\d+\.xml$/.test(k)).length;
    const macros = f.has('xl/vbaProject.bin');
    return { feuilles, noms, iteratif, liensExternes, macros };
  }

  function lireFeuille(xml, ss) {
    const cellules = new Map();
    const partagees = {};
    const re = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let m;
    while ((m = re.exec(xml))) {
      const col = m[1], row = +m[2], attrs = m[3], corps = m[4] || '';
      const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1] || 'n';
      const c = { col, row, n: Z.colVersNum(col), t, f: null, v: null };
      const fm = /<f([^>]*)(?:\/>|>([\s\S]*?)<\/f>)/.exec(corps);
      if (fm) {
        const fa = fm[1];
        let ftxt = fm[2] !== undefined ? Z.desechapperXml(fm[2]) : '';
        const ft = (/\bt="([^"]+)"/.exec(fa) || [])[1];
        const si = (/\bsi="(\d+)"/.exec(fa) || [])[1];
        if (ft === 'shared' && si !== undefined) {
          if (ftxt) partagees[si] = { f: ftxt, row, n: c.n };
          else if (partagees[si]) ftxt = decaler(partagees[si].f, row - partagees[si].row, c.n - partagees[si].n);
        }
        if (ft === 'array') c.matrice = true;
        c.f = ftxt;
      }
      const vm = /<v>([\s\S]*?)<\/v>/.exec(corps);
      if (t === 's' && vm) c.v = ss[+vm[1]];
      else if (t === 'inlineStr') c.v = texteSi(corps);
      else if (t === 'str' && vm) c.v = Z.desechapperXml(vm[1]);
      else if (t === 'e' && vm) c.v = vm[1];
      else if (t === 'b' && vm) c.v = vm[1] === '1';
      else if (vm) c.v = +vm[1];
      if (c.f === null && (c.v === null || c.v === '')) continue;
      cellules.set(col + row, c);
    }
    const fusions = [...xml.matchAll(/<mergeCell ref="([^"]+)"/g)].map((x) => x[1]);
    return { cellules, fusions };
  }

  /* ------------------------------------------------------------------ */
  /* Analyse des formules                                                 */
  /* ------------------------------------------------------------------ */
  // masque les chaînes "..." pour ne pas y chercher de références ni de nombres
  const masquerChaines = (f) => f.replace(/"(?:[^"]|"")*"/g, (s) => '"' + ' '.repeat(Math.max(0, s.length - 2)) + '"');
  const RE_REF = /(?<![A-Za-z0-9_.$À-ɏ])((?:'(?:[^']|'')+'|\[\d+\][^!]*|[A-Za-z_À-ɏ][\w.À-ɏ]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g;

  function decaler(f, dr, dc) {
    const m = masquerChaines(f);
    let out = '', last = 0;
    for (const x of m.matchAll(RE_REF)) {
      const [tout, pre = '', dC, col, dR, row] = x;
      let n = Z.colVersNum(col), r = +row;
      if (!dC) n += dc;
      if (!dR) r += dr;
      out += f.slice(last, x.index) + pre + dC + Z.numVersCol(Math.max(1, n)) + dR + Math.max(1, r);
      last = x.index + tout.length;
    }
    return out + f.slice(last);
  }

  function normaliser(f, row, n) {
    const m = masquerChaines(f);
    let out = '', last = 0;
    for (const x of m.matchAll(RE_REF)) {
      const [tout, pre = '', dC, col, dR, r] = x;
      const cc = dC ? 'C' + Z.colVersNum(col) : 'C[' + (Z.colVersNum(col) - n) + ']';
      const rr = dR ? 'R' + r : 'R[' + (+r - row) + ']';
      out += m.slice(last, x.index) + pre.toUpperCase() + rr + cc;
      last = x.index + tout.length;
    }
    // références à des colonnes entières (K:K, $H:$H)
    return (out + m.slice(last)).replace(/(?<![A-Za-z0-9_.])(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![\w(])/g, (t, d1, c1, d2, c2) =>
      (d1 ? 'C' + Z.colVersNum(c1) : 'C[' + (Z.colVersNum(c1) - n) + ']') + ':' + (d2 ? 'C' + Z.colVersNum(c2) : 'C[' + (Z.colVersNum(c2) - n) + ']'))
      .replace(/\s+/g, '');
  }

  function constantes(f) {
    const m = masquerChaines(f).replace(RE_REF, ' ').replace(/\$?[A-Z]{1,3}:\$?[A-Z]{1,3}/g, ' ').replace(/\d+:\d+/g, ' ');
    const out = [];
    const date = /\bDATE\s*\(/i.test(m);
    for (const x of m.matchAll(/(?<![A-Za-z0-9_.$À-ɏ])(\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?)(%?)(?![\w(])/g)) {
      const v = +x[1];
      if (v === 0 || v === 1 || (!x[2] && CONVERSIONS.has(v))) continue;
      if (v === 2 && /\/\s*$/.test(m.slice(0, x.index))) continue;   // moyenne : (…)/2
      if (date && (v === 12 || v === 31)) continue;                  // DATE(année;12;31)
      out.push(x[1] + x[2]);
    }
    return out;
  }

  function profondeurSi(f) {
    const m = masquerChaines(f).toUpperCase();
    const pile = [];
    let max = 0;
    const re = /([A-Z_][A-Z0-9_.]*)?\(|\)/g;
    let x;
    while ((x = re.exec(m))) {
      if (x[0] === ')') pile.pop();
      else {
        pile.push((x[1] || '').replace(/^_XLFN\./, ''));
        max = Math.max(max, pile.filter((p) => p === 'IF').length);
      }
    }
    return max;
  }

  const fonctions = (f) => [...masquerChaines(f).toUpperCase().matchAll(/([A-Z_][A-Z0-9_.]*)\(/g)].map((x) => x[1].replace(/^_XLFN\.(_XLWS\.)?/, ''));

  /* ------------------------------------------------------------------ */
  /* Règles                                                               */
  /* ------------------------------------------------------------------ */
  const estNombre = (c) => c && c.f === null && typeof c.v === 'number';
  const texte = (c) => (c && typeof c.v === 'string' ? c.v.trim() : '');

  function libelleLigne(F, row) {
    for (let n = 1; n <= 8; n++) {
      const c = F.cellules.get(Z.numVersCol(n) + row);
      const t = texte(c);
      if (t && !/^[A-Z]{2}$/.test(t) && !/^#/.test(t)) return t.length > 70 ? t.slice(0, 67) + '…' : t;
    }
    return '';
  }

  function lignesDe(F) {
    const rows = new Map();
    for (const c of F.cellules.values()) {
      if (!rows.has(c.row)) rows.set(c.row, []);
      rows.get(c.row).push(c);
    }
    for (const l of rows.values()) l.sort((a, b) => a.n - b.n);
    return rows;
  }

  function enteteAnnees(F) {
    // première ligne qui porte au moins 3 années consécutives (1990-2100)
    const rows = lignesDe(F);
    const candidates = [...rows.keys()].sort((a, b) => a - b).slice(0, 60);
    for (const r of candidates) {
      const cs = rows.get(r).filter((c) => {
        const v = typeof c.v === 'number' ? c.v : (typeof c.v === 'string' && /^(FY|Act'?|Bud'?|FC|N)?\s?'?(19|20|21)?\d{2}$/i.test(c.v.trim()) ? c.v : null);
        if (typeof v === 'number') return Number.isInteger(v) && v >= 1990 && v <= 2100;
        return v !== null;
      });
      if (cs.length >= 3) return { row: r, premiere: cs[0].n, colonnes: cs.map((c) => c.n) };
    }
    return null;
  }

  // références d'une formule : feuille (null = même feuille) et rectangle couvert
  function refsDe(f) {
    const m = masquerChaines(f), out = [];
    const re = /((?:'(?:[^']|'')+'|[A-Za-z_À-ɏ][\w.À-ɏ]*)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![\w(])/g;
    for (const x of m.matchAll(re)) {
      const a = Z.colVersNum(x[2]), b = x[4] ? Z.colVersNum(x[4]) : a, r1 = +x[3], r2 = x[5] ? +x[5] : r1;
      out.push({ feuille: x[1] ? x[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null, n1: Math.min(a, b), n2: Math.max(a, b), r1: Math.min(r1, r2), r2: Math.max(r1, r2) });
    }
    return out;
  }
  // la formule f (sur la feuille nomF si memeFeuille est faux) fait-elle référence à la cellule ref de la feuille cible ?
  function dependDe(f, memeFeuille, nomCible, ref) {
    const [, col, row] = /([A-Z]+)(\d+)/.exec(ref);
    const n = Z.colVersNum(col), r = +row;
    const m = masquerChaines(f);
    const re = /((?:'(?:[^']|'')+'|[A-Za-z_À-ɏ][\w.À-ɏ]*)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![\w(])/g;
    for (const x of m.matchAll(re)) {
      const pre = x[1] ? x[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null;
      if (pre ? pre !== nomCible : !memeFeuille) continue;
      const n1 = Z.colVersNum(x[2]), r1 = +x[3], n2 = x[4] ? Z.colVersNum(x[4]) : n1, r2 = x[5] ? +x[5] : r1;
      if (n >= Math.min(n1, n2) && n <= Math.max(n1, n2) && r >= Math.min(r1, r2) && r <= Math.max(r1, r2)) return true;
    }
    return false;
  }

  // axe de temps : une ligne (parmi les 60 premières) d'au moins 6 années ou dates croissantes sur des colonnes contiguës
  function enteteTemps(F, rows) {
    const lignes = [...rows.keys()].filter((r) => r <= 60).sort((a, b) => a - b);
    for (const r of lignes) {
      const cs = rows.get(r).filter((c) => typeof c.v === 'number' && ((Number.isInteger(c.v) && c.v >= 1990 && c.v <= 2100) || (c.v >= 25569 && c.v <= 73051)));
      let run = 1;
      for (let i = 1; i < cs.length; i++) {
        if (cs[i].n === cs[i - 1].n + 1 && cs[i].v > cs[i - 1].v) { run++; if (run >= 6) return { row: r, premiere: cs[i - run + 1].n }; } else run = 1;
      }
    }
    return null;
  }

  const lst = (arr, max = 12) => arr.slice(0, max).join(', ') + (arr.length > max ? ' … (+' + (arr.length - max) + ')' : '');

  function analyser(C, contexte = {}) {
    const S = [];   // signaux
    const add = (o) => S.push(Object.assign({ statut: 'actif', note: '' }, o));
    const visibles = C.feuilles;
    const stats = { feuilles: visibles.length, formules: 0, constantes: 0, erreurs: 0, fusions: 0, masquees: 0 };

    /* ---- Axe 1 : structure ---- */
    for (const F of visibles) {
      if (F.etat !== 'visible') {
        stats.masquees++;
        add({ axe: 0, sev: 'Mineur', feuille: F.nom, cellules: '', regle: 'FAST 2.01-08',
          constat: 'Feuille ' + (F.etat === 'veryHidden' ? 'très masquée' : 'masquée') + ' : son contenu échappe à la lecture du modèle.',
          reco: 'Afficher la feuille, ou la supprimer si elle ne sert pas. Rien ne doit être caché dans un modèle FAST.' });
      }
      if (F.fusions.length) {
        stats.fusions += F.fusions.length;
        add({ axe: 0, sev: 'Mineur', feuille: F.nom, cellules: lst(F.fusions, 8), regle: 'FAST 4.02-02',
          constat: F.fusions.length + ' plage(s) de cellules fusionnées.', reco: 'Remplacer par « Centrer sur plusieurs colonnes ».' });
      }
    }
    const noms = visibles.map((F) => F.nom.toLowerCase());
    const aFeuille = (re) => noms.some((n) => re.test(n));
    // contrôle maître : une feuille dédiée, ou un contrôle général affiché en tête des feuilles
    const controleTete = visibles.filter((F) => [...F.cellules.values()].some((c) => c.row <= 6 && typeof c.v === 'string' && /contr[ôo]les? (g[ée]n[ée]ral|ma[îi]tre|feuille)|master check|model check|checks?\s*[:=-]?\s*(ok|vrai|true)/i.test(c.v)));
    if (controleTete.length) add({ axe: 0, sev: 'Observation', feuille: controleTete.slice(0, 6).map((F) => F.nom).join(', ') + (controleTete.length > 6 ? '…' : ''), cellules: '', regle: 'FAST 2.03',
      constat: 'Contrôle maître affiché en tête de ' + controleTete.length + ' feuille(s), sans feuille de contrôles dédiée.',
      reco: 'Vérifier que chaque contrôle remonte au contrôle général, et qu\'aucun n\'est neutralisé (valeur saisie à la place de la formule).' });
    if (!controleTete.length && !aFeuille(/check|contr[ôo]le|v[ée]rif|integrit/)) add({ axe: 0, sev: 'Majeur', feuille: '(classeur)', cellules: '', regle: 'FAST 2.03',
      constat: 'Aucune feuille de contrôles (équilibre du bilan, trésorerie, résultat) ni contrôle maître.',
      reco: 'Créer une feuille Checks et remonter le contrôle maître en tête de chaque feuille.' });
    if (!aFeuille(/sommaire|contents|toc|table des mati|couverture|cover|index|accueil|navig|menu|tdb|tableau de bord|dashboard/)) add({ axe: 0, sev: 'Mineur', feuille: '(classeur)', cellules: '',
      regle: 'FAST 2.06-01', constat: 'Pas de sommaire ni de page de couverture.', reco: 'Ajouter une couverture (projet, version, unité) et un sommaire.' });
    if (!aFeuille(/journal|log|limite|version|hypoth[èe]ses? de travail|notes?/)) add({ axe: 0, sev: 'Observation', feuille: '(classeur)', cellules: '',
      regle: 'FAST 2.06-02', constat: 'Pas de journal des versions ni de liste des limites du modèle.', reco: 'Documenter versions, limites et exceptions.' });
    let unites = false;
    const entetes = [];
    for (const F of visibles) {
      for (const c of F.cellules.values()) {
        if (typeof c.v === 'string' && /\b(unit[ée]?s?|m\s?fcfa|k\s?fcfa|millions?|milliers|m\s?lc|keur|meur|musd|\bm€|en\s?k)\b/i.test(c.v)) { unites = true; break; }
      }
      const e = enteteAnnees(F);
      if (e) entetes.push([F.nom, e]);
    }
    if (!unites) add({ axe: 0, sev: 'Mineur', feuille: '(classeur)', cellules: '', regle: 'FAST 3.05-04',
      constat: "Aucune unité n'est indiquée (millions, milliers, devise).", reco: 'Ajouter une colonne Unité et rappeler l\'unité en tête de feuille.' });
    const freq = {};
    for (const [, e] of entetes) freq[e.premiere] = (freq[e.premiere] || 0) + 1;
    const colMaj = entetes.length ? +Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0] : 0;
    const horsMaj = entetes.filter(([, e]) => e.premiere !== colMaj);
    if (horsMaj.length) add({ axe: 0, sev: 'Mineur', feuille: horsMaj.map(([n]) => n).join(', '),
      cellules: 'majorité : ' + Z.numVersCol(colMaj) + ' · ' + horsMaj.map(([n, e]) => n + ' : ' + Z.numVersCol(e.premiere)).join(' · '),
      regle: 'FAST 1.01-02', constat: 'Les séries temporelles ne commencent pas dans la même colonne selon les feuilles.',
      reco: 'Aligner la première période sur la même colonne dans toutes les feuilles.' });
    if (C.liensExternes) add({ axe: 0, sev: 'Majeur', feuille: '(classeur)', cellules: '', regle: 'FAST 1.01-06',
      constat: C.liensExternes + ' lien(s) vers d\'autres classeurs.', reco: 'Importer les données dans une feuille d\'inputs et rompre les liens.' });
    if (C.macros) add({ axe: 0, sev: 'Observation', feuille: '(classeur)', cellules: '', regle: 'FAST 1.01',
      constat: 'Le classeur contient des macros VBA.', reco: 'Vérifier qu\'aucun calcul ne dépend d\'une macro.' });
    if (C.noms.length > 30) add({ axe: 0, sev: 'Observation', feuille: '(classeur)', cellules: '', regle: 'FAST 3.05',
      constat: C.noms.length + ' noms définis (dont ' + C.noms.filter((x) => /#REF!/.test(x.cible)).length + ' cassés).', reco: 'Supprimer les noms inutiles ou cassés.' });
    else if (C.noms.some((x) => /#REF!/.test(x.cible))) add({ axe: 1, sev: 'Mineur', feuille: '(classeur)', cellules: C.noms.filter((x) => /#REF!/.test(x.cible)).map((x) => x.nom).join(', '),
      regle: 'FAST 3.05', constat: 'Noms définis pointant vers #REF!.', reco: 'Supprimer les noms cassés.' });

    /* ---- Axe 2 : intégrité mécanique ---- */
    if (C.iteratif) add({ axe: 1, sev: 'Majeur', feuille: '(classeur)', cellules: '', regle: 'FAST 1.01-11',
      constat: 'Le calcul itératif est activé : le modèle tolère des références circulaires.', reco: 'Supprimer la circularité (intérêts sur solde d\'ouverture ou moyen) puis désactiver l\'itératif.' });
    const refs = [];
    const erreursXl = [];   // détail cellule par cellule, pour l'affichage
    for (const F of visibles) {
      const rows = lignesDe(F);
      let nf = 0, nc = 0, ncs = 0;
      const err = { ref: [], autres: [] };
      const cst = [], longues = [], si = [], mat = [];
      const fonc = {};
      for (const c of F.cellules.values()) {
        if (c.f !== null) {
          nf++;
          const ks = constantes(c.f);
          if (ks.length) cst.push([c.col + c.row, c.f, ks]);
          if (c.f.length > 120) longues.push(c.col + c.row);
          if (profondeurSi(c.f) >= 2) si.push(c.col + c.row);
          if (c.matrice) mat.push(c.col + c.row);
          for (const fn of new Set(fonctions(c.f))) {
            if (['OFFSET', 'INDIRECT', 'NPV', 'VLOOKUP', 'HLOOKUP', 'IFERROR', 'ISERROR', 'CHOOSE'].includes(fn)) (fonc[fn] = fonc[fn] || []).push(c.col + c.row);
          }
          if (/\[\d+\]/.test(c.f)) (fonc.EXTERNE = fonc.EXTERNE || []).push(c.col + c.row);
        } else if (typeof c.v === 'number') { nc++; if (c.v !== 0 && c.v !== 1) ncs++; }
        if (c.t === 'e' || (typeof c.v === 'string' && /^#(REF!|DIV\/0!|N\/A|VALUE!|NAME\?|NUM!|NULL!)$/.test(c.v))) {
          (/REF/.test(c.v) ? err.ref : err.autres).push(c.col + c.row + ' ' + c.v);
          if (erreursXl.length < 400) erreursXl.push({ feuille: F.nom, F, adr: c.col + c.row, type: String(c.v), formule: c.f || '', dep: false, deps: [], propagee: false });
        }
      }
      stats.formules += nf; stats.constantes += nc; stats.erreurs += err.ref.length + err.autres.length;
      if (err.ref.length) refs.push([F, err.ref]);
      if (err.autres.length) add({ axe: 1, sev: 'Majeur', feuille: F.nom, cellules: lst(err.autres), regle: 'FAST 3.03-11',
        constat: err.autres.length + ' cellule(s) en erreur (#DIV/0!, #N/A, #VALUE!…) dans les valeurs enregistrées.', reco: 'Traiter la cause (division par zéro, recherche sans résultat) plutôt que masquer l\'erreur.' });
      if (cst.length) add({ axe: 1, sev: 'Mineur', feuille: F.nom, cellules: lst(cst.map((x) => x[0])), regle: 'FAST 3.04-01',
        constat: cst.length + ' formule(s) contiennent des constantes en dur (' + lst([...new Set(cst.flatMap((x) => x[2]))], 8) + ').',
        preuve: cst.slice(0, 3).map((x) => x[0] + ' : =' + x[1]).join('\n'), reco: 'Sortir chaque constante dans une cellule d\'input nommée et sourcée.' });
      if (longues.length) add({ axe: 1, sev: 'Observation', feuille: F.nom, cellules: lst(longues), regle: 'FAST 3.03-01',
        constat: longues.length + ' formule(s) de plus de 120 caractères (règle du pouce).', reco: 'Découper en étapes intermédiaires lisibles.' });
      if (si.length) add({ axe: 1, sev: 'Mineur', feuille: F.nom, cellules: lst(si), regle: 'FAST 3.03-07',
        constat: si.length + ' formule(s) à SI imbriqués.', reco: 'Remplacer par des drapeaux (1/0) multipliés, ou MIN/MAX.' });
      if (mat.length) add({ axe: 1, sev: 'Mineur', feuille: F.nom, cellules: lst(mat), regle: 'FAST 3.03-09',
        constat: mat.length + ' formule(s) matricielle(s).', reco: 'Remplacer par SOMMEPROD ou par des lignes de calcul.' });
      const REGLES_F = {
        OFFSET: ['Mineur', 'FAST 4.01-03', 'DECALER (OFFSET) : fonction volatile qui masque les dépendances.', 'Remplacer par INDEX.'],
        INDIRECT: ['Mineur', 'FAST 4.01-03', 'INDIRECT : fonction volatile, références invisibles à l\'audit.', 'Remplacer par INDEX ou un lien direct.'],
        NPV: ['Mineur', 'FAST 4.01-02', 'VAN (NPV) : actualise depuis la fin de la première période, source fréquente d\'erreur.', 'Utiliser des facteurs d\'actualisation explicites.'],
        VLOOKUP: ['Observation', 'FAST 4.01-01', 'RECHERCHEV : fragile si une colonne est insérée.', 'Préférer INDEX/EQUIV.'],
        HLOOKUP: ['Observation', 'FAST 4.01-01', 'RECHERCHEH : fragile si une ligne est insérée.', 'Préférer INDEX/EQUIV.'],
        IFERROR: ['Observation', 'FAST 3.03-11', 'SIERREUR peut masquer de vraies erreurs.', 'Limiter aux cas documentés (TRI) et tester la cause.'],
        ISERROR: ['Observation', 'FAST 3.03-11', 'ESTERREUR peut masquer de vraies erreurs.', 'Tester la cause plutôt que l\'erreur.'],
        CHOOSE: ['Observation', 'FAST 4.01-01', 'CHOISIR : liste figée d\'arguments.', 'Préférer INDEX sur une plage.'],
        EXTERNE: ['Majeur', 'FAST 1.01-06', 'Formules liées à un autre classeur.', 'Importer les données dans une feuille d\'inputs.'],
      };
      for (const [fn, cells] of Object.entries(fonc)) {
        const [sev, regle, constat, reco] = REGLES_F[fn];
        add({ axe: fn === 'EXTERNE' ? 0 : 1, sev, feuille: F.nom, cellules: lst(cells), regle, constat: cells.length + ' × ' + constat, reco });
      }
      if (nf >= 20 && ncs >= 20 && ncs / nf >= 0.15 && !/^(inp|input|hyp|param|donn|data|hist|sc[ée]n)/i.test(F.nom)) {
        add({ axe: 0, sev: 'Mineur', feuille: F.nom, cellules: '', regle: 'FAST 1.01-01',
          constat: 'Inputs et calculs mêlés : ' + ncs + ' valeurs saisies (hors 0 et 1) et ' + nf + ' formules sur la même feuille.',
          reco: 'Séparer les inputs (feuille d\'hypothèses) des calculs et des sorties.' });
      }
      // cohérence des formules le long d'une ligne, bloc par bloc (un bloc = cellules contiguës)
      // si la feuille a un axe de temps, seule la zone chronologique est testée (FAST : formule constante le long du temps)
      const axe = enteteTemps(F, rows);
      const debutTemps = axe ? axe.premiere : 0;
      let nDerive = 0, nTrou = 0;
      const derives = [], trous = [];
      for (const [r, cs] of rows) {
        const blocs = [];
        let cur = [];
        for (const c of cs) {
          if (cur.length && c.n !== cur[cur.length - 1].n + 1) { blocs.push(cur); cur = []; }
          cur.push(c);
        }
        if (cur.length) blocs.push(cur);
        const diffs = [], saisies = [];
        let ex = null, maj = null;
        for (const b of blocs) {
          // seules les formules à résultat numérique (ou en erreur) : les libellés, codes et options calculés sont ignorés
          const fcs = b.filter((c) => c.f !== null && c.n >= debutTemps && (typeof c.v === 'number' || c.t === 'e'));
          for (const c of b) if (c.f !== null) c._k = normaliser(c.f, c.row, c.n);
          // valeur saisie entre deux formules identiques (en R1C1) : formule écrasée
          for (let i = 1; i < b.length - 1; i++) {
            const g = b[i - 1], c = b[i], d = b[i + 1];
            if (estNombre(c) && c.n >= debutTemps && g.f !== null && d.f !== null && typeof g.v === 'number' && typeof d.v === 'number' && g._k === d._k) saisies.push(c.col + c.row + ' = ' + c.v);
          }
          if (fcs.length < 4) continue;
          const formes = new Map();
          for (const c of fcs) formes.set(c._k, (formes.get(c._k) || 0) + 1);
          const [kMaj, nMaj] = [...formes.entries()].sort((a, b2) => b2[1] - a[1])[0];
          if (formes.size === 1 || nMaj / fcs.length < 0.6) continue;
          const premiere = fcs[0].n, derniere = fcs[fcs.length - 1].n;
          const interieurs = fcs.filter((c) => c._k !== kMaj && c.n !== premiere && c.n !== derniere);
          if (interieurs.length) {
            diffs.push(...interieurs.map((c) => c.col + c.row));
            if (!ex) { ex = interieurs[0]; maj = fcs.find((c) => c._k === kMaj); }
          }
        }
        if (diffs.length) { nDerive++; if (derives.length < 8) derives.push({ r, cells: diffs, ex, maj }); }
        if (saisies.length) { nTrou++; if (trous.length < 8) trous.push({ r, cells: saisies }); }
      }
      for (const d of derives) add({ axe: 1, sev: 'Majeur', feuille: F.nom, cellules: lst(d.cells), regle: 'FAST 3.02-01',
        constat: 'Formule différente du reste de la ligne' + (libelleLigne(F, d.r) ? ' « ' + libelleLigne(F, d.r) + ' »' : '') + '.',
        preuve: d.ex.col + d.ex.row + ' : =' + d.ex.f + '\nmajoritaire (' + d.maj.col + d.maj.row + ') : =' + d.maj.f,
        reco: 'Recopier la formule majoritaire sur toute la ligne, ou isoler le cas particulier sur une ligne dédiée.' });
      if (nDerive > derives.length) add({ axe: 1, sev: 'Majeur', feuille: F.nom, cellules: '', regle: 'FAST 3.02-01',
        constat: (nDerive - derives.length) + ' autre(s) ligne(s) avec des formules incohérentes (non détaillées).', reco: 'Voir les lignes signalées ci-dessus.' });
      for (const d of trous) add({ axe: 1, sev: /contr[ôo]le|check|[ée]cart|equilibr/i.test(libelleLigne(F, d.r)) ? 'Critique' : 'Majeur', feuille: F.nom, cellules: lst(d.cells, 6), regle: 'FAST 3.02-01',
        constat: (/contr[ôo]le|check|[ée]cart|equilibr/i.test(libelleLigne(F, d.r)) ? 'Contrôle neutralisé : valeur saisie dans la ligne de contrôle' : 'Valeur saisie au milieu d\'une ligne de formules') + (libelleLigne(F, d.r) ? ' « ' + libelleLigne(F, d.r) + ' »' : '') + ' : formule probablement écrasée.',
        reco: 'Rétablir la formule ; si la valeur est une hypothèse, la saisir dans une ligne d\'input.' });
      if (nTrou > trous.length) add({ axe: 1, sev: 'Majeur', feuille: F.nom, cellules: '', regle: 'FAST 3.02-01',
        constat: (nTrou - trous.length) + ' autre(s) ligne(s) avec des valeurs saisies au milieu de formules.', reco: 'Voir ci-dessus.' });
    }

    // #REF! : critique si d'autres formules en dépendent, majeur si la cellule est isolée
    if (refs.length) {
      const cibles = refs.flatMap(([F, l]) => l.slice(0, 40).map((x) => ({ F, ref: x.split(' ')[0], dep: 0 })));
      for (const G of visibles) for (const c of G.cellules.values()) {
        if (c.f === null || !/[A-Z]\$?\d/.test(c.f)) continue;
        for (const k of cibles) if (!k.dep && dependDe(c.f, G === k.F, k.F.nom, k.ref)) k.dep = 1;
      }
      for (const [F, l] of refs) {
        const dep = cibles.filter((k) => k.F === F && k.dep).map((k) => k.ref);
        add({ axe: 1, sev: dep.length ? 'Critique' : 'Majeur', feuille: F.nom, cellules: lst(l), regle: 'FAST 3.03-11',
          constat: l.length + ' cellule(s) en #REF! : une référence a été détruite' + (dep.length ? ' ; d\'autres formules en dépendent (' + lst(dep, 4) + ').' : ' ; aucune autre formule n\'en dépend (cellule isolée).'),
          reco: dep.length ? 'Reconstruire la formule à partir de la ligne voisine, puis vérifier les résultats qui en dépendent.' : 'Supprimer ou reconstruire la cellule : elle ne pèse pas sur les résultats mais signale une suppression mal maîtrisée.' });
      }
    }

    // erreurs : origine ou propagation, et formules qui en dépendent (les erreurs se propagent dans Excel)
    if (erreursXl.length) {
      for (const e of erreursXl) { const [, col, row] = /([A-Z]+)(\d+)/.exec(e.adr); e.n = Z.colVersNum(col); e.r = +row; }
      for (const e of erreursXl) e.propagee = !!e.formule && erreursXl.some((o) => o !== e && dependDe(e.formule, o.F === e.F, o.feuille, o.adr));
      const aTester = erreursXl.slice(0, 80), feuillesErr = [...new Set(aTester.map((e) => e.F))];
      for (const G of visibles) {
        const autres = feuillesErr.filter((F) => F !== G).map((F) => F.nom);
        const local = feuillesErr.includes(G);
        for (const c of G.cellules.values()) {
          if (c.f === null || !/[A-Z]\$?\d/.test(c.f)) continue;
          if (!local && !autres.some((nom) => c.f.includes(nom))) continue;   // ne peut viser aucune feuille en erreur
          const refs = refsDe(c.f);
          for (const e of aTester) {
            if (e.deps.length >= 3 || (G === e.F && c.col + c.row === e.adr)) continue;
            if (refs.some((x) => (x.feuille ? x.feuille === e.feuille : G === e.F) && e.n >= x.n1 && e.n <= x.n2 && e.r >= x.r1 && e.r <= x.r2)) { e.dep = true; e.deps.push((G === e.F ? '' : G.nom + '!') + c.col + c.row); }
          }
        }
      }
    }

    /* ---- Axe 3 : SYSCOHADA ---- */
    const reperes = { CR: null, BI: null, TFT: null };
    for (const F of visibles) {
      const parCol = new Map();
      for (const c of F.cellules.values()) {
        const t = texte(c);
        if (!/^[A-Z]{2}$/.test(t)) continue;
        if (!parCol.has(c.n)) parCol.set(c.n, new Map());
        parCol.get(c.n).set(t, c.row);
      }
      for (const [n, codes] of parCol) {
        const cnt = (L) => L.filter((x) => codes.has(x)).length;
        for (const [k, L, seuil] of [['CR', CODES_CR, 8], ['BI', CODES_BI, 8], ['TFT', CODES_TFT, 6]]) {
          const c = cnt(L);
          if (c >= seuil && (!reperes[k] || c > reperes[k].nb)) reperes[k] = { feuille: F, col: n, codes, nb: c };
        }
      }
    }
    const absents = [['CR', 'compte de résultat (TA à XI)'], ['BI', 'bilan (AD à DZ)'], ['TFT', 'tableau des flux de trésorerie (ZA à ZH)']].filter(([k]) => !reperes[k]);
    if (absents.length) add({ axe: 2, sev: contexte.profil === 'projet' ? 'Mineur' : 'Majeur', feuille: '(classeur)', cellules: '', regle: 'SYSCOHADA révisé, états de synthèse',
      constat: 'États au format SYSCOHADA non trouvés : ' + absents.map((x) => x[1]).join(', ') + '. (Recherche des références de poste à deux lettres.)' +
        (contexte.profil === 'projet' ? ' Acceptable pour une analyse de bancabilité ; requis pour les comptes statutaires de la société de projet.' : ''),
      reco: 'Présenter les états avec les références officielles, alimentés par un mapping des lignes de calcul.' });
    const valeursLigne = (rep, code) => {
      if (!rep || !rep.codes.has(code)) return null;
      const r = rep.codes.get(code);
      const out = {};
      for (const c of rep.feuille.cellules.values()) if (c.row === r && c.n > rep.col && typeof c.v === 'number') out[c.n] = c.v;
      return out;
    };
    const comparer = (a, b, libelle, regle, f = (x, y) => x - y) => {
      if (!a || !b) return;
      const cols = Object.keys(a).filter((k) => k in b);
      const ecarts = cols.filter((k) => Math.abs(f(a[k], b[k])) > 0.5).map((k) => Z.numVersCol(+k) + ' (' + Math.round(f(a[k], b[k]) * 100) / 100 + ')');
      if (cols.length && ecarts.length) add({ axe: 2, sev: 'Critique', feuille: '(états)', cellules: lst(ecarts, 8), regle,
        constat: libelle + ' : écart sur ' + ecarts.length + ' colonne(s).', reco: 'Rechercher la ligne non mappée ou le flux manquant ; ne pas ajouter de ligne d\'équilibrage.' });
    };
    comparer(valeursLigne(reperes.BI, 'BZ'), valeursLigne(reperes.BI, 'DZ'), 'Bilan déséquilibré (BZ ≠ DZ)', 'SYSCOHADA révisé, bilan');
    comparer(valeursLigne(reperes.CR, 'XI'), valeursLigne(reperes.BI, 'CJ'), 'Résultat du CR (XI) différent du résultat au bilan (CJ)', 'SYSCOHADA révisé, CR et bilan');
    if (reperes.TFT && reperes.BI) {
      const zh = valeursLigne(reperes.TFT, 'ZH'), bt = valeursLigne(reperes.BI, 'BT'), dt = valeursLigne(reperes.BI, 'DT');
      if (zh && bt && dt) {
        const net = {};
        for (const k of Object.keys(bt)) if (k in dt) net[k] = bt[k] - dt[k];
        comparer(zh, net, 'Trésorerie du TFT (ZH) différente de BT − DT', 'SYSCOHADA révisé, TFT');
      }
    }
    if (reperes.CR && !['TN', 'TO', 'RO', 'RP'].some((c) => reperes.CR.codes.has(c))) add({ axe: 2, sev: 'Mineur', feuille: reperes.CR.feuille.nom, cellules: '',
      regle: 'SYSCOHADA révisé, CR', constat: 'Compte de résultat sans rubriques hors activités ordinaires (TN à RP).', reco: 'Ajouter la section HAO, même à zéro.' });
    const MARQUEURS = [
      [/\bIFRS\s?16\b|right[- ]of[- ]use|droits? d'utilisation|\bROU\b/i, 'Retraitement IFRS 16 (droit d\'utilisation).',
        'SYSCOHADA révisé : seule la location-acquisition est inscrite au bilan (immobilisation + dette DB) ; la location simple reste en charges (RH).', 'Mineur'],
      [/imp[ôo]ts? diff[ée]r[ée]s?|deferred tax/i, 'Impôt différé.', 'Pas d\'impôt différé dans les comptes individuels SYSCOHADA (réservé aux comptes consolidés).', 'Majeur'],
      [/\bIFRS\s?(9|15)\b|\bIAS\s?\d+/i, 'Références IFRS 9 / IFRS 15 / IAS.', 'Vérifier que chaque retraitement a un traitement SYSCOHADA documenté.', 'Observation'],
      [/\bEBITDA\b/i, 'Indicateur EBITDA.', 'Le solde SYSCOHADA est l\'excédent brut d\'exploitation (XD), dont la définition diffère.', 'Observation'],
    ];
    for (const [re, constat, reco, sev] of MARQUEURS) {
      const ou = [];
      for (const F of visibles) for (const c of F.cellules.values()) if (typeof c.v === 'string' && c.f === null && re.test(c.v)) ou.push(F.nom + '!' + c.col + c.row);
      if (ou.length) add({ axe: 2, sev, feuille: [...new Set(ou.map((x) => x.split('!')[0]))].join(', '), cellules: lst(ou, 6), regle: 'SYSCOHADA révisé', constat, reco });
    }

    /* ---- Axe 4 : cohérence économique (signaux) ---- */
    for (const F of visibles) {
      const rows = lignesDe(F);
      const ent = enteteAnnees(F);
      const figees = [];
      const sauts = [];
      for (const [r, cs] of rows) {
        // séries figées : au moins 5 valeurs saisies identiques et non nulles, consécutives
        let run = 1;
        for (let i = 1; i < cs.length; i++) {
          const a = cs[i - 1], b = cs[i];
          if (estNombre(a) && estNombre(b) && b.n === a.n + 1 && a.v === b.v && a.v !== 0) run++;
          else run = 1;
          if (run === 5) { figees.push(cs[i].col + r + ' « ' + (libelleLigne(F, r) || 'ligne ' + r) + ' »'); break; }
        }
        const lib = libelleLigne(F, r);
        if (ent && /chiffre d'affaires|revenue|^ventes|^total ventes|\bCA\b/i.test(lib) && !/croissance|growth|marge|margin|ratio|%|\/|jours|days|intensity|to revenue/i.test(lib)) {
          const nums = cs.filter((c) => typeof c.v === 'number' && ent.colonnes.includes(c.n));
          for (let i = 1; i < nums.length; i++) {
            const a = nums[i - 1].v, b = nums[i].v;
            if (nums[i].n === nums[i - 1].n + 1 && Math.abs(a) > 1e-9 && (b / a - 1 > 1 || b / a - 1 < -0.5)) {
              sauts.push(nums[i].col + r + ' (' + Math.round((b / a - 1) * 100) + ' %)');
            }
          }
        }
      }
      if (figees.length) add({ axe: 3, sev: 'Observation', feuille: F.nom, cellules: lst(figees, 5), regle: 'Prompt maître, axe 4',
        constat: figees.length + ' série(s) saisie(s) à valeur constante sur au moins 5 périodes.', reco: 'Vérifier que l\'hypothèse ne devrait pas évoluer (inflation, volumes, montée en charge).' });
      if (sauts.length) add({ axe: 3, sev: 'Observation', feuille: F.nom, cellules: lst(sauts, 6), regle: 'Prompt maître, axe 4',
        constat: 'Variation du chiffre d\'affaires supérieure à +100 % ou inférieure à −50 % d\'une période à l\'autre.', reco: 'Justifier par un inducteur (mise en service, acquisition) ou corriger.' });
    }

    // contexte : un usage externe durcit l'axe 3
    if (contexte.externe) for (const s of S) if (s.axe === 2 && s.sev === 'Majeur') { s.sev = 'Critique'; s.note = 'Durci : usage externe (prêteur, investisseur).'; }

    const ordre = (s) => SEVERITES.indexOf(s.sev) * 10 + s.axe;
    S.sort((a, b) => ordre(a) - ordre(b));
    S.forEach((s, i) => { s.id = 'R-' + String(i + 1).padStart(2, '0'); });
    return { signaux: S, stats, erreurs: erreursXl.map(({ F, n, r, ...e }) => e), nomsCasses: C.noms.filter((x) => /#REF!/.test(x.cible)).map((x) => x.nom), reperes: Object.fromEntries(Object.entries(reperes).map(([k, v]) => [k, v ? v.feuille.nom : null])), feuilles: visibles.map((F) => F.nom) };
  }

  function synthese(A) {
    const actifs = A.signaux.filter((s) => s.statut !== 'écarté');
    const compte = (sev, axe) => actifs.filter((s) => s.sev === sev && (axe === undefined || s.axe === axe)).length;
    const notes = AXES.map((_, a) => {
      const p = actifs.filter((s) => s.axe === a).reduce((t, s) => t + POIDS[s.sev], 0);
      return Math.max(1, Math.round((5 - p) * 2) / 2);
    });
    const nb = Object.fromEntries(SEVERITES.map((s) => [s, compte(s)]));
    const verdict = nb.Critique ? 'Non fiable en l\'état' : nb.Majeur ? 'Utilisable sous réserve des corrections' : 'Fiable pour l\'usage prévu, sous réserve des points à confirmer';
    const ton = nb.Critique ? 'warn' : nb.Majeur ? 'accent' : 'green';
    // deux lectures : la mécanique du classeur (axes 1 à 3) et le projet lui-même (axe 4)
    const meca = actifs.filter((s) => s.axe < 3), eco = actifs.filter((s) => s.axe === 3);
    const n = (L, sev) => L.filter((s) => s.sev === sev).length;
    const modele = n(meca, 'Critique') ? ['Non fiable en l\'état', 'warn'] : n(meca, 'Majeur') ? ['Utilisable sous réserve des corrections', 'accent'] : ['Fiable pour l\'usage prévu', 'green'];
    const projet = n(eco, 'Critique') ? ['Fragile : conditions préalables à lever', 'warn'] : n(eco, 'Majeur') ? ['Défendable sous conditions', 'accent'] : ['Solide au regard des points vérifiés', 'green'];
    const carte = {};
    for (const s of actifs) {
      for (const f of String(s.feuille).split(', ')) {
        const k = f || '(classeur)';
        carte[k] = carte[k] || [0, 0, 0, 0, 0];
        carte[k][s.axe]++;
        if (s.sev === 'Critique' || s.sev === 'Majeur') carte[k][4]++;
      }
    }
    return { actifs, nb, notes, verdict, ton, carte, modele: { verdict: modele[0], ton: modele[1], nb: Object.fromEntries(SEVERITES.map((x) => [x, n(meca, x)])) },
      projet: { verdict: projet[0], ton: projet[1], nb: Object.fromEntries(SEVERITES.map((x) => [x, n(eco, x)])) } };
  }

  /* ------------------------------------------------------------------ */
  /* Export du registre (xlsx écrit à la main) et de la synthèse (Markdown) */
  /* ------------------------------------------------------------------ */
  function feuilleXml(lignes, largeurs) {
    const cols = largeurs ? '<cols>' + largeurs.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' : '';
    const rows = lignes.map((l, i) => '<row r="' + (i + 1) + '">' + l.map((v, j) => {
      const ref = Z.numVersCol(j + 1) + (i + 1);
      const st = i === 0 ? ' s="1"' : ' s="2"';
      if (v === null || v === undefined || v === '') return '<c r="' + ref + '"' + st + '/>';
      if (typeof v === 'number') return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>';
      return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + Z.echapperXml(v) + '</t></is></c>';
    }).join('') + '</row>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      cols + '<sheetData>' + rows + '</sheetData></worksheet>';
  }

  async function classeur(feuilles) {
    const ns = 'http://schemas.openxmlformats.org';
    const f = new Map();
    f.set('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="' + ns + '/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      feuilles.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>');
    f.set('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + ns + '/package/2006/relationships"><Relationship Id="rId1" Type="' + ns + '/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    f.set('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' + ns + '/spreadsheetml/2006/main" xmlns:r="' + ns + '/officeDocument/2006/relationships"><sheets>' +
      feuilles.map((x, i) => '<sheet name="' + Z.echapperXml(x.nom) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
    f.set('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + ns + '/package/2006/relationships">' +
      feuilles.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + ns + '/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (feuilles.length + 1) + '" Type="' + ns + '/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    f.set('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' + ns + '/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF18181B"/></patternFill></fill></fills>' +
      '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/>' +
      '<xf fontId="1" fillId="2" applyFont="1" applyFill="1"><alignment vertical="top" wrapText="1"/></xf><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>');
    feuilles.forEach((x, i) => f.set('xl/worksheets/sheet' + (i + 1) + '.xml', feuilleXml(x.lignes, x.largeurs)));
    return Z.ecrireZip(f);
  }

  async function exporterRegistre(A, meta = {}) {
    const Sy = synthese(A);
    const syn = [['Rubrique', 'Valeur'], ['Classeur revu', meta.fichier || ''], ['Date de la revue', meta.date || ''], ['Finalité', meta.finalite || ''],
      ['Verdict — mécanique du modèle', Sy.modele.verdict], ['Verdict — projet (axe 4' + (meta.referentiel ? ', référentiel ' + meta.referentiel : '') + ')', Sy.projet.verdict], ['Verdict global', Sy.verdict], ...AXES.map((a, i) => ['Note — ' + a + ' (/5)', Sy.notes[i]]), ...SEVERITES.map((s) => ['Constats ' + s.toLowerCase() + 's', Sy.nb[s]]),
      ['Constats écartés par l\'analyste', A.signaux.length - Sy.actifs.length], ['Feuilles', A.stats.feuilles], ['Formules', A.stats.formules],
      ['Valeurs saisies', A.stats.constantes], ['Cellules en erreur', A.stats.erreurs],
      ['Méthode', 'Signaux automatiques (modele43) sur la grille du Mode B, à confirmer par l\'analyste. Le classeur n\'a pas été modifié.']];
    const reg = [['N°', 'Axe', 'Sévérité', 'Statut', 'Feuille', 'Cellule(s)', 'Constat', 'Preuve', 'Règle', 'Recommandation', 'Note de l\'analyste'],
      ...A.signaux.map((s) => [s.id, AXES[s.axe], s.sev, s.statut, s.feuille, s.cellules, s.constat, s.preuve || '', s.regle, s.reco, s.note || ''])];
    const ch = [['Feuille', ...AXES, 'Total', 'dont critiques et majeurs'],
      ...Object.entries(Sy.carte).map(([k, v]) => [k, v[0], v[1], v[2], v[3], v[0] + v[1] + v[2] + v[3], v[4]])];
    return classeur([
      { nom: 'Synthèse', lignes: syn, largeurs: [38, 90] },
      { nom: 'Registre', lignes: reg, largeurs: [7, 22, 11, 9, 18, 30, 60, 50, 22, 55, 30] },
      { nom: 'Carte_chaleur', lignes: ch, largeurs: [24, 14, 14, 14, 14, 10, 14] },
      ...(meta.feuilles || []),
    ]);
  }

  function markdown(A, meta = {}) {
    const Sy = synthese(A);
    const l = [];
    l.push('# Synthèse de revue : « ' + (meta.fichier || 'classeur') + ' »', '');
    l.push('**Mode B (revue).** Revue automatique modele43 du ' + (meta.date || '') + ', à confirmer par l\'analyste. Le classeur n\'a pas été modifié.', '');
    l.push('## Verdict', '', (meta.finalite ? 'Finalité déclarée : ' + meta.finalite + '.' : ''), '',
      '- **Mécanique du modèle** (axes 1 à 3) : ' + Sy.modele.verdict + '.',
      '- **Projet** (axe 4' + (meta.referentiel ? ', référentiel « ' + meta.referentiel + ' »' : '') + ') : ' + Sy.projet.verdict + '.', '');
    l.push('| Axe | Note /5 | Constats |', '|---|---|---|');
    AXES.forEach((a, i) => l.push('| ' + a + ' | ' + Sy.notes[i] + ' | ' + Sy.actifs.filter((s) => s.axe === i).length + ' |'));
    l.push('', '**Constats par sévérité :** ' + SEVERITES.map((s) => Sy.nb[s] + ' ' + s.toLowerCase() + (Sy.nb[s] > 1 ? 's' : '')).join(', ') + '.', '');
    const prio = Sy.actifs.filter((s) => s.sev === 'Critique' || s.sev === 'Majeur').slice(0, 5);
    if (prio.length) {
      l.push('## Corrections prioritaires', '');
      prio.forEach((s, i) => l.push((i + 1) + '. **' + s.id + ' — ' + s.feuille + (s.cellules ? ' (' + s.cellules + ')' : '') + '** : ' + s.constat + ' ' + s.reco));
      l.push('');
    }
    if (meta.sections) l.push(...meta.sections, '');
    l.push('## Carte de chaleur', '', '| Feuille | ' + AXES.map((a, i) => 'Axe ' + (i + 1)).join(' | ') + ' | dont critiques et majeurs |', '|---|---|---|---|---|---|');
    for (const [k, v] of Object.entries(Sy.carte)) l.push('| ' + k + ' | ' + v.slice(0, 4).join(' | ') + ' | ' + v[4] + ' |');
    l.push('', '## Périmètre et limites', '',
      '- ' + A.stats.feuilles + ' feuilles, ' + A.stats.formules + ' formules et ' + A.stats.constantes + ' valeurs saisies lues.',
      '- Les valeurs sont celles enregistrées dans le fichier (dernier calcul d\'Excel) ; le classeur n\'est pas recalculé.',
      '- L\'axe 4 (cohérence économique) ne produit que des signaux : il demande le jugement de l\'analyste.',
      '- Taux fiscaux non vérifiés : à confirmer avec le Code général des impôts et la loi de finances en vigueur.');
    return l.join('\n');
  }

  const api = { AXES, SEVERITES, lireClasseur, analyser, synthese, exporterRegistre, markdown, normaliser, constantes, profondeurSi, decaler, classeur, dependDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.M43 = racine.M43 || {};
  racine.M43.revue = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
