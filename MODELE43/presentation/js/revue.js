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
    const calcul = { manuel: !!(calc && /calcMode="manual"/.test(calc[0])), sansRecalculEnregistrement: !!(calc && /calcOnSave="(0|false)"/.test(calc[0])) };
    return { feuilles, noms, iteratif, liensExternes, macros, calcul };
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
    const dim = (/<dimension ref="([^"]+)"/.exec(xml.slice(0, 4000)) || [])[1] || '';
    return { cellules, fusions, dim };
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
      if (t && !/^[A-Z]{2}$/.test(t) && !/^#/.test(t) && !(/^\S+$/.test(t) && /\d/.test(t))) return t.length > 70 ? t.slice(0, 67) + '…' : t;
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

  /* ------------------------------------------------------------------ */
  /* Outils pour des constats lisibles                                    */
  /* ------------------------------------------------------------------ */
  const sansXlfn = (f) => String(f || '').replace(/_xlfn\.(_xlws\.)?|_xlpm\./g, '');
  const court = (f, n = 160) => { const t = sansXlfn(f); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const sansDollar = (t) => String(t).replace(/\$/g, '');
  const nb = (n) => {
    const x = typeof n === 'number' && !Number.isInteger(n) ? Math.round(n * 100) / 100 : n;
    const [e, d] = String(x).split('.');
    return e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (d ? ',' + d : '');
  };
  const pl = (n, s, p) => n + ' ' + (n > 1 ? (p || s + 's') : s);
  const posDe = (a) => { const m = /([A-Z]+)(\d+)/.exec(a); return { n: Z.colVersNum(m[1]), r: +m[2] }; };

  // liste de cellules → plages compactes (« O51:HU57, T211:V211 »)
  function compacter(cells, max = 6) {
    const parL = new Map();
    for (const { r, n } of cells) { if (!parL.has(r)) parL.set(r, []); parL.get(r).push(n); }
    const segs = [];
    for (const r of [...parL.keys()].sort((a, b) => a - b)) {
      const ns = [...new Set(parL.get(r))].sort((a, b) => a - b);
      const fin = (a, b) => {
        const x = segs.find((y) => y.r2 === r - 1 && y.n1 === a && y.n2 === b);
        if (x) x.r2 = r; else segs.push({ r1: r, r2: r, n1: a, n2: b });
      };
      let d = ns[0], p = ns[0];
      for (let i = 1; i <= ns.length; i++) {
        if (i < ns.length && ns[i] === p + 1) { p = ns[i]; continue; }
        fin(d, p);
        if (i < ns.length) d = p = ns[i];
      }
    }
    const t = segs.map((x) => Z.numVersCol(x.n1) + x.r1 + (x.n1 === x.n2 && x.r1 === x.r2 ? '' : ':' + Z.numVersCol(x.n2) + x.r2));
    return t.slice(0, max).join(', ') + (t.length > max ? ' … (+' + (t.length - max) + ' plages)' : '');
  }

  // arguments d'un appel de fonction (parenthèse ouvrante en position i) ; chaînes et noms de feuilles masqués
  function argsAppel(f, m, i) {
    const out = [];
    let d = 0, deb = i + 1;
    for (let k = i; k < m.length; k++) {
      const ch = m[k];
      if (ch === '(' || ch === '{') d++;
      else if (ch === ')' || ch === '}') { d--; if (d === 0) { out.push(f.slice(deb, k)); return out; } }
      else if (ch === ',' && d === 1) { out.push(f.slice(deb, k)); deb = k + 1; }
    }
    return null;
  }
  function appels(f, noms) {
    const m = masquerChaines(f).replace(/'(?:[^']|'')+'!/g, (x) => 'X'.repeat(x.length - 1) + '!');
    const out = [], re = /(?<![\w.])(?:_xlfn\.)?([A-Z][A-Z0-9.]*)\(/g;
    let x;
    while ((x = re.exec(m))) if (noms.includes(x[1])) { const a = argsAppel(f, m, x.index + x[0].length - 1); if (a) out.push({ nom: x[1], args: a }); }
    return out;
  }
  const RE_PLAGE = /^\s*((?:'(?:[^']|'')+'|[A-Za-z_À-ɏ][\w.À-ɏ]*)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?\s*$/;
  function plage(t) {
    const x = RE_PLAGE.exec(t);
    if (!x) return null;
    const a = Z.colVersNum(x[2]), b = x[4] ? Z.colVersNum(x[4]) : a, r1 = +x[3], r2 = x[5] ? +x[5] : r1;
    const n1 = Math.min(a, b), n2 = Math.max(a, b), ra = Math.min(r1, r2), rb = Math.max(r1, r2);
    const sansF = t.replace(/^.*!/, '').replace(/\s/g, '');
    return { feuille: x[1] ? x[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null, n1, n2, r1: ra, r2: rb, h: rb - ra + 1, w: n2 - n1 + 1,
      gaucheFixe: /^\$[A-Z]/.test(sansF), droiteRelative: /:[A-Z]/.test(sansF), txt: sansDollar(t.trim()) };
  }
  // SOMME.SI : la plage à sommer a-t-elle la forme et la position de la plage de critères ?
  function defautSommeSi(cr, sr) {
    if (!cr || !sr) return null;
    const meme = (cr.feuille || '') === (sr.feuille || '');
    if (cr.w === 1 && cr.h === 1) return sr.w > 1 || sr.h > 1 ? 'taille' : null;
    if (cr.h === 1) {
      if (sr.h > 1) return 'orientation';
      if (meme && cr.n1 !== sr.n1 && (Math.abs(cr.n1 - sr.n1) < Math.max(cr.w, sr.w) || cr.w !== sr.w)) return 'decalage';
      return cr.w !== sr.w ? 'taille' : null;
    }
    if (cr.w === 1) {
      if (sr.w > 1) return sr.h === 1 ? 'orientation' : 'colonnes';
      if (meme && cr.r1 !== sr.r1 && (Math.abs(cr.r1 - sr.r1) < Math.max(cr.h, sr.h) || cr.h !== sr.h)) return 'decalage';
      return cr.h !== sr.h ? 'taille' : null;
    }
    return cr.h !== sr.h || cr.w !== sr.w ? 'taille' : null;
  }
  // cellules non nulles de la plage à sommer qu'Excel ignore (hors de la forme des critères)
  function nonLues(sr, cr, G) {
    if (!G) return null;
    let k = 0, vus = 0;
    for (let r = sr.r1; r <= sr.r2; r++) for (let n = sr.n1; n <= sr.n2; n++) {
      if (r < sr.r1 + cr.h && n < sr.n1 + cr.w) continue;
      if (++vus > 250000) return k;
      const c = G.cellules.get(Z.numVersCol(n) + r);
      if (c && typeof c.v === 'number' && c.v !== 0) k++;
    }
    return k;
  }
  // SI(x = 0 ; … ; a / b) : la cellule testée est-elle le dénominateur ?
  function gardes(f) {
    const out = [];
    for (const { args } of appels(f, ['IF'])) {
      if (args.length < 2) continue;
      const g = /^\s*\(?\s*(\$?[A-Z]{1,3}\$?\d+)\s*(=|<>|>|<|>=|<=)\s*0\s*\)?\s*$/.exec(args[0]);
      if (!g) continue;
      const den = [];
      for (const a of args.slice(1)) for (const x of masquerChaines(a).matchAll(/\/\s*(\$?[A-Z]{1,3}\$?\d+)(?![\w(!:])/g)) den.push(sansDollar(x[1]));
      if (den.length) out.push({ teste: sansDollar(g[1]), den: [...new Set(den)] });
    }
    return out;
  }
  // somme au premier niveau, sans division (ratio obtenu par addition)
  function sommeSansDivision(f) {
    const m = masquerChaines(f);
    if (m.includes('/')) return false;
    let d = 0, plus = 0;
    for (const ch of m) { if (ch === '(' || ch === '{') d++; else if (ch === ')' || ch === '}') d--; else if (ch === '+' && d === 0) plus++; }
    return plus >= 1 && refsDe(f).length >= 2;
  }
  // différences entre la formule d'une cellule et celle qu'elle aurait si la formule de la ligne était recopiée
  const RE_TOK = /(?:'(?:[^']|'')+'!|[A-Za-z_À-ɏ][\w.À-ɏ]*!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?(?![\w(])|"(?:[^"]|"")*"|[A-Za-z_][\w.]*\(?|\d+(?:\.\d+)?(?:E[+-]?\d+)?%?|<>|<=|>=|\S/g;
  function ecarts(a, b) {
    const A = a.match(RE_TOK) || [], B = b.match(RE_TOK) || [];
    let i0 = 0;
    while (i0 < A.length && i0 < B.length && A[i0] === B[i0]) i0++;
    let ja = A.length, jb = B.length;
    while (ja > i0 && jb > i0 && A[ja - 1] === B[jb - 1]) { ja--; jb--; }
    const a2 = A.slice(i0, ja), b2 = B.slice(i0, jb), n = a2.length, m = b2.length;
    let H = [];
    if (n * m > 90000) H = [{ ici: a2, attendu: b2 }];
    else {
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a2[i] === b2[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0, cur = null;
      while (i < n || j < m) {
        if (i < n && j < m && a2[i] === b2[j]) { if (cur) H.push(cur); cur = null; i++; j++; }
        else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) (cur = cur || { ici: [], attendu: [] }).attendu.push(b2[j++]);
        else (cur = cur || { ici: [], attendu: [] }).ici.push(a2[i++]);
      }
      if (cur) H.push(cur);
    }
    const H2 = H.map((h) => ({ ici: h.ici.join(''), attendu: h.attendu.join('') })).filter((h) => /[^()\s,]/.test(h.ici + h.attendu));
    const diff = H.reduce((t, h) => t + Math.max(h.ici.length, h.attendu.length), 0);
    H2.part = diff / Math.max(1, A.length, B.length);   // part de la formule qui diffère
    return H2;
  }
  // retire les parenthèses orphelines aux bords d'un extrait de formule
  function equilibrer(t) {
    let x = t.trim().replace(/^[,;]+|[,;(]+$/g, '');
    const n = (c) => x.split(c).length - 1;
    while (x.startsWith(')')) x = x.slice(1);
    while (n(')') > n('(') && x.endsWith(')')) x = x.slice(0, -1);
    while (n('(') > n(')') && x.startsWith('(')) x = x.slice(1);
    return x.trim();
  }
  function expliquerEcart(ex, maj) {
    const attendu = decaler(maj.f, ex.row - maj.row, ex.n - maj.n);
    const H = ecarts(ex.f, attendu);
    if (!H.length) return '';
    if (H.part > 0.5) return 'la formule est d\'une autre nature que celle du reste de la ligne (voir les deux formules ci-dessous)';
    const propre = (t) => { const x = equilibrer(sansDollar(sansXlfn(t))); return x.length > 70 ? x.slice(0, 69) + '…' : x; };
    const dec = H.map((h) => { const p = plage(h.ici), q = plage(h.attendu); return p && q && p.n1 === q.n1 && p.n2 === q.n2 && p.h === q.h && (p.feuille || '') === (q.feuille || '') ? p.r1 - q.r1 : null; });
    if (dec.every((x) => x !== null && x === dec[0] && x !== 0)) {
      return 'les références sont décalées de ' + pl(Math.abs(dec[0]), 'ligne') + ' vers le ' + (dec[0] > 0 ? 'bas' : 'haut') + ' (« ' + propre(H[0].ici) + ' » au lieu de « ' + propre(H[0].attendu) + ' »)';
    }
    const phr = [];
    for (const h of H) {
      const t = !h.attendu.replace(/[()]/g, '') ? 'terme en plus « ' + propre(h.ici) + ' »'
        : !h.ici.replace(/[()]/g, '') ? 'il manque « ' + propre(h.attendu) + ' »' : '« ' + propre(h.ici) + ' » au lieu de « ' + propre(h.attendu) + ' »';
      const o = phr.find((y) => y.t === t);
      if (o) o.n++; else phr.push({ t, n: 1 });
    }
    return phr.slice(0, 3).map((y) => y.t + (y.n > 1 ? ' (' + y.n + ' fois)' : '')).join(' ; ') + (phr.length > 3 ? ' ; et ' + pl(phr.length - 3, 'autre écart', 'autres écarts') : '');
  }

  /* Thèmes, priorités et types de feuille, sur le modèle d'un registre de questions-réponses de revue */
  const THEMES = {
    ERR: 'Erreur / référence cassée', COH: 'Cohérence des formules', BP: 'Bonne pratique de modélisation', OPT: 'Optimisation et volumétrie',
    SRC: 'Traçabilité des hypothèses', CPT: 'Conformité comptable (SYSCOHADA révisé)', FIS: 'Conformité fiscale', ECO: 'Cohérence économique et sectorielle',
  };
  const PRIORITES = { 'Élevée': 'Erreur ou non-conformité à corriger', Moyenne: 'Ajustement ou point de conformité à traiter', Faible: 'Pour information ou amélioration' };
  const PRIO_SEV = { Critique: 'Élevée', Majeur: 'Moyenne', Mineur: 'Faible', Observation: 'Faible' };
  const SUIVIS = ['Ouvert', 'En attente', 'Partiellement traité', 'Fermé'];
  function typeFeuille(nom) {
    const t = String(nom || '');
    if (!t || /^\(/.test(t) || t.includes(', ')) return 'Transversal';
    if (/^(hyp|inp|input|param|donn|data|hist|sc[ée]n)|input|hypoth/i.test(t)) return 'Input';
    if (/^(tdb|output|synth|dashboard|r[ée]sum|graph|base graph|navig|sommaire|couverture|cover|sensib)|output|tableau de bord|etats? fi|analyse fin|ratios?$/i.test(t)) return 'Output';
    return 'Calcul';
  }
  function themeDe(s) {
    const r = s.regle || '';
    if (s.axe === 2) return 'CPT';
    if (s.axe === 3) return /\bTVA\b|imp[ôo]t|fiscal|\bIS\b|\bIMF\b|patente|douane|taxe|retenue/i.test(s.constat || '') ? 'FIS' : 'ECO';
    if (s.erreurXl || /#REF!|en erreur/.test(s.constat || '') && r === 'FAST 3.03-11' && !/SIERREUR|ESTERREUR/.test(s.constat || '')) return 'ERR';
    if (/^FAST 3\.02/.test(r)) return 'COH';
    if (/^FAST (3\.03-01|3\.03-09|4\.01-03)|^FAST 1\.01$/.test(r)) return 'OPT';
    if (/axe 4/.test(r)) return /s[ée]rie|saisie/.test(s.constat || '') ? 'SRC' : 'ECO';
    return 'BP';
  }
  // complète un constat (moteur, référentiel ou analyste) pour le registre
  // titre court d'un point (une ligne, lisible dans une liste)
  const TITRES = [
    [/plages SOMME\.SI/, (c) => /décalées/.test(c) ? 'SOMME.SI : plages décalées' : /mal orienté/.test(c) ? 'SOMME.SI mal orienté' : /qu'une colonne/.test(c) ? 'SOMME.SI : une seule colonne lue' : 'SOMME.SI : plages de tailles différentes'],
    [/#REF! dans une formule/, (c) => /SIERREUR/.test(c) ? '#REF! masqué par SIERREUR' : '#REF! dans une branche non calculée'],
    [/garde de division/, () => 'Division par zéro : la protection teste la mauvaise ligne'],
    [/somme de ratios/, () => 'Ratios additionnés'],
    [/libellé recopié/, () => 'Même libellé sur des lignes différentes'],
    [/autoréférence/, () => 'Cellule qui se lit elle-même'],
    [/zone utilisée/, () => 'Zone utilisée bien plus large que le contenu'],
    [/fonctions Excel 365/, () => 'Fonctions réservées à Excel 365'],
    [/feuilles jumelles/, () => 'Feuilles en double (une par phase)'],
    [/somme de cellules vides/, () => 'Totaux de cellules vides, non utilisés'],
    [/recalcul/, (c) => /macros/.test(c) ? 'Macros et enregistrement sans recalcul' : 'Enregistré sans recalcul'],
  ];
  function titreDe(s) {
    const c = String(s.constat || ''), r = String(s.regle || '');
    for (const [re, f] of TITRES) if (re.test(r)) return f(c);
    if (s.erreurXl) { const m = c.match(/#[A-Z0-9/]+[!?]?/g); return 'Cellule en erreur' + (m ? ' ' + [...new Set(m)].slice(0, 2).join(', ') : ''); }
    if (/^Contrôle neutralisé/.test(c)) return 'Contrôle neutralisé par une saisie';
    const lm = c.match(/^Ligne « (.{1,48}?) »/) || c.match(/^(Ligne \d+)/), lib = lm ? ' · ' + lm[1] : '';
    if (/n'(?:a|ont) pas la même formule/.test(c)) return (/« [<>]=? » au lieu/.test(c) ? 'Comparaison qui change en cours de ligne' :
      /références sont décalées/.test(c) ? 'Références décalées en cours de ligne' : /terme en plus|il manque/.test(c) ? 'Terme en plus ou en moins en cours de ligne' :
      /autre nature/.test(c) ? 'Formule d\'une autre nature en cours de ligne' : /au lieu de/.test(c) ? 'Autre référence en cours de ligne' : 'Formule qui change en cours de ligne') + lib;
    if (/saisie à la main au milieu/.test(c)) return 'Valeur saisie au milieu de formules' + lib;
    if (/changent en cours de ligne/.test(c)) return 'Autres ruptures de formule (non détaillées)';
    // à défaut : la première proposition du constat
    let t = c.replace(/\s+\([^)]*\)/g, '').split(/(?<=[^0-9])\. /)[0].replace(/\.$/, '');
    if (t.length > 80) t = t.split(/\s:\s/)[0];
    t = t.replace(/ dans \d[\d  ]* feuilles?,? ?(surtout .*)?$/, '');
    if (t.length > 80) t = t.slice(0, 78).replace(/\s+\S*$/, '') + '…';
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function qualifier(s) {
    if (!s.titre) s.titre = titreDe(s);
    if (!s.theme) s.theme = themeDe(s);
    if (!s.prio) s.prio = PRIO_SEV[s.sev] || 'Faible';
    if (!s.type) s.type = typeFeuille(s.feuille);
    if (!s.suivi) s.suivi = 'Ouvert';
    if (s.reponse === undefined) s.reponse = '';
    return s;
  }
  // fonctions apparues avec Excel 365 / 2021 (et 2019), noms français entre parenthèses
  const FX365 = { XLOOKUP: 'RECHERCHEX', XMATCH: 'EQUIVX', UNIQUE: 'UNIQUE', FILTER: 'FILTRE', SORT: 'TRIER', SORTBY: 'TRIERPAR', SEQUENCE: 'SEQUENCE', LET: 'LET', LAMBDA: 'LAMBDA',
    RANDARRAY: 'TABLEAU.ALEA', VSTACK: 'ASSEMB.V', HSTACK: 'ASSEMB.H', TAKE: 'PRENDRE', DROP: 'EXCLURE', CHOOSECOLS: 'CHOISIRCOLS', CHOOSEROWS: 'CHOISIRLIGNES', TEXTSPLIT: 'FRACTIONNER.TEXTE',
    TEXTBEFORE: 'TEXTE.AVANT', TEXTAFTER: 'TEXTE.APRES', TOCOL: 'ORGA.COLS', TOROW: 'ORGA.LIGNES', MAP: 'MAP', REDUCE: 'REDUCE', SCAN: 'SCAN', BYROW: 'BYROW', BYCOL: 'BYCOL', MAKEARRAY: 'MAKEARRAY' };
  const FX2019 = { IFS: 'SI.CONDITIONS', MAXIFS: 'MAX.SI.ENS', MINIFS: 'MIN.SI.ENS', SWITCH: 'SI.MULTIPLE', CONCAT: 'CONCAT', TEXTJOIN: 'JOINDRE.TEXTE' };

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
        add({ axe: 0, sev: 'Mineur', feuille: F.nom, cellules: lst(F.fusions, 8), regle: 'FAST 4.02-02', theme: 'BP',
          constat: pl(F.fusions.length, 'plage de cellules fusionnées', 'plages de cellules fusionnées') + '.',
          impact: 'Les cellules fusionnées gênent la recopie des formules, le tri et la sélection de colonnes entières.',
          reco: 'Remplacer par « Centrer sur plusieurs colonnes ».', masse: { n: F.fusions.length, quoi: ['plage de cellules fusionnées', 'plages de cellules fusionnées'], ex: F.fusions.slice(0, 3) } });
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
    const kc = C.calcul || {};
    if (C.macros || kc.manuel || kc.sansRecalculEnregistrement) {
      const parts = [];
      if (C.macros) parts.push('contient des macros VBA');
      if (kc.manuel) parts.push('est réglé en calcul manuel');
      if (kc.sansRecalculEnregistrement) parts.push('s\'enregistre sans recalcul');
      const grave = (C.macros && kc.sansRecalculEnregistrement) || kc.manuel;
      add({ axe: 0, sev: grave ? 'Majeur' : 'Observation', prio: grave ? 'Élevée' : 'Faible', theme: 'OPT', feuille: '(classeur)', cellules: '',
        regle: kc.manuel || kc.sansRecalculEnregistrement ? 'Contrôle modele43 · recalcul' : 'FAST 1.01',
        constat: 'Le classeur ' + parts.join(', ').replace(/, ([^,]*)$/, ' et $1') + '.',
        impact: grave ? 'Les valeurs enregistrées (celles qu\'un lecteur voit à l\'ouverture, et celles que lit cette revue) peuvent ne pas correspondre aux hypothèses saisies. Si des macros copient-collent des résultats (sculpture de la dette, scénarios), ces valeurs ne se mettent pas à jour d\'elles-mêmes.'
          : 'Un calcul qui dépend d\'une macro n\'est ni visible ni traçable dans les formules.',
        reco: 'Documenter chaque macro (rôle, moment où la lancer) dans un journal, activer le recalcul avant enregistrement et relancer les macros avant toute lecture des résultats. Idéalement, remplacer les copier-coller par des formules.' });
    }
    const nomsCasses = C.noms.filter((x) => /#REF!/.test(x.cible)).map((x) => x.nom);
    if (C.noms.length > 30) add({ axe: 0, sev: 'Observation', feuille: '(classeur)', cellules: '', regle: 'FAST 3.05', theme: 'BP',
      constat: C.noms.length + ' noms définis' + (nomsCasses.length ? ', dont ' + nomsCasses.length + ' cassés (' + lst(nomsCasses, 4) + ')' : '') + '.',
      impact: 'Un grand nombre de noms rend les formules difficiles à suivre ; un nom cassé renvoie #REF! dès qu\'une formule l\'utilise.', reco: 'Supprimer les noms inutiles ou cassés.' });
    else if (C.noms.some((x) => /#REF!/.test(x.cible))) add({ axe: 1, sev: 'Mineur', feuille: '(classeur)', cellules: C.noms.filter((x) => /#REF!/.test(x.cible)).map((x) => x.nom).join(', '),
      regle: 'FAST 3.05', constat: 'Noms définis pointant vers #REF!.', reco: 'Supprimer les noms cassés.' });

    /* ---- Axe 2 : intégrité mécanique ---- */
    if (C.iteratif) add({ axe: 1, sev: 'Majeur', feuille: '(classeur)', cellules: '', regle: 'FAST 1.01-11',
      constat: 'Le calcul itératif est activé : le modèle tolère des références circulaires.', reco: 'Supprimer la circularité (intérêts sur solde d\'ouverture ou moyen) puis désactiver l\'itératif.' });
    const refs = [];
    const erreursXl = [];   // détail cellule par cellule, pour l'affichage
    const errListes = [], fx = {}, fantomes = [], videsCand = [];
    for (const F of visibles) {
      const rows = lignesDe(F);
      let nf = 0, nc = 0, ncs = 0, maxN = 0;
      const err = { ref: [], autres: [] };
      const cst = [], longues = [], si = [], mat = [];
      const fonc = {};
      const sommeSi = [], refTxt = [], gardesL = new Map(), auto = [];
      for (const c of F.cellules.values()) {
        if (c.n > maxN) maxN = c.n;
        if (c.f !== null) {
          nf++;
          const f = c.f;
          if (f.includes('#REF!') && c.t !== 'e' && !(typeof c.v === 'string' && /^#/.test(c.v))) refTxt.push(c);
          if (f.includes('SUMIF(') || f.includes('AVERAGEIF(')) {
            for (const { nom, args } of appels(f, ['SUMIF', 'AVERAGEIF'])) {
              if (args.length < 3) continue;
              const cr = plage(args[0]), sr = plage(args[2]), k = defautSommeSi(cr, sr);
              if (k) sommeSi.push({ c, k, cr, sr, nom });
            }
          }
          if (f.includes('IF(') && f.includes('/')) {
            const g = gardes(f);
            if (g.length) {
              if (!gardesL.has(c.row)) gardesL.set(c.row, { bons: [], mauvais: [] });
              const L = gardesL.get(c.row), m = g.find((x) => !x.den.includes(x.teste));
              if (m) L.mauvais.push({ c, g: m }); else L.bons.push(c);
            }
          }
          if (f.includes('_xlfn.')) for (const x of f.matchAll(/_xlfn\.(?:_xlws\.)?([A-Z][A-Z0-9.]*)\(/g)) {
            if (!FX365[x[1]] && !FX2019[x[1]]) continue;
            const o = fx[x[1]] = fx[x[1]] || { n: 0, feuilles: new Set(), ex: F.nom + '!' + c.col + c.row };
            o.n++; o.feuilles.add(F.nom);
          }
          if (f.includes(c.col + c.row) && refsDe(f).some((x) => (!x.feuille || x.feuille === F.nom) && c.n >= x.n1 && c.n <= x.n2 && c.row >= x.r1 && c.row <= x.r2)) auto.push(c);
          if (c.v === 0 && /^SUM\(\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+\)$/.test(f)) {
            const p = plage(f.slice(4, -1));
            if (p && p.h * p.w <= 400) {
              let vide = true;
              for (let r = p.r1; r <= p.r2 && vide; r++) for (let n = p.n1; n <= p.n2; n++) if (F.cellules.has(Z.numVersCol(n) + r)) { vide = false; break; }
              if (vide) videsCand.push({ F, c });
            }
          }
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
      if (err.ref.length || err.autres.length) errListes.push([F, err]);
      const dimFin = F.dim && F.dim.includes(':') ? posDe(F.dim.split(':')[1]).n : 0;
      if (dimFin >= 1000 && dimFin > maxN + 100) fantomes.push([F.nom, Z.numVersCol(dimFin), Z.numVersCol(maxN)]);
      // faiblesses répandues : un constat par feuille, regroupés ensuite à l'échelle du classeur
      const masse = (sev, regle, cells, quoi, impact, reco, o = {}) => {
        const c0 = F.cellules.get(cells[0]);
        add(Object.assign({ axe: 1, sev, feuille: F.nom, cellules: lst(cells, 6), regle, constat: nb(cells.length) + ' ' + quoi[cells.length > 1 ? 1 : 0] + '.' + (o.suffixe || ''),
          impact, reco, formule: c0 && c0.f ? cells[0] + ' : =' + court(c0.f) : '', masse: { n: cells.length, quoi, ex: cells.slice(0, 3), suffixe: o.suffixe || '' } }, o.extra || {}));
      };
      if (cst.length) {
        const freq = {};
        for (const x of cst) for (const v of x[2]) freq[v] = (freq[v] || 0) + 1;
        masse('Mineur', 'FAST 3.04-01', cst.map((x) => x[0]), ['formule contient une constante saisie en dur', 'formules contiennent des constantes saisies en dur'],
          'Une hypothèse écrite dans une formule échappe à la revue des inputs et aux sensibilités ; elle est oubliée le jour où l\'hypothèse change.',
          'Sortir chaque constante dans une cellule d\'input nommée et sourcée.', { suffixe: ' Valeurs les plus fréquentes : ' + Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0]).join(', ') + '.', extra: { theme: 'BP' } });
      }
      if (longues.length) masse('Observation', 'FAST 3.03-01', longues, ['formule dépasse 120 caractères', 'formules dépassent 120 caractères'],
        'Une formule longue se relit mal : une erreur peut y passer inaperçue et la revue prend plus de temps.', 'Découper en étapes intermédiaires lisibles, une idée par ligne.');
      if (si.length) masse('Mineur', 'FAST 3.03-07', si, ['formule à SI imbriqués', 'formules à SI imbriqués'],
        'Chaque niveau de SI multiplie les cas à tester ; les branches rarement actives ne sont jamais vérifiées.', 'Remplacer par des drapeaux (1/0) multipliés, ou par MIN/MAX.', { extra: { theme: 'BP' } });
      if (mat.length) masse('Mineur', 'FAST 3.03-09', mat, ['formule matricielle', 'formules matricielles'],
        'Recalcul plus lent, et une plage matricielle ne se modifie qu\'en bloc : une correction partielle est impossible ou oubliée.', 'Remplacer par SOMMEPROD ou par des lignes de calcul intermédiaires.');
      const REGLES_F = {
        OFFSET: ['Mineur', 'FAST 4.01-03', ['formule utilise DECALER (OFFSET)', 'formules utilisent DECALER (OFFSET)'], 'Fonction volatile : tout le classeur se recalcule à chaque saisie, et les antécédents de la formule ne sont plus visibles (l\'audit des formules ne les suit pas).', 'Remplacer par INDEX.', 'OPT'],
        INDIRECT: ['Mineur', 'FAST 4.01-03', ['formule utilise INDIRECT', 'formules utilisent INDIRECT'], 'Fonction volatile, dont les références sont écrites en texte : invisibles à l\'audit et cassées sans prévenir si une feuille est renommée.', 'Remplacer par INDEX ou par un lien direct.', 'OPT'],
        NPV: ['Mineur', 'FAST 4.01-02', ['formule utilise VAN (NPV)', 'formules utilisent VAN (NPV)'], 'VAN actualise dès la fin de la première période : si le premier flux tombe à la date de valorisation, la valeur est sous-estimée.', 'Utiliser des facteurs d\'actualisation explicites (ou VAN.PAIEMENTS avec des dates).', 'BP'],
        VLOOKUP: ['Observation', 'FAST 4.01-01', ['formule utilise RECHERCHEV', 'formules utilisent RECHERCHEV'], 'Le numéro de colonne est écrit en dur : insérer une colonne dans la table renvoie, sans erreur, la mauvaise donnée.', 'Préférer INDEX/EQUIV.', 'BP'],
        HLOOKUP: ['Observation', 'FAST 4.01-01', ['formule utilise RECHERCHEH', 'formules utilisent RECHERCHEH'], 'Le numéro de ligne est écrit en dur : insérer une ligne dans la table renvoie, sans erreur, la mauvaise donnée.', 'Préférer INDEX/EQUIV.', 'BP'],
        IFERROR: ['Observation', 'FAST 3.03-11', ['formule est protégée par SIERREUR', 'formules sont protégées par SIERREUR'], 'SIERREUR transforme toute erreur en 0 ou en vide, y compris une référence cassée : le problème disparaît de l\'écran sans être réglé.', 'Réserver SIERREUR aux erreurs attendues (division par zéro, recherche sans résultat, TRI) et traiter les autres causes.', 'BP'],
        ISERROR: ['Observation', 'FAST 3.03-11', ['formule utilise ESTERREUR', 'formules utilisent ESTERREUR'], 'Comme SIERREUR, ESTERREUR masque toutes les erreurs, y compris les références cassées.', 'Tester la cause (dénominateur nul, recherche vide) plutôt que l\'erreur.', 'BP'],
        CHOOSE: ['Observation', 'FAST 4.01-01', ['formule utilise CHOISIR', 'formules utilisent CHOISIR'], 'La liste des choix est figée dans la formule : ajouter un cas oblige à réécrire chaque formule.', 'Préférer INDEX sur une plage.', 'BP'],
      };
      for (const [fn, cells] of Object.entries(fonc)) {
        if (fn === 'EXTERNE') { add({ axe: 0, sev: 'Majeur', feuille: F.nom, cellules: lst(cells), regle: 'FAST 1.01-06', theme: 'BP', constat: pl(cells.length, 'formule est liée', 'formules sont liées') + ' à un autre classeur.',
          impact: 'Le résultat dépend d\'un fichier que le lecteur n\'a pas : il ne se met pas à jour, ou change sans prévenir.', reco: 'Importer les données dans une feuille d\'inputs et rompre les liens.' }); continue; }
        const [sev, regle, quoi, impact, reco, theme] = REGLES_F[fn];
        masse(sev, regle, cells, quoi, impact, reco, { extra: { theme } });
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
        let ex = null, maj = null, tot = 0;
        for (const b of blocs) {
          // seules les formules à résultat numérique (ou en erreur) : les libellés, codes et options calculés sont ignorés
          const fcs = b.filter((c) => c.f !== null && c.n >= debutTemps && (typeof c.v === 'number' || c.t === 'e'));
          for (const c of b) if (c.f !== null) c._k = normaliser(c.f, c.row, c.n);
          // valeur saisie entre deux formules identiques (en R1C1) : formule écrasée
          for (let i = 1; i < b.length - 1; i++) {
            const g = b[i - 1], c = b[i], d = b[i + 1];
            if (estNombre(c) && c.n >= debutTemps && g.f !== null && d.f !== null && typeof g.v === 'number' && typeof d.v === 'number' && g._k === d._k) saisies.push({ a: c.col + c.row, v: c.v, g: g.col + g.row, d: d.col + d.row, f: g.f });
          }
          if (fcs.length < 4) continue;
          const formes = new Map();
          for (const c of fcs) formes.set(c._k, (formes.get(c._k) || 0) + 1);
          const [kMaj, nMaj] = [...formes.entries()].sort((a, b2) => b2[1] - a[1])[0];
          if (formes.size === 1 || nMaj / fcs.length < 0.6) continue;
          const premiere = fcs[0].n, derniere = fcs[fcs.length - 1].n;
          const interieurs = fcs.filter((c) => c._k !== kMaj && c.n !== premiere && c.n !== derniere);
          if (interieurs.length) {
            tot += fcs.length;
            diffs.push(...interieurs.map((c) => c.col + c.row));
            if (!ex) { ex = interieurs[0]; maj = fcs.find((c) => c._k === kMaj); }
          }
        }
        if (diffs.length) { nDerive++; if (derives.length < 8) derives.push({ r, cells: diffs, ex, maj, tot }); }
        if (saisies.length) { nTrou++; if (trous.length < 8) trous.push({ r, cells: saisies }); }
      }
      const dejaVu = new Set();   // lignes déjà expliquées par un contrôle précis
      const libL = (r) => libelleLigne(F, r);
      const enTete = (r) => (libL(r) ? 'Ligne « ' + libL(r) + ' »' : 'Ligne ' + r);
      const formuleDe = (c) => c.col + c.row + ' : =' + court(c.f, 220);

      // SOMME.SI dont la plage à sommer n'a pas la forme ou la position des critères
      // regroupement : même défaut, mêmes critères (une ligne de formules recopiée forme un seul point)
      const feuilleDe = (p) => (p.feuille ? visibles.find((G) => G.nom === p.feuille) : F);
      const cacheNL = new Map();
      const lit = (x) => { const k = (x.sr.feuille || '') + x.sr.txt + '|' + (x.cr.feuille || '') + x.cr.txt; if (!cacheNL.has(k)) cacheNL.set(k, (nonLues(x.sr, x.cr, feuilleDe(x.sr)) || 0) > 0); return cacheNL.get(k); };
      const sg = (v) => (v > 0 ? '+' : v < 0 ? '-' : '0');
      const croit = (p) => p.gaucheFixe && p.droiteRelative;
      // même défaut, même forme d'écart, même enjeu (cellules ignorées non nulles ou non) : un seul point par feuille
      const sigSI = (x) => x.k + '|' + (x.k === 'taille' ? sg(x.sr.h - x.cr.h) + (croit(x.sr) ? 'g' : sg(x.sr.w - x.cr.w)) : x.k === 'colonnes' ? (croit(x.sr) ? 'g' : '') : x.k === 'orientation' ? (x.cr.h === 1 ? 'l' : 'c') : '') +
        '|' + (x.cr.feuille && x.sr.feuille && x.cr.feuille !== x.sr.feuille ? 'x' : '') + '|' + (x.k === 'taille' ? '' : lit(x) ? 'n' : '');
      const parK0 = new Map();
      for (const x of sommeSi) { const g = sigSI(x); if (!parK0.has(g)) parK0.set(g, []); parK0.get(g).push(x); }
      const parK = [...parK0.values()].sort((a, b) => b.length - a.length).slice(0, 12).map((L) => [L[0].k, L]);
      const dims = (p) => (p.w === 1 ? pl(p.h, 'ligne') : p.h === 1 ? pl(p.w, 'colonne') : p.h + ' lignes × ' + p.w + ' colonnes');
      for (const [k, L] of parK) {
        const x = L[0], nomFr = x.nom === 'SUMIF' ? 'SOMME.SI' : 'MOYENNE.SI', cr = x.cr, sr = x.sr;
        const ignor = L.slice(0, 4).reduce((t, y) => t + (nonLues(y.sr, y.cr, feuilleDe(y.sr)) || 0), 0);
        const deborde = sr.h < cr.h || sr.w < cr.w;
        let constat, impact, reco, sev;
        if (k === 'decalage') {
          sev = 'Critique';
          constat = 'plages de ' + nomFr + ' décalées. La plage des critères (' + cr.txt + ') et la plage à sommer (' + sr.txt + ') ne commencent pas ' + (cr.h === 1 ? 'dans la même colonne' : 'sur la même ligne') + '. Excel associe le 1er critère à la 1re cellule de la plage à sommer : chaque montant est donc rattaché au critère ' + (cr.h === 1 ? 'de la colonne voisine' : 'de la ligne voisine') + '.';
          impact = 'Les montants sont affectés au mauvais poste. Le total peut rester juste alors que le détail est faux, ce qui rend l\'erreur difficile à voir.';
          reco = 'Faire commencer les deux plages au même endroit et leur donner la même taille.';
        } else if (k === 'orientation') {
          sev = 'Majeur';
          constat = cr.h === 1
            ? nomFr + ' mal orienté. Les critères tiennent sur une ligne (' + cr.txt + ', ' + pl(cr.w, 'colonne') + ') mais la plage à sommer couvre ' + nb(sr.h) + ' lignes (' + sr.txt + '). Excel ne lit que la première ligne de la plage à sommer ; les ' + nb(sr.h - 1) + ' autres sont ignorées.'
            : nomFr + ' mal orienté. Les critères sont en colonne (' + cr.txt + ') mais la plage à sommer est en ligne (' + sr.txt + '). Excel retourne la plage à sommer dans le sens des critères : il lit des cellules qui ne sont pas celles écrites dans la formule.';
          impact = ignor ? 'Une partie des cellules ignorées contient des montants non nuls, qui n\'entrent pas dans le résultat : vérifier que seule la première ligne devait être lue.' : 'Les cellules ignorées sont vides ou nulles aujourd\'hui : pas d\'écart chiffré, mais la formule ne fait pas ce qu\'elle semble faire et cassera dès qu\'elles seront alimentées.';
          reco = 'Si une seule ligne est voulue, réduire la plage à cette ligne ; sinon, utiliser SOMMEPROD ou SOMME.SI.ENS avec des plages de même forme.';
        } else if (k === 'colonnes') {
          sev = 'Majeur';
          const c1 = Z.numVersCol(sr.n1);
          constat = nomFr + ' qui ne lit qu\'une colonne. La plage à sommer couvre ' + pl(sr.w, 'colonne') + ' (' + sr.txt + ') alors que les critères n\'en ont qu\'une (' + cr.txt + '). Excel ne somme que la première colonne (' + c1 + ').' +
            (sr.gaucheFixe && sr.droiteRelative ? ' La plage s\'élargit à chaque période (début figé en ' + c1 + ') : quelle que soit la période, c\'est toujours la colonne ' + c1 + ' qui est sommée.' : '');
          impact = ignor ? 'Les autres colonnes contiennent des montants non nuls, qui n\'entrent jamais dans le résultat : vérifier que seule la colonne ' + c1 + ' devait être lue.' : 'Les autres colonnes sont vides ou nulles aujourd\'hui : pas d\'écart chiffré, mais le résultat sera faux dès qu\'elles seront alimentées.';
          reco = 'Rendre la plage à sommer relative à la période (une seule colonne, recopiée d\'une période à l\'autre) et de même hauteur que les critères.';
        } else {
          sev = ignor || deborde ? 'Majeur' : 'Mineur';
          constat = 'plages de ' + nomFr + ' de tailles différentes. La plage des critères (' + cr.txt + ', ' + dims(cr) + ') et la plage à sommer (' + sr.txt + ', ' + dims(sr) + ') n\'ont pas la même taille. Excel ajuste en silence la plage à sommer sur celle des critères.';
          impact = deborde ? 'La plage à sommer est plus petite : Excel la prolonge et lit des cellules situées au-delà de ce qui est écrit dans la formule.'
            : ignor ? 'Des cellules non nulles en fin de plage à sommer sont ignorées.' : 'Sans écart aujourd\'hui (les cellules en trop sont vides), mais une donnée ajoutée en fin de plage ne serait pas prise en compte.';
          reco = 'Donner aux deux plages exactement les mêmes lignes de début et de fin.';
        }
        const pos = L.map((y) => ({ r: y.c.row, n: y.c.n })), nL = new Set(L.map((y) => y.c.row)).size;
        if (cr.feuille && sr.feuille && cr.feuille !== sr.feuille) constat += ' Attention : les critères sont lus sur « ' + cr.feuille + ' » et les montants sur « ' + sr.feuille + ' ».';
        add({ axe: 1, sev, prio: k !== 'taille' && (k === 'decalage' || ignor) ? 'Élevée' : undefined, theme: 'ERR', feuille: F.nom, cellules: compacter(pos), regle: 'Contrôle modele43 · plages SOMME.SI',
          constat: enTete(x.c.row) + (nL > 1 ? ' et ' + pl(nL - 1, 'autre ligne', 'autres lignes') : '') + (L.length > 1 ? ' (' + nb(L.length) + ' cellules)' : '') + ' : ' + constat, impact, reco, formule: formuleDe(x.c) });
        for (const y of L) dejaVu.add(y.c.row);
      }

      // #REF! écrit dans une formule dont la valeur ne montre pas d'erreur (masqué par SIERREUR, ou dans une branche inactive)
      const parRef = new Map();
      for (const c of refTxt) {
        const k = c.row + '|' + (/IFERROR|ISERROR|IFNA|ISERR\(/.test(c.f) ? 'm' : 'l');
        if (!parRef.has(k)) parRef.set(k, []);
        parRef.get(k).push(c);
      }
      for (const [k, L] of parRef) {
        const c = L[0], masque = k.endsWith('m'), txt = typeof c.v === 'string';
        const val = typeof c.v === 'number' ? nb(Math.round(c.v * 100) / 100) : c.v === null || c.v === '' ? 'une cellule vide' : '« ' + String(c.v).slice(0, 40) + ' »';
        add({ axe: 1, sev: masque && !txt ? 'Majeur' : 'Mineur', theme: 'ERR', feuille: F.nom, cellules: compacter(L.map((y) => ({ r: y.row, n: y.n }))), regle: 'Contrôle modele43 · #REF! dans une formule',
          constat: enTete(c.row) + ' : ' + (L.length > 1 ? 'les formules contiennent' : 'la formule contient') + ' une référence détruite (#REF!)' +
            (masque ? ', neutralisée par SIERREUR : ' + (L.length > 1 ? 'les cellules affichent' : 'la cellule affiche') + ' ' + val + ' au lieu d\'une erreur.' : ' dans une partie qui n\'est pas calculée aujourd\'hui' + (txt ? ' (libellé)' : '') + '.'),
          impact: masque ? 'Le résultat paraît normal alors que la donnée n\'est plus lue. C\'est la forme la plus trompeuse de référence cassée : rien ne la signale à l\'écran.'
            : 'Sans effet tant que la condition ne change pas ; l\'erreur apparaîtra dès que l\'option ou le scénario sera modifié.',
          reco: 'Reconstruire la référence (à partir de la ligne voisine ou d\'une version antérieure du fichier)' + (masque ? ', puis réserver SIERREUR aux erreurs attendues.' : '.'), formule: formuleDe(c) });
        dejaVu.add(c.row);
      }

      // gardes de division qui ne testent pas le dénominateur (regroupées par feuille)
      const gardesK = { inc: [], hom: [] };
      for (const [r, L] of gardesL) {
        if (!L.mauvais.length) continue;
        const { c, g } = L.mauvais[0], den = g.den.find((x) => x !== g.teste) || g.den[0];
        const libT = libL(posDe(g.teste).r), libD = libL(posDe(den).r);
        const incoherent = L.bons.length > 0;
        if (!incoherent && /flag|drapeau|p[ée]riode|op[ée]ration|exploitation|actif|indicat|construction|phase|ann[ée]e|date|mois/i.test(libT)) continue;
        gardesK[incoherent ? 'inc' : 'hom'].push({ r, L, c, g, den, libT, libD });
        dejaVu.add(r);
      }
      for (const [k, G] of Object.entries(gardesK)) {
        if (!G.length) continue;
        const x = G[0], inc = k === 'inc', libs = [...new Set(G.map((y) => libL(y.r)).filter(Boolean))];
        const exemple = 'ligne ' + x.r + ' : teste ' + x.g.teste + (x.libT ? ' « ' + x.libT + ' »' : '') + ', divise par ' + x.den + (x.libD ? ' « ' + x.libD + ' »' : '');
        add({ axe: 1, sev: inc ? 'Critique' : 'Mineur', theme: 'ERR', feuille: F.nom, regle: 'Contrôle modele43 · garde de division',
          cellules: compacter(G.flatMap((y) => y.L.mauvais.map((z) => ({ r: z.c.row, n: z.c.n })))),
          constat: (G.length === 1 ? enTete(x.r) + ' : la protection contre la division par zéro teste ' + x.g.teste + (x.libT ? ' (« ' + x.libT + ' »)' : '') + ' alors que la formule divise par ' + x.den + (x.libD ? ' (« ' + x.libD + ' »)' : '') + '.'
            : pl(G.length, 'ligne') + ' (' + libs.slice(0, 3).map((l) => '« ' + l + ' »').join(', ') + ' ; lignes ' + G.slice(0, 6).map((y) => y.r).join(', ') + (G.length > 6 ? '…' : '') + ') : la protection contre la division par zéro teste une autre ligne que le dénominateur (' + exemple + ').') +
            (inc ? ' Ailleurs sur ' + (G.length === 1 ? 'la ligne' : 'ces lignes') + ' (' + compacter(x.L.bons.map((y) => ({ r: y.row, n: y.n })), 1) + (G.length > 1 ? '…' : '') + '), la protection teste bien le dénominateur : ' + (G.length === 1 ? 'la ligne n\'est pas homogène.' : 'les lignes ne sont pas homogènes.') : ''),
          impact: 'Si le dénominateur vaut 0 sans que la cellule testée soit nulle, la cellule renvoie #DIV/0! ; à l\'inverse, un ratio calculable peut être masqué.' + (inc ? ' Le ratio n\'est donc pas calculé de la même façon selon la période.' : ''),
          reco: 'Tester le dénominateur lui-même, sur toute la ligne : SI(' + x.den + '=0 ; … ; …/' + x.den + ').', formule: formuleDe(x.c) + (inc ? '\nailleurs sur la ligne : ' + formuleDe(x.L.bons[0]) : '') });
      }

      // ratio de couverture obtenu par addition ; libellé recopié sur des lignes qui calculent autre chose ; autoréférence
      const ratios = [];
      const ordreL = [...rows.keys()].sort((a, b) => a - b);
      let run = null;
      const copies = [];
      const finRun = () => { if (run && run.rs.length >= 3) copies.push(run); };
      for (const r of ordreL) {
        const cs = rows.get(r), lib = libL(r);
        if (lib && /\b(a?dscr|llcr|plcr|icr|ratio)\b/i.test(lib)) {
          const fs = cs.filter((x) => x.f !== null && typeof x.v === 'number' && x.n >= debutTemps);
          if (fs.length && sommeSansDivision(fs[0].f)) ratios.push({ r, lib, fs });
        }
        const lc = cs.find((x) => x.n <= 8 && typeof x.v === 'string' && x.v.trim().length > 4);
        const k = lc && lc.f && /^\$?[A-Z]{1,3}\$?\d+$/.test(lc.f.trim()) ? lc.v.trim() : null;   // libellé lu par un lien vers une autre cellule
        if (k && run && run.k === k && r === run.fin + 1) { run.fin = r; run.rs.push(r); }
        else { finRun(); run = k ? { k, fin: r, rs: [r], col: lc.col, lib: lc.v.trim(), f: lc.f.trim() } : null; }
      }
      finRun();
      const termes = (f) => {
        const m = masquerChaines(f), out = [];
        let d = 0, deb = 0;
        for (let i = 0; i <= m.length; i++) {
          const ch = m[i];
          if (ch === '(' || ch === '{') d++; else if (ch === ')' || ch === '}') d--;
          else if ((ch === '+' && d === 0) || i === m.length) { const r = refsDe(f.slice(deb, i)); if (r.length) out.push(r[r.length - 1]); deb = i + 1; }
        }
        const parF = new Map();
        for (const p of out) { const k = p.feuille || ''; if (!parF.has(k)) parF.set(k, []); parF.get(k).push(p.r1); }
        return [...parF].map(([k, rs]) => (rs.length > 1 ? 'les lignes ' + rs.join(' et ') : 'la ligne ' + rs[0]) + (k ? ' de la feuille ' + k : '')).join(', et ');
      };
      for (const x of ratios) {
        const t = [termes(x.fs[0].f)];
        add({ axe: 1, sev: 'Majeur', theme: 'COH', feuille: F.nom, cellules: compacter(x.fs.map((c) => ({ r: c.row, n: c.n })), 2), regle: 'Contrôle modele43 · somme de ratios',
          constat: 'Ligne « ' + x.lib + ' » : le ratio est obtenu en additionnant ' + t[0] + '. Un ratio ne s\'additionne pas : la somme de deux ratios n\'est pas le ratio de l\'ensemble.',
          impact: 'Le ratio affiché est faux dès que les deux termes sont non nuls en même temps (par exemple deux phases en service la même année). Les covenants testés sur ce ratio le sont aussi.',
          reco: 'Calculer le ratio consolidé : somme des numérateurs divisée par somme des dénominateurs.', formule: formuleDe(x.fs[0]) });
        dejaVu.add(x.r);
      }
      const copiesOk = copies.filter((x) => {
        const ks = x.rs.map((r) => { const c = rows.get(r).find((y) => y.f !== null && y.n > 8 && y.n >= debutTemps && typeof y.v === 'number'); return c ? c._k : null; }).filter(Boolean);
        return new Set(ks).size >= 2;
      });
      if (copiesOk.length) {
        const x = copiesOk[0], blocs = copiesOk.map((y) => y.rs[0] + ' à ' + y.fin), libs = [...new Set(copiesOk.map((y) => y.lib.slice(0, 60)))];
        add({ axe: 1, sev: 'Majeur', theme: 'COH', feuille: F.nom, cellules: copiesOk.map((y) => y.col + y.rs[0] + ':' + y.col + y.fin).join(', '), regle: 'Contrôle modele43 · libellé recopié',
          constat: (copiesOk.length === 1 ? 'Les lignes ' + blocs[0] + ' portent toutes' : pl(copiesOk.length, 'bloc') + ' de lignes (' + blocs.join(', ') + ') portent tous') + ' le même libellé ' + libs.map((l) => '« ' + l + ' »').join(' / ') +
            ', obtenu par un lien (' + copiesOk.map((y) => y.col + y.rs[0] + ' : =' + sansDollar(y.f)).slice(0, 2).join(' ; ') + '), alors que leurs formules calculent des postes différents.',
          impact: 'Le libellé ne dit pas ce que la ligne calcule : le lecteur se trompe de poste, et toute formule qui cherche ces lignes par leur libellé (SOMME.SI, RECHERCHE) prend la mauvaise.',
          reco: 'Pointer chaque ligne vers son propre libellé, pour que chaque ligne affiche ce qu\'elle calcule ; corriger d\'abord la source si le libellé est repris d\'un autre bloc.', formule: copiesOk.map((y) => y.col + y.rs[0] + ' à ' + y.col + y.fin + ' : =' + y.f + (y.rs.length > 1 ? ' (puis lignes suivantes)' : '')).join('\n') });
      }
      if (auto.length) add({ axe: 1, sev: 'Majeur', theme: 'ERR', feuille: F.nom, cellules: compacter(auto.map((c) => ({ r: c.row, n: c.n }))), regle: 'Contrôle modele43 · autoréférence',
        constat: pl(auto.length, 'formule fait', 'formules font') + ' référence à leur propre cellule : référence circulaire directe.',
        impact: 'Excel ne peut pas calculer la cellule sans calcul itératif ; le résultat dépend du nombre d\'itérations et de la valeur de départ.',
        reco: 'Supprimer la circularité (calcul sur le solde d\'ouverture, ou ligne intermédiaire) ; si elle est voulue comme alerte, la remplacer par un contrôle explicite.', formule: formuleDe(auto[0]) });

      // formule différente du reste de la ligne, avec ce qui diffère
      for (const d of derives) {
        if (dejaVu.has(d.r)) continue;
        const pos = d.cells.map(posDe), expl = expliquerEcart(d.ex, d.maj), n = d.cells.length;
        add({ axe: 1, sev: 'Majeur', theme: 'COH', feuille: F.nom, cellules: compacter(pos), regle: 'FAST 3.02-01',
          constat: enTete(d.r) + ' : ' + pl(n, 'cellule') + ' (' + compacter(pos, 3) + ') ' + (n > 1 ? 'n\'ont' : 'n\'a') + ' pas la même formule que les ' + nb(Math.max(1, d.tot - n)) + ' autres de la ligne.' +
            (expl ? ' En ' + d.ex.col + d.ex.row + ' : ' + expl + '.' : ''),
          impact: 'Ces périodes sont calculées autrement que les autres, sans que rien ne le signale. Si c\'est voulu (première année, fin de contrat), le cas particulier doit être isolé sur une ligne dédiée et commenté ; sinon, c\'est une erreur de recopie.',
          reco: 'Recopier la formule du reste de la ligne sur ' + compacter(pos, 3) + ', ou isoler le cas particulier sur une ligne dédiée.',
          formule: formuleDe(d.ex) + '\nreste de la ligne (' + d.maj.col + d.maj.row + ') : =' + court(d.maj.f, 220) });
      }
      if (nDerive > derives.length) add({ axe: 1, sev: 'Majeur', theme: 'COH', feuille: F.nom, cellules: '', regle: 'FAST 3.02-01',
        constat: pl(nDerive - derives.length, 'autre ligne a', 'autres lignes ont') + ' des formules qui changent en cours de ligne (non détaillées).', reco: 'Vérifier ces lignes avec l\'outil « Erreurs de formule incohérente » d\'Excel.' });
      for (const d of trous) {
        const lib = libL(d.r), ctrl = /contr[ôo]le|check|[ée]cart|equilibr/i.test(lib), x = d.cells[0], autres = d.cells.length - 1;
        add({ axe: 1, sev: ctrl ? 'Critique' : 'Majeur', theme: ctrl ? 'BP' : 'COH', feuille: F.nom, cellules: lst(d.cells.map((y) => y.a), 6), regle: 'FAST 3.02-01',
          constat: ctrl
            ? 'Contrôle neutralisé : dans la ligne de contrôle « ' + lib + ' », ' + x.a + ' contient la valeur ' + nb(x.v) + ' saisie à la main, alors que les cellules voisines (' + x.g + ', ' + x.d + ') portent la formule de contrôle.'
            : enTete(d.r) + ' : ' + x.a + ' contient la valeur ' + nb(x.v) + ' saisie à la main au milieu d\'une ligne de formules (' + x.g + ' et ' + x.d + ' sont calculées).',
          impact: (ctrl ? 'Pour cette période, le contrôle affiche toujours « OK », même si les états ne s\'équilibrent pas : une erreur peut passer inaperçue.' : 'Cette valeur ne suit plus les hypothèses : elle restera figée si une hypothèse change.') +
            (autres ? ' ' + pl(autres, 'autre cas', 'autres cas') + ' sur la même ligne.' : ''),
          reco: 'Rétablir la formule en ' + x.a + ' ; si la valeur est une hypothèse, la saisir dans une ligne d\'input.',
          formule: x.g + ' : =' + court(x.f) + '\n' + x.a + ' : ' + x.v + ' (valeur saisie)' });
      }
      if (nTrou > trous.length) add({ axe: 1, sev: 'Majeur', theme: 'COH', feuille: F.nom, cellules: '', regle: 'FAST 3.02-01',
        constat: pl(nTrou - trous.length, 'autre ligne contient', 'autres lignes contiennent') + ' des valeurs saisies au milieu de formules (non détaillées).', reco: 'Rétablir les formules.' });
    }

    // #REF! : critique si d'autres formules en dépendent, majeur si la cellule est isolée
    const depRef = new Set();
    if (refs.length) {
      const cibles = refs.flatMap(([F, l]) => l.slice(0, 40).map((x) => ({ F, ref: x.split(' ')[0], dep: 0 })));
      for (const G of visibles) for (const c of G.cellules.values()) {
        if (c.f === null || !/[A-Z]\$?\d/.test(c.f)) continue;
        for (const k of cibles) if (!k.dep && dependDe(c.f, G === k.F, k.F.nom, k.ref)) k.dep = 1;
      }
      for (const k of cibles) if (k.dep) depRef.add(k.F.nom + '!' + k.ref);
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

    // constats d'erreurs, rédigés à partir du détail cellule par cellule
    const SENS = { '#VALUE!': 'un argument n\'a pas le type attendu (texte au lieu d\'un nombre, ou filtre / recherche sans résultat)', '#DIV/0!': 'division par zéro',
      '#N/A': 'recherche sans résultat', '#NAME?': 'nom ou fonction inconnus (nom supprimé, ou fonction absente de cette version d\'Excel)', '#NUM!': 'calcul impossible (TRI sans solution, nombre hors limites)', '#NULL!': 'intersection de plages vide' };
    const detail = new Map(erreursXl.map((e) => [e.feuille + '!' + e.adr, e]));
    for (const [F, err] of errListes) for (const estRef of [true, false]) {
      const l = estRef ? err.ref : err.autres;
      if (!l.length) continue;
      const adrs = l.map((x) => x.split(' ')[0]), types = [...new Set(l.map((x) => x.split(' ').slice(1).join(' ')))];
      const E = adrs.map((a) => detail.get(F.nom + '!' + a)).filter(Boolean);
      const depAdr = adrs.filter((a) => depRef.has(F.nom + '!' + a) || (detail.get(F.nom + '!' + a) || {}).dep);
      const e0 = E.find((e) => e.dep && !e.propagee) || E.find((e) => !e.propagee) || E[0];
      const utilisees = [...new Set(E.flatMap((e) => e.deps))];
      const un = adrs.length === 1;
      const pourquoi = estRef ? (un ? 'la formule pointe vers une cellule qui a été supprimée' : 'leurs formules pointent vers des cellules supprimées') : types.length === 1 && SENS[types[0]] ? SENS[types[0]] : '';
      add({ axe: 1, sev: estRef ? (depAdr.length ? 'Critique' : 'Majeur') : 'Majeur', prio: depAdr.length ? 'Élevée' : 'Moyenne', theme: 'ERR', erreurXl: true, feuille: F.nom, cellules: lst(adrs, 8), regle: 'FAST 3.03-11',
        constat: (un ? adrs[0] + ' affiche ' + types[0] : pl(adrs.length, 'cellule') + ' affichent ' + types.join(', ') + ' (' + lst(adrs, 5) + ')') + (pourquoi ? ' : ' + pourquoi : '') + '.',
        impact: depAdr.length ? (un ? 'Cette cellule est utilisée' : 'Ces cellules sont utilisées') + ' par d\'autres formules' + (utilisees.length ? ' (' + lst(utilisees, 4) + ')' : '') + ' : l\'erreur se propage dans les résultats qui en dépendent.'
          : 'Aucune formule ne ' + (un ? 'l\'utilise' : 'les utilise') + ' : pas d\'impact chiffré, mais la trace d\'une suppression ou d\'une modification mal maîtrisée.',
        reco: estRef ? (depAdr.length ? 'Reconstruire la référence (à partir de la ligne voisine ou d\'une version antérieure du fichier), puis vérifier les résultats qui en dépendent.' : 'Supprimer la formule cassée ou rétablir la bonne référence.')
          : 'Corriger la cause (critère sans correspondance, division par zéro…) plutôt que masquer l\'erreur par SIERREUR.',
        formule: e0 ? e0.adr + ' : ' + (e0.formule && e0.formule !== '#REF!' ? '=' + court(e0.formule, 200) : 'formule entièrement détruite (=#REF!)') : '' });
    }

    // feuilles jumelles (une par phase) : mêmes formules aux mêmes adresses
    const cleJ = (nom) => nom.replace(/\s*(?:p(?:hase)?\s*)?\d+\s*$/i, '').trim().toLowerCase();
    const neutre = (k) => (k || '').replace(/\bP\d\b/g, 'P#').replace(/phase\s*\d/gi, 'phase#');
    const parCle = new Map();
    for (const F of visibles) { const k = cleJ(F.nom); if (k && k !== F.nom.toLowerCase()) { if (!parCle.has(k)) parCle.set(k, []); parCle.get(k).push(F); } }
    const paires = [];
    for (const L of parCle.values()) {
      if (L.length < 2) continue;
      for (const B of L.slice(1)) {
        let n = 0, eq = 0;
        for (const c of L[0].cellules.values()) {
          if (c.f === null) continue;
          if (++n > 6000) break;
          const d = B.cellules.get(c.col + c.row);
          if (d && d.f !== null && neutre(d._k) === neutre(c._k)) eq++;
        }
        if (n >= 50 && eq / n >= 0.8) paires.push([L[0].nom, B.nom, Math.round(eq / n * 100)]);
      }
    }
    if (paires.length) add({ axe: 0, sev: 'Mineur', prio: 'Moyenne', theme: 'OPT', feuille: [...new Set(paires.flatMap((x) => [x[0], x[1]]))].join(', '), cellules: '', regle: 'Contrôle modele43 · feuilles jumelles',
      constat: pl(paires.length, 'paire') + ' de feuilles quasi identiques : ' + paires.map(([a, b, q]) => '« ' + a + ' » et « ' + b + ' » (' + q + ' % de formules identiques)').join(', ') + '.',
      impact: 'Toute correction faite sur une feuille doit être refaite à la main sur sa jumelle. C\'est une source classique d\'écart entre phases ; plusieurs constats de cette revue apparaissent d\'ailleurs sur les deux feuilles.',
      reco: 'Regrouper les phases dans une même feuille (une dimension « phase »), ou à défaut tenir un journal des modifications et ajouter un contrôle qui compare les feuilles jumelles.' });

    if (fantomes.length) add({ axe: 0, sev: 'Mineur', prio: 'Moyenne', theme: 'OPT', feuille: fantomes.map((x) => x[0]).join(', '), regle: 'Contrôle modele43 · zone utilisée',
      cellules: fantomes.slice(0, 3).map(([f, d, m]) => f + ' : zone jusqu\'en ' + d + ', contenu jusqu\'en ' + m).join(' ; '),
      constat: pl(fantomes.length, 'feuille déclare', 'feuilles déclarent') + ' une zone utilisée bien plus large que leur contenu : « ' + fantomes[0][0] + ' » va jusqu\'à la colonne ' + fantomes[0][1] + ' alors que le contenu s\'arrête en ' + fantomes[0][2] +
        (fantomes.length > 1 ? ' ; de même pour ' + fantomes.slice(1, 5).map((x) => '« ' + x[0] + ' »').join(', ') + (fantomes.length > 5 ? '…' : '') : '') + '.',
      impact: 'Ces colonnes vides mais mises en forme alourdissent le fichier, ralentissent l\'ouverture et le calcul, et faussent Ctrl+Fin.',
      reco: 'Supprimer les colonnes et lignes vides au-delà du contenu, puis enregistrer pour réinitialiser la zone utilisée.' });

    const f365 = Object.entries(fx).filter(([k]) => FX365[k]), f19 = Object.entries(fx).filter(([k]) => FX2019[k]);
    if (f365.length || f19.length) {
      const desc = (L, T) => L.sort((a, b) => b[1].n - a[1].n).map(([k, o]) => T[k] + (T[k] !== k ? ' (' + k + ')' : '') + ' × ' + nb(o.n)).join(', ');
      const dyn = f365.some(([k]) => ['UNIQUE', 'FILTER', 'SORT', 'SORTBY', 'SEQUENCE', 'RANDARRAY', 'VSTACK', 'HSTACK', 'TAKE', 'DROP', 'TOCOL', 'TOROW'].includes(k));
      add({ axe: 0, sev: 'Mineur', prio: f365.length ? 'Moyenne' : 'Faible', theme: 'OPT', feuille: [...new Set([...f365, ...f19].flatMap(([, o]) => [...o.feuilles]))].join(', '),
        cellules: [...f365, ...f19].slice(0, 3).map(([, o]) => o.ex).join(', '), regle: 'Contrôle modele43 · fonctions Excel 365',
        constat: 'Le modèle utilise des fonctions récentes d\'Excel' + (f365.length ? ', réservées à Excel 365 et 2021 : ' + desc(f365, FX365) : '') + (f19.length ? (f365.length ? ' ; et des fonctions apparues avec Excel 2019 : ' : ', apparues avec Excel 2019 : ') + desc(f19, FX2019) : '') + '.',
        impact: 'Ouvert dans une version plus ancienne d\'Excel (' + (f365.length ? '2019 ou avant' : '2016 ou avant') + '), le fichier affiche #NOM? dans ces cellules et dans tout ce qui en dépend.' +
          (dyn ? ' Les fonctions qui renvoient une plage (UNIQUE, FILTRE…) débordent sur les cellules voisines : une cellule non vide dans la zone provoque #PROPAGATION!.' : ''),
        reco: 'Confirmer la version d\'Excel de tous les lecteurs (prêteurs, auditeurs) ; à défaut, remplacer par INDEX/EQUIV et des listes calculées.' });
    }

    // totaux de cellules vides que personne ne lit
    if (videsCand.length) {
      const lignesV = new Map();
      for (const { F, c } of videsCand) { const k = F.nom + '|' + c.row; if (!lignesV.has(k)) lignesV.set(k, { F, r: c.row, cells: [], lue: false }); lignesV.get(k).cells.push(c); }
      const cand = [...lignesV.values()].slice(0, 60);
      for (const x of cand) { x.n1 = Math.min(...x.cells.map((c) => c.n)); x.n2 = Math.max(...x.cells.map((c) => c.n)); }
      const feuillesV = [...new Set(cand.map((x) => x.F))], lignesNum = new Set(cand.map((x) => String(x.r)));
      for (const G of visibles) {
        const local = feuillesV.includes(G), autres = feuillesV.filter((F) => F !== G).map((F) => F.nom);
        for (const c of G.cellules.values()) {
          if (c.f === null || cand.every((x) => x.lue)) continue;
          if (!local && !autres.some((nom) => c.f.includes(nom))) continue;
          if (![...c.f.matchAll(/\d+/g)].some((m) => lignesNum.has(m[0])) && !/:/.test(c.f)) continue;
          const rs = refsDe(c.f);
          for (const x of cand) if (!x.lue && rs.some((p) => (p.feuille ? p.feuille === x.F.nom : G === x.F) && x.r >= p.r1 && x.r <= p.r2 && p.n2 >= x.n1 && p.n1 <= x.n2)) x.lue = true;
        }
      }
      const mortes = new Map();
      for (const x of cand.filter((y) => !y.lue)) { if (!mortes.has(x.F)) mortes.set(x.F, []); mortes.get(x.F).push(x); }
      for (const [F, L] of mortes) add({ axe: 1, sev: 'Observation', prio: 'Faible', theme: 'BP', feuille: F.nom, regle: 'Contrôle modele43 · somme de cellules vides',
        cellules: compacter(L.flatMap((x) => x.cells.map((c) => ({ r: c.row, n: c.n })))),
        constat: pl(L.length, 'ligne additionne', 'lignes additionnent') + ' des cellules vides et ' + (L.length > 1 ? 'ne sont utilisées' : 'n\'est utilisée') + ' par aucune formule (' + L.slice(0, 4).map((x) => 'ligne ' + x.r + (libelleLigne(F, x.r) ? ' « ' + libelleLigne(F, x.r).slice(0, 40) + ' »' : '')).join(', ') + (L.length > 4 ? '…' : '') + ').',
        impact: 'Calculs morts : ils alourdissent le modèle et laissent croire qu\'un poste est suivi alors qu\'il n\'est ni alimenté ni utilisé.',
        reco: 'Supprimer ces lignes, ou les relier aux données qu\'elles devaient totaliser.', formule: L[0].cells[0].col + L[0].cells[0].row + ' : =' + L[0].cells[0].f });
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

    // une même faiblesse répandue sur plusieurs feuilles = un seul constat, chiffré feuille par feuille
    const groupes = new Map();
    for (const s of S) if (s.masse) { const k = s.regle + '|' + s.masse.quoi[1]; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(s); }
    for (const L of groupes.values()) {
      if (L.length < 2) continue;
      L.sort((a, b) => b.masse.n - a.masse.n);
      const tot = L.reduce((t, x) => t + x.masse.n, 0), s0 = L[0];
      const m = Object.assign({}, s0, {
        feuille: L.map((x) => x.feuille).join(', '),
        cellules: L.slice(0, 2).map((x) => x.feuille + '!' + x.masse.ex.slice(0, 2).join(', ')).join(' ; '),
        constat: nb(tot) + ' ' + s0.masse.quoi[1] + ' dans ' + L.length + ' feuilles, surtout ' + L.slice(0, 3).map((x) => x.feuille + ' (' + nb(x.masse.n) + ')').join(', ') + '.' + (s0.masse.suffixe || ''),
        preuve: 'Répartition par feuille :\n' + L.map((x) => x.feuille + ' : ' + nb(x.masse.n) + ' — ex. ' + x.masse.ex.join(', ')).join('\n'),
        formule: s0.formule ? s0.feuille + '!' + s0.formule : '',
        sev: L.reduce((p, x) => (SEVERITES.indexOf(x.sev) < SEVERITES.indexOf(p) ? x.sev : p), 'Observation'),
        masse: Object.assign({}, s0.masse, { n: tot }) });
      for (const x of L) S.splice(S.indexOf(x), 1);
      S.push(m);
    }
    // même constat, mêmes cellules, sur plusieurs feuilles (feuilles jumelles) : un seul point
    const vusD = new Map();
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (s.masse || s.erreurXl || !s.feuille || /^\(|, /.test(s.feuille) || !s.cellules) continue;
      const k = s.regle + '|' + s.sev + '|' + s.constat + '|' + s.cellules;
      const o = vusD.get(k);
      if (o) { o.feuille += ', ' + s.feuille; o.jumelles = (o.jumelles || 1) + 1; S.splice(i--, 1); } else vusD.set(k, s);
    }
    for (const s of vusD.values()) if (s.jumelles) {
      const [f1, ...fs] = s.feuille.split(', ');
      s.constat = s.constat + ' Constat identique, aux mêmes cellules, sur ' + (fs.length === 1 ? 'la feuille « ' + fs[0] + ' »' : fs.length + ' autres feuilles') + '.';
      s.cellules = s.cellules + ' (' + f1 + ' et ' + fs.join(', ') + ')';
    }
    for (const s of S) qualifier(s);
    const RANG_P = { 'Élevée': 0, Moyenne: 1, Faible: 2 }, RANG_T = Object.keys(THEMES);
    const ordre = (s) => RANG_P[s.prio] * 1000 + RANG_T.indexOf(s.theme) * 100 + SEVERITES.indexOf(s.sev) * 10 + s.axe;
    S.sort((a, b) => ordre(a) - ordre(b));
    S.forEach((s, i) => { s.id = 'R-' + String(i + 1).padStart(2, '0'); });
    return { signaux: S, stats, erreurs: erreursXl.map(({ F, n, r, ...e }) => e), nomsCasses, reperes: Object.fromEntries(Object.entries(reperes).map(([k, v]) => [k, v ? v.feuille.nom : null])), feuilles: visibles.map((F) => F.nom) };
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
  function feuilleXml(lignes, largeurs, filtre) {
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
      cols + '<sheetData>' + rows + '</sheetData>' + (filtre && lignes.length > 1 ? '<autoFilter ref="A1:' + Z.numVersCol(lignes[0].length) + lignes.length + '"/>' : '') + '</worksheet>';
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
    feuilles.forEach((x, i) => f.set('xl/worksheets/sheet' + (i + 1) + '.xml', feuilleXml(x.lignes, x.largeurs, x.filtre)));
    return Z.ecrireZip(f);
  }

  // registre au format questions-réponses : un point par ligne, avec statut, réponse du modélisateur et suivi
  const refsModele = (s) => (s.feuille && s.cellules ? (s.feuille.includes(', ') ? s.feuille + ' : ' + s.cellules : s.feuille + '!' + s.cellules) : s.feuille || '');
  function compterQA(L) {
    const parP = Object.fromEntries(Object.keys(PRIORITES).map((p) => [p, L.filter((s) => s.prio === p)]));
    const parT = Object.fromEntries(Object.keys(THEMES).map((t) => [t, L.filter((s) => s.theme === t)]));
    const parS = Object.fromEntries(SUIVIS.map((x) => [x, L.filter((s) => (s.suivi || 'Ouvert') === x).length]));
    return { parP, parT, parS };
  }
  async function exporterRegistre(A, meta = {}) {
    const Sy = synthese(A);
    for (const s of A.signaux) qualifier(s);
    const L = Sy.actifs, Q = compterQA(L);
    const syn = [['Rubrique', 'Valeur'], ['Classeur revu', meta.fichier || ''], ['Date de la revue', meta.date || ''], ['Finalité', meta.finalite || ''],
      ['Verdict — le fichier Excel est-il fiable ?', Sy.modele.verdict], ['Verdict — le projet tient-il la route ?' + (meta.referentiel ? ' (référentiel ' + meta.referentiel + ')' : ''), Sy.projet.verdict],
      ['Points de revue', L.length], ...Object.keys(PRIORITES).map((p) => ['dont priorité ' + p.toLowerCase(), Q.parP[p].length]),
      ...SUIVIS.map((x) => ['Statut « ' + x + ' »', Q.parS[x]]),
      ['Points écartés par l\'analyste (faux positifs)', A.signaux.length - L.length], ['Feuilles', A.stats.feuilles], ['Formules', A.stats.formules],
      ['Valeurs saisies', A.stats.constantes], ['Cellules en erreur', A.stats.erreurs], ['', ''],
      ['Points par thème', 'Élevée / Moyenne / Faible (total)'],
      ...Object.entries(THEMES).filter(([t]) => Q.parT[t].length).map(([t, nom]) => [t + ' — ' + nom, Object.keys(PRIORITES).map((p) => Q.parT[t].filter((s) => s.prio === p).length).join(' / ') + ' (' + Q.parT[t].length + ')']),
      ['', ''], ['Méthode', 'Revue automatique modele43, à confirmer par l\'analyste. Valeurs lues telles qu\'enregistrées dans le fichier (dernier calcul d\'Excel) ; le classeur n\'a pas été modifié. Taux fiscaux non vérifiés : à confirmer avec le Code général des impôts et la loi de finances en vigueur.']];
    const qa = [['N°', 'Réf.', 'Thème', 'Type de feuille', 'Priorité', 'Références modèle (feuille!cellule)', 'Formule / élément concerné', 'Constat', 'Pourquoi c\'est important', 'Recommandation', 'Référence de la règle',
      'Date de la demande', 'Statut', 'Réponse du modélisateur', 'Date de réponse', 'Commentaire de l\'analyste'],
      ...A.signaux.slice().sort((x, y) => (x.statut === 'écarté') - (y.statut === 'écarté') || Object.keys(PRIORITES).indexOf(x.prio) - Object.keys(PRIORITES).indexOf(y.prio) || Object.keys(THEMES).indexOf(x.theme) - Object.keys(THEMES).indexOf(y.theme))
        .map((s, i) => [i + 1, s.id, s.theme, s.type, s.prio, refsModele(s), sansXlfn(s.formule || ''), s.constat, s.impact || '', s.reco || '', s.regle || '',
        meta.date || '', s.statut === 'écarté' ? 'Écarté (faux positif)' : s.suivi || 'Ouvert', s.reponse || '', s.dateReponse || '', s.note || ''])];
    const glo = [['Code', 'Signification'], ...Object.entries(THEMES), ['', ''], ['Priorité', 'Signification'], ...Object.entries(PRIORITES), ['', ''],
      ['Statut', 'Signification'], ['Ouvert', 'À traiter par le modélisateur'], ['En attente', 'Attente d\'une information complémentaire'], ['Partiellement traité', 'Réponse partielle, à clarifier'], ['Fermé', 'Traité et vérifié par l\'analyste'],
      ['Écarté (faux positif)', 'Signal automatique écarté par l\'analyste après vérification'], ['', ''],
      ['Type de feuille', 'Signification'], ['Input', 'Feuille d\'hypothèses saisies'], ['Calcul', 'Feuille de calcul'], ['Output', 'États, ratios, tableaux de bord'], ['Transversal', 'Plusieurs feuilles ou le classeur entier']];
    const ch = [['Feuille', ...AXES, 'Total', 'dont critiques et majeurs'],
      ...Object.entries(Sy.carte).map(([k, v]) => [k, v[0], v[1], v[2], v[3], v[0] + v[1] + v[2] + v[3], v[4]])];
    return classeur([
      { nom: 'Synthèse', lignes: syn, largeurs: [48, 90] },
      { nom: 'Q&A', lignes: qa, largeurs: [5, 7, 7, 11, 9, 32, 48, 70, 55, 55, 24, 12, 13, 40, 12, 30], filtre: true },
      { nom: 'Glossaire', lignes: glo, largeurs: [26, 70] },
      { nom: 'Carte_chaleur', lignes: ch, largeurs: [24, 14, 14, 14, 14, 10, 14] },
      ...(meta.feuilles || []),
    ]);
  }

  function markdown(A, meta = {}) {
    const Sy = synthese(A);
    for (const s of A.signaux) qualifier(s);
    const L = Sy.actifs, Q = compterQA(L);
    const l = [];
    l.push('# Revue du modèle « ' + (meta.fichier || 'classeur') + ' »', '');
    l.push('Revue automatique modele43 du ' + (meta.date || '') + ', à confirmer par l\'analyste. Le classeur n\'a pas été modifié.', '');
    l.push('## Verdict', '', (meta.finalite ? 'Finalité déclarée : ' + meta.finalite + '.' : ''), '',
      '- **Le fichier Excel est-il fiable ?** ' + Sy.modele.verdict + '.',
      '- **Le projet tient-il la route ?** ' + Sy.projet.verdict + (meta.referentiel ? ' (référentiel « ' + meta.referentiel + ' »)' : '') + '.', '');
    l.push('**' + L.length + ' points de revue** : ' + Object.keys(PRIORITES).map((p) => Q.parP[p].length + ' de priorité ' + p.toLowerCase()).join(', ') + '.', '');
    l.push('| Thème | Élevée | Moyenne | Faible |', '|---|---|---|---|');
    for (const [t, nom] of Object.entries(THEMES)) if (Q.parT[t].length) l.push('| ' + t + ' — ' + nom + ' | ' + Object.keys(PRIORITES).map((p) => Q.parT[t].filter((s) => s.prio === p).length).join(' | ') + ' |');
    l.push('');
    const prio = Q.parP['Élevée'];
    if (prio.length) {
      l.push('## Points de priorité élevée', '');
      prio.forEach((s) => {
        l.push('### ' + s.id + ' · ' + s.theme + ' · ' + refsModele(s), '', s.constat, '');
        if (s.impact) l.push('*Pourquoi c\'est important.* ' + s.impact, '');
        if (s.formule) l.push('```', sansXlfn(s.formule), '```', '');
        l.push('*Recommandation.* ' + s.reco, '');
      });
    }
    const moy = Q.parP.Moyenne;
    if (moy.length) {
      l.push('## Points de priorité moyenne', '');
      moy.forEach((s) => l.push('- **' + s.id + ' · ' + s.theme + ' · ' + refsModele(s).slice(0, 80) + '** — ' + s.constat));
      l.push('');
    }
    if (meta.sections) l.push(...meta.sections, '');
    l.push('## Périmètre et limites', '',
      '- ' + A.stats.feuilles + ' feuilles, ' + A.stats.formules + ' formules et ' + A.stats.constantes + ' valeurs saisies lues.',
      '- Les valeurs sont celles enregistrées dans le fichier (dernier calcul d\'Excel) ; le classeur n\'est pas recalculé.',
      '- Les points de cohérence économique sont des signaux : ils demandent le jugement de l\'analyste.',
      '- Taux fiscaux non vérifiés : à confirmer avec le Code général des impôts et la loi de finances en vigueur.',
      '- Le registre complet (statut, réponse du modélisateur) est dans le rapport Excel, onglet Q&A.');
    return l.join('\n');
  }

  const api = { AXES, SEVERITES, THEMES, PRIORITES, SUIVIS, qualifier, typeFeuille, lireClasseur, analyser, synthese, exporterRegistre, markdown, normaliser, constantes, profondeurSi, decaler, classeur, dependDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.M43 = racine.M43 || {};
  racine.M43.revue = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
