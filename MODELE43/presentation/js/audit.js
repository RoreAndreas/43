/* modele43 — audit sectoriel d'un classeur au regard d'un référentiel.
   Un référentiel décrit, pour un secteur : les blocs du business model, les
   indicateurs à lire dans le modèle (libellés recherchés, unités, seuils), les
   indicateurs calculés, les règles d'alerte, la matrice des risques, les tests
   de sensibilité attendus et la liste de questions. Il s'importe en .json ou en
   .xlsx et se lit dans le navigateur : rien ne quitte la machine.
   Les valeurs lues sont des PROPOSITIONS : la cellule source est toujours
   affichée et l'analyste valide, choisit un autre candidat ou saisit la valeur. */
(function (racine) {
  'use strict';
  const estNode = typeof module !== 'undefined' && module.exports;
  const Rv = estNode ? require('./revue.js') : racine.M43.revue;
  const Z = estNode ? require('./zip.js') : racine.M43.zip;

  const norm = (s) => String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const cleUnite = (s) => norm(s).replace(/\s+/g, '');
  const cacheRe = new Map();
  function rx(m) {
    if (!cacheRe.has(m)) { let r = null; try { r = new RegExp(norm(m), 'i'); } catch (e) { r = null; } cacheRe.set(m, r); }
    return cacheRe.get(m);
  }
  const INDICATIF = 'Indicatif modele43 — à remplacer par votre référentiel';

  /* ------------------------------------------------------------------ */
  /* Expressions (calculs et règles) : arithmétique sûre, sans eval       */
  /* ------------------------------------------------------------------ */
  function compiler(src) {
    const toks = [];
    const re = /\s*(?:(\d+(?:[.,]\d+)?(?:e[+-]?\d+)?)|([A-Za-z_À-ɏ][\wÀ-ɏ]*)|(<=|>=|==|!=|&&|\|\||[-+*/^(),<>!=]))/gy;
    let m, pos = 0;
    const s = String(src || '').trim();
    while (pos < s.length) {
      re.lastIndex = pos;
      m = re.exec(s);
      if (!m || m[0] === '') throw new Error('Expression illisible près de « ' + s.slice(pos, pos + 12) + ' »');
      pos = re.lastIndex;
      if (m[1]) toks.push({ t: 'n', v: +m[1].replace(',', '.') });
      else if (m[2]) {
        const w = m[2].toLowerCase();
        if (w === 'et' || w === 'and') toks.push({ t: 'o', v: '&&' });
        else if (w === 'ou' || w === 'or') toks.push({ t: 'o', v: '||' });
        else if (w === 'non' || w === 'not') toks.push({ t: 'o', v: '!' });
        else toks.push({ t: 'id', v: m[2] });
      } else toks.push({ t: 'o', v: m[3] === '=' ? '==' : m[3] });
    }
    let i = 0;
    const voir = (v) => toks[i] && toks[i].t === 'o' && toks[i].v === v;
    const prendre = (v) => { if (!voir(v)) throw new Error('« ' + v + ' » attendu dans « ' + s + ' »'); i++; };
    function ou() { let a = et(); while (voir('||')) { i++; a = ['||', a, et()]; } return a; }
    function et() { let a = cmp(); while (voir('&&')) { i++; a = ['&&', a, cmp()]; } return a; }
    function cmp() {
      const a = add();
      for (const op of ['<=', '>=', '==', '!=', '<', '>']) if (voir(op)) { i++; return [op, a, add()]; }
      return a;
    }
    function add() { let a = mul(); while (voir('+') || voir('-')) { const op = toks[i++].v; a = [op, a, mul()]; } return a; }
    function mul() { let a = un(); while (voir('*') || voir('/')) { const op = toks[i++].v; a = [op, a, un()]; } return a; }
    function un() { if (voir('-')) { i++; return ['neg', un()]; } if (voir('!')) { i++; return ['!', un()]; } return pw(); }
    function pw() { const a = prim(); if (voir('^')) { i++; return ['^', a, un()]; } return a; }
    function prim() {
      const k = toks[i++];
      if (!k) throw new Error('Expression incomplète : « ' + s + ' »');
      if (k.t === 'n') return ['n', k.v];
      if (k.t === 'id') {
        if (voir('(')) {
          i++;
          const args = [];
          if (!voir(')')) { args.push(ou()); while (voir(',')) { i++; args.push(ou()); } }
          prendre(')');
          return ['f', k.v.toLowerCase(), args];
        }
        return ['id', k.v];
      }
      if (k.t === 'o' && k.v === '(') { const a = ou(); prendre(')'); return a; }
      throw new Error('Symbole inattendu « ' + k.v + ' » dans « ' + s + ' »');
    }
    const ast = ou();
    if (i < toks.length) throw new Error('Fin d\'expression inattendue dans « ' + s + ' »');
    return ast;
  }
  const nul = (x) => x === null || x === undefined || (typeof x === 'number' && !isFinite(x));
  function evaluer(ast, env) {
    const e = (a) => evaluer(a, env);
    switch (ast[0]) {
      case 'n': return ast[1];
      case 'id': { const v = env[ast[1]]; return nul(v) ? null : v; }
      case 'neg': { const a = e(ast[1]); return nul(a) ? null : -a; }
      case '!': { const a = e(ast[1]); return nul(a) ? null : !a; }
      case '&&': { const a = e(ast[1]), b = e(ast[2]); if (a === false || b === false) return false; return nul(a) || nul(b) ? null : !!(a && b); }
      case '||': { const a = e(ast[1]), b = e(ast[2]); if (a === true || b === true) return true; return nul(a) || nul(b) ? null : !!(a || b); }
      case 'f': {
        const f = ast[1], args = ast[2];
        if (f === 'nd') return null;
        if (f === 'present') return !nul(e(args[0]));
        if (f === 'nz') { const a = e(args[0]); return nul(a) ? (args[1] ? e(args[1]) : 0) : a; }
        if (f === 'si' || f === 'if') { const c = e(args[0]); return nul(c) ? null : c ? e(args[1]) : e(args[2]); }
        const v = args.map(e);
        if (v.some(nul)) return null;
        if (f === 'min') return Math.min(...v);
        if (f === 'max') return Math.max(...v);
        if (f === 'abs') return Math.abs(v[0]);
        throw new Error('Fonction inconnue : ' + f);
      }
      default: {
        const a = e(ast[1]), b = e(ast[2]);
        if (nul(a) || nul(b)) return null;
        switch (ast[0]) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': return b === 0 ? null : a / b; case '^': return Math.pow(a, b);
          case '<': return a < b; case '<=': return a <= b; case '>': return a > b; case '>=': return a >= b;
          case '==': return Math.abs(a - b) < 1e-9; case '!=': return Math.abs(a - b) >= 1e-9;
        }
      }
    }
    return null;
  }
  const identifiants = (ast, out = new Set()) => {
    if (!Array.isArray(ast)) return out;
    if (ast[0] === 'id') out.add(ast[1]);
    else if (ast[0] === 'f') ast[2].forEach((a) => identifiants(a, out));
    else ast.slice(1).forEach((a) => identifiants(a, out));
    return out;
  };

  /* ------------------------------------------------------------------ */
  /* Lecture des indicateurs dans le classeur                             */
  /* ------------------------------------------------------------------ */
  const FEUILLES_SYNTHESE = /tdb|tableau de bord|synth|dashboard|summary|output|resultat|ratios?|analyse/;

  function indexer(C) {
    const etiquettes = [];
    C.feuilles.forEach((F, k) => {
      F._ordre = k;
      for (const c of F.cellules.values()) if (typeof c.v === 'string' && c.n <= 30 && c.v.length <= 200) etiquettes.push({ F, c, t: norm(c.v) });
    });
    return { C, etiquettes, lignes: new Map() };
  }
  function ligneDe(I, F, r) {
    let L = I.lignes.get(F);
    if (!L) {
      L = new Map();
      for (const c of F.cellules.values()) { if (!L.has(c.row)) L.set(c.row, []); L.get(c.row).push(c); }
      for (const l of L.values()) l.sort((a, b) => a.n - b.n);
      I.lignes.set(F, L);
    }
    return L.get(r) || [];
  }
  // premier texte rencontré en remontant la colonne n depuis la ligne r (en-tête de tableau ou unité)
  function texteAuDessus(F, n, r, max = 40) {
    const col = Z.numVersCol(n);
    for (let k = r - 1; k >= Math.max(1, r - max); k--) {
      const c = F.cellules.get(col + k);
      if (c && typeof c.v === 'string' && c.v.trim()) return c.v.trim();
    }
    return '';
  }
  // motif simple « libellé » ou ancré « ancre => libellé » (le libellé est cherché sous l'ancre, à 6 lignes au plus)
  function decouperMotif(m) {
    const p = String(m).split('=>');
    return p.length > 1 ? { ancre: p[0].trim(), lib: p.slice(1).join('=>').trim() } : { ancre: null, lib: String(m).trim() };
  }
  // l'ancre est le premier libellé « parent » au-dessus, dans la même colonne (on saute les libellés frères : minimum, moyen, maximum…)
  const FRERES = /^(minimum|maximum|moyen(ne)?|min|max|average|mean|median|mediane|total|cible)$/;
  function ancreAuDessus(I, e, reAncre) {
    const col = e.c.col;
    for (let r = e.c.row - 1; r >= Math.max(1, e.c.row - 8); r--) {
      const c = e.F.cellules.get(col + r);
      if (!c || typeof c.v !== 'string' || !c.v.trim()) continue;
      const t = norm(c.v);
      if (FRERES.test(t)) continue;
      return reAncre.test(t);
    }
    return false;
  }
  function conversion(ind, unite) {
    const conv = ind.conversions || {};
    const k = cleUnite(unite);
    if (!k) return null;
    for (const [u, f] of Object.entries(conv)) if (cleUnite(u) === k) return +f;
    return null;
  }
  function valeurLigne(I, ind, e) {
    const cs = ligneDe(I, e.F, e.c.row).filter((c) => c.n > e.c.n);
    let nums = cs.filter((c) => typeof c.v === 'number');
    if (!nums.length) return null;
    if (ind.entete) {
      const re = rx(ind.entete);
      const ok = re ? nums.filter((c) => re.test(norm(texteAuDessus(e.F, c.n, c.row)))) : [];
      nums = [...ok, ...nums.filter((c) => !ok.includes(c))];
    } else if (ind.prendre === 'dernier') nums = nums.slice().reverse();
    for (const cible of nums.slice(0, 8)) {
      const x = mesurer(ind, e, cs, cible);
      if (!ind.plausible || (x.v >= ind.plausible[0] && x.v <= ind.plausible[1])) return x;
    }
    return null;
  }
  function mesurer(ind, e, cs, cible) {
    // unité : texte entre le libellé et la valeur, sinon en-tête de colonne, sinon dans le libellé
    let unite = '';
    const entre = cs.filter((c) => typeof c.v === 'string' && c.n < cible.n);
    for (const c of entre.reverse()) if (conversion(ind, c.v) !== null || cleUnite(c.v) === cleUnite(ind.unite)) { unite = c.v.trim(); break; }
    if (!unite) {
      const h = texteAuDessus(e.F, cible.n, cible.row);
      if (conversion(ind, h) !== null) unite = h;
    }
    if (!unite) { const p = /\(([^)]+)\)\s*$/.exec(e.c.v); if (p && conversion(ind, p[1]) !== null) unite = p[1]; }
    const f = unite ? conversion(ind, unite) : null;
    const v = cible.v * (f === null ? 1 : f);
    return { v, brut: cible.v, unite, ref: e.F.nom + '!' + cible.col + cible.row, feuille: e.F.nom, cellule: cible.col + cible.row, libelle: e.c.v.trim() };
  }
  function candidats(I, ind) {
    const out = [];
    const vus = new Set();
    const pref = (ind.feuilles || []).map(rx).filter(Boolean);
    const rang = (F) => {
      const n = norm(F.nom);
      const p = pref.findIndex((r) => r.test(n));
      return p >= 0 ? p : pref.length + (FEUILLES_SYNTHESE.test(n) ? 0 : 1);
    };
    (ind.motifs || []).forEach((m, im) => {
      const { ancre, lib } = decouperMotif(m);
      const re = rx(lib), ra = ancre ? rx(ancre) : null;
      if (!re) return;
      const hits = I.etiquettes.filter((e) => re.test(e.t)).sort((a, b) => rang(a.F) - rang(b.F) || a.F._ordre - b.F._ordre || a.c.row - b.c.row || a.c.n - b.c.n);
      for (const e of hits) {
        if (out.length >= 15) return;
        if (ra && !ancreAuDessus(I, e, ra)) continue;
        const x = valeurLigne(I, ind, e);
        if (!x || vus.has(x.ref)) continue;
        vus.add(x.ref);
        out.push(Object.assign(x, { motif: im }));
      }
    });
    return out;
  }
  // valeur lue à une adresse saisie par l'analyste : « Feuille!N14 » ou « N14 » (dans la feuille du candidat courant)
  function lireAdresse(C, adresse, feuilleDefaut) {
    const m = /^\s*(?:'?([^'!]+)'?!)?\$?([A-Za-z]{1,3})\$?(\d+)\s*$/.exec(String(adresse || ''));
    if (!m) return null;
    const nom = m[1] || feuilleDefaut;
    const F = C.feuilles.find((x) => x.nom === nom) || C.feuilles.find((x) => norm(x.nom) === norm(nom));
    if (!F) return null;
    const c = F.cellules.get(m[2].toUpperCase() + m[3]);
    return c && typeof c.v === 'number' ? { v: c.v, ref: F.nom + '!' + c.col + c.row, feuille: F.nom, cellule: c.col + c.row } : null;
  }

  /* ------------------------------------------------------------------ */
  /* Audit                                                                */
  /* ------------------------------------------------------------------ */
  function formater(v, unite) {
    if (nul(v)) return 'n.d.';
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    const u = String(unite || '');
    const nf = (x, d) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(x);
    if (/%/.test(u)) return nf(v * 100, Math.abs(v) < 0.1 ? 2 : 1) + ' %';
    if (Math.abs(v) >= 1e9) return nf(v / 1e9, 2) + ' Md' + (u ? ' ' + u : '');
    if (Math.abs(v) >= 1e6) return nf(v / 1e6, 2) + ' M' + (u ? ' ' + u : '');
    return nf(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 2 : 4) + (u ? ' ' + u : '');
  }
  function statutDe(k) {
    if (nul(k.v)) return 'manquant';
    if (nul(k.min) && nul(k.max)) return 'info';
    if ((!nul(k.min) && k.v < k.min) || (!nul(k.max) && k.v > k.max)) return 'hors';
    return 'ok';
  }
  const seuilTexte = (k) => {
    if (nul(k.min) && nul(k.max)) return '';
    if (!nul(k.min) && !nul(k.max)) {
      const pct = /%/.test(k.unite || '');
      const a = formater(k.min, pct ? k.unite : ''), b = formater(k.max, k.unite);
      return (pct ? a.replace(/\s*%.*$/, '') : a) + ' à ' + b;
    }
    return !nul(k.min) ? '≥ ' + formater(k.min, k.unite) : '≤ ' + formater(k.max, k.unite);
  };

  /* surcharges : { idIndicateur: { candidat: index } | { valeur: nombre } | { adresse: 'Feuille!A1' } } */
  function auditer(C, ref, surcharges = {}) {
    const I = indexer(C);
    const env = {}, kpis = [], erreurs = [];
    for (const ind of ref.indicateurs || []) {
      const cands = candidats(I, ind);
      const s = surcharges[ind.id] || {};
      let choix = null, mode = 'absent';
      if (!nul(s.valeur)) { choix = { v: +s.valeur, ref: s.source || 'saisie analyste', libelle: s.source || 'Saisie de l\'analyste' }; mode = 'analyste'; }
      else if (s.adresse) { const x = lireAdresse(C, s.adresse, cands[0] && cands[0].feuille); if (x) { choix = Object.assign(x, { libelle: 'Cellule désignée par l\'analyste' }); mode = 'analyste'; } }
      else if (s.candidat !== undefined && cands[s.candidat]) { choix = cands[s.candidat]; mode = 'analyste'; }
      if (!choix && cands.length) { choix = cands[0]; mode = 'auto'; }
      const k = Object.assign({}, ind, { type: 'lu', v: choix ? choix.v : null, source: choix, candidats: cands, mode, valide: !!s.valide });
      // plusieurs valeurs distinctes pour le même libellé (phases, scénarios) : à arbitrer par l'analyste
      if (mode === 'auto' && cands.length > 1) {
        const meme = cands.filter((x) => x.motif === cands[0].motif && x.feuille === cands[0].feuille && norm(x.libelle) === norm(cands[0].libelle));
        const distinctes = [...new Set(meme.map((x) => Math.round(x.v * 1e6) / 1e6))];
        if (distinctes.length > 1) k.ambigu = distinctes.slice(0, 5);
      }
      k.statut = statutDe(k);
      env[ind.id] = k.v;
      kpis.push(k);
    }
    for (const cal of ref.calculs || []) {
      let v = null, ids = [];
      try { const ast = compiler(cal.formule); ids = [...identifiants(ast)]; v = evaluer(ast, env); } catch (e) { erreurs.push(cal.id + ' : ' + e.message); }
      if (typeof v === 'boolean') v = v ? 1 : 0;
      const s = surcharges[cal.id] || {};
      const k = Object.assign({}, cal, { type: 'calcul', v: nul(s.valeur) ? v : +s.valeur, mode: nul(s.valeur) ? (nul(v) ? 'absent' : 'calcul') : 'analyste', depend: ids, valide: !!s.valide,
        source: { ref: '= ' + cal.formule, libelle: 'Calculé : ' + cal.formule } });
      k.statut = statutDe(k);
      env[cal.id] = k.v;
      kpis.push(k);
    }
    const parId = Object.fromEntries(kpis.map((k) => [k.id, k]));
    const remplir = (txt) => String(txt || '').replace(/\{([\w]+)\}/g, (t, id) => (parId[id] ? formater(parId[id].v, parId[id].unite) : t));
    const regles = [];
    for (const r of ref.regles || []) {
      let etat = null, ids = [];
      try { const ast = compiler(r.condition); ids = [...identifiants(ast)]; etat = evaluer(ast, env); } catch (e) { erreurs.push(r.id + ' : ' + e.message); }
      regles.push(Object.assign({}, r, { etat: nul(etat) ? null : !!etat, depend: ids, texte: remplir(r.constat), recoTexte: remplir(r.reco) }));
    }
    const sensibilites = (ref.sensibilites || []).map((t) => {
      const trouve = [];
      for (const m of t.motifs || []) {
        const re = rx(m);
        if (!re) continue;
        for (const e of I.etiquettes) if (re.test(e.t) && trouve.length < 6 && !trouve.includes(e.F.nom + '!' + e.c.col + e.c.row)) trouve.push(e.F.nom + '!' + e.c.col + e.c.row);
      }
      return Object.assign({}, t, { trouve });
    });
    // signaux pour le registre (axe 4)
    const signaux = [];
    const cellsDe = (ids) => ids.map((id) => parId[id] && parId[id].source && parId[id].source.feuille ? parId[id].source.ref : null).filter(Boolean);
    const nomRef = ref.nom || ref.id;
    for (const r of regles.filter((x) => x.etat === true)) {
      const cells = cellsDe(r.depend);
      signaux.push({ id: 'S-' + r.id, axe: 3, sev: r.severite || 'Majeur', feuille: [...new Set(cells.map((c) => c.split('!')[0]))].join(', ') || '(référentiel)', cellules: cells.join(', '),
        regle: 'Référentiel « ' + nomRef + ' » · ' + r.id + (r.source ? ' · ' + r.source : ''), constat: r.texte, reco: r.recoTexte || '', bloc: r.bloc || '' });
    }
    for (const k of kpis.filter((x) => x.statut === 'hors' && x.alerte !== false && !regles.some((r) => r.etat === true && r.depend.includes(x.id)))) {
      signaux.push({ id: 'S-' + k.id, axe: 3, sev: k.severite || 'Majeur', feuille: k.source && k.source.feuille ? k.source.feuille : '(référentiel)', cellules: k.source && k.source.feuille ? k.source.ref : '',
        regle: 'Référentiel « ' + nomRef + ' » · ' + k.id + (k.sourceSeuil ? ' · ' + k.sourceSeuil : ''), constat: k.libelle + ' : ' + formater(k.v, k.unite) + ', hors de la plage du référentiel (' + seuilTexte(k) + ').',
        reco: k.commentaire || 'Justifier l\'hypothèse (étude, contrat, comparables) ou l\'aligner sur le référentiel.', bloc: k.bloc || '' });
    }
    for (const k of kpis.filter((x) => x.statut === 'manquant' && x.requis)) {
      signaux.push({ id: 'S-' + k.id, axe: 3, sev: 'Observation', feuille: '(classeur)', cellules: '', regle: 'Référentiel « ' + nomRef + ' » · ' + k.id,
        constat: k.libelle + ' : introuvable dans le modèle.', reco: 'Localiser la cellule (onglet Indicateurs) ou ajouter l\'hypothèse au modèle.', bloc: k.bloc || '' });
    }
    return { ref, kpis, parId, regles, sensibilites, signaux, erreurs };
  }

  /* bilan du projet au regard du référentiel (pour la synthèse) */
  function bilan(audit, evals = {}) {
    const kp = audit.kpis;
    const n = (st) => kp.filter((k) => k.statut === st).length;
    const reg = audit.regles.filter((r) => r.etat === true);
    const risques = (audit.ref.risques || []).map((r) => (evals.risques || {})[r.id] || {});
    const q = (audit.ref.questions || []).map((x) => (evals.questions || {})[x.id] || {});
    return {
      kpis: { total: kp.length, ok: n('ok'), hors: n('hors'), info: n('info'), manquant: n('manquant'), valides: kp.filter((k) => k.valide).length },
      regles: { declenchees: reg.length, critiques: reg.filter((r) => r.severite === 'Critique').length, majeures: reg.filter((r) => (r.severite || 'Majeur') === 'Majeur').length,
        non_evaluables: audit.regles.filter((r) => r.etat === null).length },
      risques: { total: risques.length, non_couverts: risques.filter((r) => r.etat === 'Non couvert').length, partiels: risques.filter((r) => r.etat === 'Partiel').length,
        couverts: risques.filter((r) => r.etat === 'Couvert').length, a_evaluer: risques.filter((r) => !r.etat || r.etat === 'À évaluer').length },
      questions: { total: q.length, ok: q.filter((x) => x.etat === 'Conforme').length, ko: q.filter((x) => x.etat === 'Non conforme').length, ouvertes: q.filter((x) => !x.etat || x.etat === 'À justifier').length },
      sensibilites: { total: audit.sensibilites.length, trouvees: audit.sensibilites.filter((s) => s.trouve.length).length },
    };
  }

  /* ------------------------------------------------------------------ */
  /* Import / export d'un référentiel                                     */
  /* ------------------------------------------------------------------ */
  const liste = (x) => (Array.isArray(x) ? x : String(x === null || x === undefined ? '' : x).split(/\s*[;\n]\s*/)).map((s) => String(s).trim()).filter(Boolean);
  const nombre = (x) => (x === null || x === undefined || x === '' ? null : typeof x === 'number' ? x : isFinite(+String(x).replace(',', '.').replace('%', '')) ? +String(x).replace(',', '.').replace('%', '') / (/%/.test(x) ? 100 : 1) : null);
  function conversions(x) {
    if (x && typeof x === 'object' && !Array.isArray(x)) return x;
    const o = {};
    for (const p of liste(x)) { const m = /^(.+?)\s*=\s*([-\d.,e/]+)$/i.exec(p); if (m) o[m[1].trim()] = /\//.test(m[2]) ? m[2].split('/').reduce((a, b) => a / +b) : +m[2].replace(',', '.'); }
    return o;
  }
  function normaliserRef(r) {
    const out = {
      id: String(r.id || 'referentiel').trim(), nom: String(r.nom || r.id || 'Référentiel importé').trim(), version: String(r.version || ''), source: String(r.source || ''),
      secteur: String(r.secteur || ''), profil: r.profil === 'projet' ? 'projet' : 'entreprise', equation: String(r.equation || ''), description: String(r.description || ''),
      blocs: (r.blocs || []).map((b) => ({ id: String(b.id).trim(), libelle: String(b.libelle || b.id) })).filter((b) => b.id),
      indicateurs: (r.indicateurs || []).map((k) => ({ id: String(k.id).trim(), bloc: String(k.bloc || ''), libelle: String(k.libelle || k.id), unite: String(k.unite || ''),
        motifs: liste(k.motifs), feuilles: liste(k.feuilles), entete: k.entete ? String(k.entete) : '', prendre: k.prendre === 'dernier' ? 'dernier' : 'premier',
        conversions: conversions(k.conversions), plausible: Array.isArray(k.plausible) ? k.plausible.map(Number) : (k.plausible_min !== undefined || k.plausible_max !== undefined) && (nombre(k.plausible_min) !== null || nombre(k.plausible_max) !== null) ? [nombre(k.plausible_min) ?? -Infinity, nombre(k.plausible_max) ?? Infinity] : null,
        min: nombre(k.min), max: nombre(k.max), sourceSeuil: String(k.sourceSeuil || k.source_seuil || ''), severite: k.severite || '', requis: k.requis === true || /^(oui|vrai|true|1)$/i.test(String(k.requis || '')),
        commentaire: String(k.commentaire || '') })).filter((k) => k.id),
      calculs: (r.calculs || []).map((k) => ({ id: String(k.id).trim(), bloc: String(k.bloc || ''), libelle: String(k.libelle || k.id), unite: String(k.unite || ''), formule: String(k.formule || ''),
        min: nombre(k.min), max: nombre(k.max), sourceSeuil: String(k.sourceSeuil || k.source_seuil || ''), severite: k.severite || '', commentaire: String(k.commentaire || '') })).filter((k) => k.id && k.formule),
      regles: (r.regles || []).map((k) => ({ id: String(k.id).trim(), bloc: String(k.bloc || ''), condition: String(k.condition || ''), severite: ['Critique', 'Majeur', 'Mineur', 'Observation'].includes(k.severite) ? k.severite : 'Majeur',
        constat: String(k.constat || ''), reco: String(k.reco || k.recommandation || ''), source: String(k.source || '') })).filter((k) => k.id && k.condition),
      risques: (r.risques || []).map((k) => ({ id: String(k.id).trim(), categorie: String(k.categorie || ''), risque: String(k.risque || ''), indicateurs: liste(k.indicateurs), mitigants: liste(k.mitigants),
        importance: String(k.importance || 'Moyenne') })).filter((k) => k.id && k.risque),
      sensibilites: (r.sensibilites || []).map((k) => ({ id: String(k.id).trim(), test: String(k.test || ''), description: String(k.description || ''), motifs: liste(k.motifs) })).filter((k) => k.id && k.test),
      questions: (r.questions || []).map((k) => ({ id: String(k.id).trim(), bloc: String(k.bloc || ''), question: String(k.question || ''), preuve: String(k.preuve || ''), importance: String(k.importance || 'Moyenne') })).filter((k) => k.id && k.question),
      marche: normaliserMarche(r.marche),
    };
    return out;
  }
  /* Données de marché : par indicateur, une fourchette (bas, central, haut) et sa source. Jamais pré-remplies. */
  function normaliserMarche(m) {
    const l = Array.isArray(m) ? m : Object.entries(m || {}).map(([id, x]) => Object.assign({ id }, x));
    const out = {};
    for (const x of l) {
      const id = String(x.id || '').trim();
      if (!id) continue;
      const o = { bas: nombre(x.bas ?? x.marche_bas), central: nombre(x.central ?? x.marche_central), haut: nombre(x.haut ?? x.marche_haut),
        source: String(x.source || x.marche_source || ''), date: x.date instanceof Date ? x.date.toISOString().slice(0, 10) : String(x.date ?? x.marche_date ?? ''), commentaire: String(x.commentaire || '') };
      if (o.bas !== null || o.central !== null || o.haut !== null || o.source) out[id] = o;
    }
    return out;
  }
  /** Position d'une valeur dans la fourchette de marché. */
  function comparer(v, M) {
    if (v === null || v === undefined || !isFinite(v) || !M) return { position: 'nd' };
    const bas = M.bas ?? null, haut = M.haut ?? null, c = M.central ?? null;
    const position = bas !== null && v < bas ? 'dessous' : haut !== null && v > haut ? 'dessus' : bas !== null || haut !== null ? 'dans' : c !== null ? 'central' : 'nd';
    return { position, ecart: c !== null && c !== 0 ? (v - c) / Math.abs(c) : null };
  }
  function valider(ref) {
    const msg = [];
    const ids = new Set([...ref.indicateurs.map((k) => k.id), ...ref.calculs.map((k) => k.id)]);
    for (const k of ref.indicateurs) for (const m of k.motifs) { const { ancre, lib } = decouperMotif(m); if (!rx(lib) || (ancre && !rx(ancre))) msg.push(k.id + ' : motif invalide « ' + m + ' »'); }
    for (const k of [...ref.calculs.map((c) => [c.id, c.formule]), ...ref.regles.map((c) => [c.id, c.condition])]) {
      try { for (const x of identifiants(compiler(k[1]))) if (!ids.has(x)) msg.push(k[0] + ' : indicateur inconnu « ' + x + ' »'); } catch (e) { msg.push(k[0] + ' : ' + e.message); }
    }
    return msg;
  }
  function depuisJson(texte) {
    const r = JSON.parse(texte);
    return normaliserRef(r);
  }
  // Classeur de référentiel : feuilles Référentiel, Blocs, Indicateurs, Calculs, Règles, Risques, Sensibilités, Questions (ligne 1 = en-têtes)
  const COLS = {
    id: /^(id|code|identifiant)$/, bloc: /^bloc/, libelle: /^(libelle|indicateur|nom)$/, unite: /^unite/, motifs: /^motifs?|libelles? recherches/, feuilles: /^feuilles?/, entete: /^(en-?tete|colonne)/,
    prendre: /^prendre/, conversions: /^conversions?/, plausible_min: /^plausible.*min/, plausible_max: /^plausible.*max/, min: /^(seuil )?min/, max: /^(seuil )?max/, source_seuil: /^source (du )?seuil/,
    severite: /^severite/, requis: /^requis|obligatoire/, commentaire: /^commentaire|note/, formule: /^formule/, condition: /^condition/, constat: /^constat/, reco: /^reco/, source: /^source$/,
    categorie: /^categorie/, risque: /^risque$/, indicateurs: /^indicateurs? lies|^indicateurs$/, mitigants: /^mitigants?|^attenuation/, importance: /^importance|poids/, test: /^test/, description: /^description/,
    question: /^question/, preuve: /^preuve/, marche_bas: /^(marche )?bas$/, marche_central: /^(marche )?(central|median|mediane|moyen|moyenne)$/, marche_haut: /^(marche )?haut$/, date: /^date/,
  };
  function depuisClasseur(C) {
    const feuille = (re) => C.feuilles.find((F) => re.test(norm(F.nom)));
    const table = (F) => {
      if (!F) return [];
      const L = new Map();
      for (const c of F.cellules.values()) { if (!L.has(c.row)) L.set(c.row, {}); L.get(c.row)[c.n] = c.v; }
      const rows = [...L.keys()].sort((a, b) => a - b);
      if (!rows.length) return [];
      const ent = L.get(rows[0]);
      const champs = {};
      for (const [n, t] of Object.entries(ent)) { const k = Object.keys(COLS).find((x) => COLS[x].test(norm(t))); if (k && !Object.values(champs).includes(k)) champs[n] = k; }
      return rows.slice(1).map((r) => { const o = {}; for (const [n, k] of Object.entries(champs)) if (L.get(r)[n] !== undefined) o[k] = L.get(r)[n]; return o; }).filter((o) => Object.keys(o).length);
    };
    const meta = {};
    const Fm = feuille(/^referentiel|^meta|^lisez/);
    if (Fm) {
      const L = new Map();
      for (const c of Fm.cellules.values()) { if (!L.has(c.row)) L.set(c.row, {}); L.get(c.row)[c.n] = c.v; }
      for (const r of L.values()) if (r[1] && r[2] !== undefined) meta[norm(r[1]).replace(/[^a-z]/g, '')] = r[2];
    }
    return normaliserRef({ id: meta.id || meta.identifiant, nom: meta.nom, version: meta.version, source: meta.source, secteur: meta.secteur, profil: /projet/.test(norm(meta.profil)) ? 'projet' : 'entreprise',
      equation: meta.equation, description: meta.description,
      blocs: table(feuille(/^blocs?/)), indicateurs: table(feuille(/^indicateurs?/)), calculs: table(feuille(/^calculs?/)), regles: table(feuille(/^regles?/)),
      risques: table(feuille(/^risques?/)), sensibilites: table(feuille(/^sensibilites?/)), questions: table(feuille(/^questions?|^checklist/)),
      marche: table(feuille(/^marche|^donnees de marche|^benchmark/)).map((o) => ({ id: o.id, bas: o.marche_bas, central: o.marche_central, haut: o.marche_haut, source: o.source, date: o.date, commentaire: o.commentaire })) });
  }
  async function lireReferentiel(octets, nomFichier) {
    if (/\.json$/i.test(nomFichier)) return depuisJson(new TextDecoder().decode(octets));
    const C = await Rv.lireClasseur(octets);
    return depuisClasseur(C);
  }
  async function versClasseur(ref, marche) {
    const M = marche || ref.marche || {};
    const tous = [...ref.indicateurs, ...ref.calculs];
    const fmtConv = (o) => Object.entries(o || {}).map(([k, v]) => k + '=' + v).join(' ; ');
    const lisez = [['Clé', 'Valeur'], ['id', ref.id], ['nom', ref.nom], ['version', ref.version], ['source', ref.source], ['secteur', ref.secteur], ['profil', ref.profil === 'projet' ? 'projet' : 'entreprise'],
      ['equation', ref.equation], ['description', ref.description], [], ['Données de marché', 'Onglet « Marché » : pour chaque indicateur, la fourchette observée sur le marché (bas, central, haut), dans l\'unité indiquée, avec sa source et sa date. ' +
        'Ces données servent à comparer les chiffres figés du modèle. Laissez vide ce que vous ne savez pas sourcer.'], ['Mode d\'emploi', 'Une ligne par élément. Les listes se séparent par « ; ». Les motifs sont des expressions régulières sans accents ni majuscules (« ^tri projet$ »). ' +
      'Un motif « ancre => libellé » cherche le libellé dans les 6 lignes sous l\'ancre (ex. « ^adscr$ => ^minimum$ »). Les seuils en % s\'écrivent en décimal (0,15) ou avec % (15 %). ' +
      'Les formules et conditions utilisent les identifiants des indicateurs, + - * / ^, < <= > >= == !=, et, ou, non, min(), max(), abs(), si(c, a, b), present(x), nz(x), nd() (valeur absente).']];
    return Rv.classeur([
      { nom: 'Référentiel', lignes: lisez, largeurs: [18, 120] },
      { nom: 'Blocs', lignes: [['id', 'libellé'], ...ref.blocs.map((b) => [b.id, b.libelle])], largeurs: [16, 40] },
      { nom: 'Indicateurs', lignes: [['id', 'bloc', 'libellé', 'unité', 'motifs', 'feuilles', 'en-tête', 'prendre', 'conversions', 'plausible min', 'plausible max', 'seuil min', 'seuil max', 'source du seuil', 'sévérité', 'requis', 'commentaire'],
        ...ref.indicateurs.map((k) => [k.id, k.bloc, k.libelle, k.unite, k.motifs.join(' ; '), k.feuilles.join(' ; '), k.entete, k.prendre, fmtConv(k.conversions),
          k.plausible ? k.plausible[0] : '', k.plausible ? k.plausible[1] : '', k.min ?? '', k.max ?? '', k.sourceSeuil, k.severite, k.requis ? 'oui' : '', k.commentaire])],
        largeurs: [16, 12, 34, 12, 60, 18, 12, 9, 30, 10, 10, 10, 10, 30, 10, 8, 40] },
      { nom: 'Calculs', lignes: [['id', 'bloc', 'libellé', 'unité', 'formule', 'seuil min', 'seuil max', 'source du seuil', 'sévérité', 'commentaire'],
        ...ref.calculs.map((k) => [k.id, k.bloc, k.libelle, k.unite, k.formule, k.min ?? '', k.max ?? '', k.sourceSeuil, k.severite, k.commentaire])], largeurs: [16, 12, 34, 12, 50, 10, 10, 30, 10, 40] },
      { nom: 'Règles', lignes: [['id', 'bloc', 'condition', 'sévérité', 'constat', 'recommandation', 'source'], ...ref.regles.map((k) => [k.id, k.bloc, k.condition, k.severite, k.constat, k.reco, k.source])],
        largeurs: [8, 12, 44, 11, 60, 60, 24] },
      { nom: 'Risques', lignes: [['id', 'catégorie', 'risque', 'indicateurs liés', 'mitigants', 'importance'], ...ref.risques.map((k) => [k.id, k.categorie, k.risque, k.indicateurs.join(' ; '), k.mitigants.join(' ; '), k.importance])],
        largeurs: [8, 24, 50, 30, 70, 11] },
      { nom: 'Sensibilités', lignes: [['id', 'test', 'description', 'motifs'], ...ref.sensibilites.map((k) => [k.id, k.test, k.description, k.motifs.join(' ; ')])], largeurs: [8, 34, 60, 50] },
      { nom: 'Questions', lignes: [['id', 'bloc', 'question', 'preuve attendue', 'importance'], ...ref.questions.map((k) => [k.id, k.bloc, k.question, k.preuve, k.importance])], largeurs: [8, 12, 80, 50, 11] },
      { nom: 'Marché', lignes: [['id', 'indicateur', 'unité', 'bas', 'central', 'haut', 'source', 'date', 'commentaire'],
        ...tous.map((k) => { const m = M[k.id] || {}; return [k.id, k.libelle, k.unite, m.bas ?? '', m.central ?? '', m.haut ?? '', m.source || '', m.date || '', m.commentaire || '']; })],
        largeurs: [16, 44, 14, 12, 12, 12, 50, 12, 40] },
    ]);
  }

  /* feuilles ajoutées au registre exporté */
  function feuillesExport(audit, evals = {}) {
    const st = { ok: 'Conforme', hors: 'Hors seuil', info: 'Sans seuil', manquant: 'Non trouvé' };
    const blocs = Object.fromEntries((audit.ref.blocs || []).map((b) => [b.id, b.libelle]));
    const ek = evals.kpis || {}, er = evals.risques || {}, es = evals.sens || {}, eq = evals.questions || {};
    return [
      { nom: 'Indicateurs', largeurs: [16, 22, 34, 16, 14, 30, 34, 18, 12, 10, 30, 40], lignes: [['id', 'Bloc', 'Indicateur', 'Valeur', 'Unité', 'Source (cellule)', 'Libellé lu', 'Seuil', 'Statut', 'Mode', 'Source du seuil', 'Note de l\'analyste'],
        ...audit.kpis.map((k) => [k.id, blocs[k.bloc] || k.bloc, k.libelle, nul(k.v) ? '' : k.v, k.unite, k.source ? k.source.ref : '', k.source ? k.source.libelle : '', seuilTexte(k), st[k.statut],
          k.mode + (k.valide ? ' · validé' : ''), k.sourceSeuil || '', (ek[k.id] || {}).note || ''])] },
      { nom: 'Regles_sectorielles', largeurs: [8, 18, 44, 11, 12, 70, 60], lignes: [['id', 'Bloc', 'Condition', 'Sévérité', 'Déclenchée', 'Constat', 'Recommandation'],
        ...audit.regles.map((r) => [r.id, blocs[r.bloc] || r.bloc, r.condition, r.severite, r.etat === null ? 'non évaluable' : r.etat ? 'oui' : 'non', r.etat ? r.texte : '', r.etat ? r.recoTexte : ''])] },
      { nom: 'Risques', largeurs: [8, 24, 50, 40, 70, 11, 14, 50], lignes: [['id', 'Catégorie', 'Risque', 'Ce que dit le modèle', 'Mitigants attendus', 'Importance', 'Évaluation', 'Commentaire'],
        ...(audit.ref.risques || []).map((r) => [r.id, r.categorie, r.risque, r.indicateurs.map((id) => audit.parId[id] ? audit.parId[id].libelle + ' : ' + formater(audit.parId[id].v, audit.parId[id].unite) : id).join(' ; '),
          r.mitigants.join(' ; '), r.importance, (er[r.id] || {}).etat || 'À évaluer', (er[r.id] || {}).note || ''])] },
      { nom: 'Sensibilites', largeurs: [8, 34, 60, 12, 40, 30, 40], lignes: [['id', 'Test', 'Description', 'Dans le modèle', 'Cellules repérées', 'Résultat', 'Commentaire'],
        ...audit.sensibilites.map((s) => [s.id, s.test, s.description, s.trouve.length ? 'repéré' : 'non repéré', s.trouve.join(', '), (es[s.id] || {}).resultat || '', (es[s.id] || {}).note || ''])] },
      { nom: 'Checklist', largeurs: [8, 18, 80, 50, 11, 14, 50], lignes: [['id', 'Bloc', 'Question', 'Preuve attendue', 'Importance', 'Statut', 'Preuve obtenue / commentaire'],
        ...(audit.ref.questions || []).map((q) => [q.id, blocs[q.bloc] || q.bloc, q.question, q.preuve, q.importance, (eq[q.id] || {}).etat || 'À justifier', (eq[q.id] || {}).note || ''])] },
    ];
  }
  function sectionsMarkdown(audit, evals = {}) {
    const B = bilan(audit, evals);
    const blocs = audit.ref.blocs || [];
    const l = ['## Business model au regard du référentiel « ' + audit.ref.nom + ' »', ''];
    if (audit.ref.equation) l.push('*' + audit.ref.equation + '*', '');
    l.push('Indicateurs : ' + B.kpis.ok + ' conformes, ' + B.kpis.hors + ' hors seuil, ' + B.kpis.info + ' sans seuil, ' + B.kpis.manquant + ' non trouvés (' + B.kpis.valides + ' validés par l\'analyste). ' +
      'Règles déclenchées : ' + B.regles.declenchees + '. Risques non couverts : ' + B.risques.non_couverts + ' ; à évaluer : ' + B.risques.a_evaluer + '. Questions ouvertes : ' + B.questions.ouvertes + '.', '');
    l.push('| Bloc | Indicateur | Valeur | Seuil | Statut | Source |', '|---|---|---|---|---|---|');
    const st = { ok: 'conforme', hors: '**hors seuil**', info: '—', manquant: 'non trouvé' };
    for (const b of blocs) for (const k of audit.kpis.filter((x) => x.bloc === b.id)) l.push('| ' + b.libelle + ' | ' + k.libelle + ' | ' + formater(k.v, k.unite) + ' | ' + (seuilTexte(k) || '—') + ' | ' + st[k.statut] + ' | ' + (k.source && k.source.feuille ? k.source.ref : k.mode === 'calcul' ? 'calcul' : k.mode) + ' |');
    const reg = audit.regles.filter((r) => r.etat === true);
    if (reg.length) { l.push('', '### Alertes sectorielles', ''); reg.forEach((r) => l.push('- **' + r.severite + ' · ' + r.id + '** — ' + r.texte + (r.recoTexte ? ' ' + r.recoTexte : ''))); }
    const er = evals.risques || {};
    l.push('', '### Matrice des risques', '', '| Catégorie | Risque | Évaluation | Commentaire |', '|---|---|---|---|');
    for (const r of audit.ref.risques || []) l.push('| ' + r.categorie + ' | ' + r.risque + ' | ' + ((er[r.id] || {}).etat || 'À évaluer') + ' | ' + ((er[r.id] || {}).note || '') + ' |');
    l.push('', '### Sensibilités attendues', '');
    for (const s of audit.sensibilites) l.push('- ' + s.test + ' : ' + (s.trouve.length ? 'repéré (' + s.trouve.slice(0, 3).join(', ') + ')' : '**non repéré**') + ((evals.sens || {})[s.id] && evals.sens[s.id].resultat ? ' — résultat : ' + evals.sens[s.id].resultat : ''));
    return l;
  }

  /* ------------------------------------------------------------------ */
  /* Référentiels intégrés                                                */
  /* ------------------------------------------------------------------ */
  const MONTANT = { meur: 1e6, kfcfa: 1e3, mfcfa: 1e6, mxof: 1e6, kxof: 1e3, mds: 1e9, 'm€': 1e6, 'k€': 1e3, keur: 1e3, musd: 1e6, kusd: 1e3 };
  const MOIS_ANS = { mois: 1 / 12, months: 1 / 12, month: 1 / 12, ans: 1, an: 1, annee: 1, annees: 1, years: 1, year: 1 };
  const COMMUNES = [
    { id: 'Q01', bloc: '', question: 'La croissance du chiffre d\'affaires est-elle justifiée par un inducteur (marché, capacité, prix) ?', preuve: 'Étude de marché, contrats, capacité', importance: 'Haute' },
    { id: 'Q02', bloc: '', question: 'Les marges sont-elles cohérentes avec des comparables du secteur ?', preuve: 'Comparables, historique', importance: 'Moyenne' },
    { id: 'Q03', bloc: '', question: 'Les taux fiscaux sont-ils sourcés (CGI, loi de finances) et l\'impôt minimum pris en compte ?', preuve: 'CGI, loi de finances, agrément', importance: 'Moyenne' },
    { id: 'Q04', bloc: '', question: 'Les hypothèses de financement (taux, différés, covenants) correspondent-elles aux term sheets ?', preuve: 'Term sheets', importance: 'Haute' },
  ];
  const REFERENTIELS = {
    generique: normaliserRef({ id: 'generique', nom: 'Générique (toutes activités)', version: '1.0', source: 'modele43', profil: 'entreprise',
      blocs: [{ id: 'activite', libelle: 'Activité' }, { id: 'rentabilite', libelle: 'Rentabilité' }, { id: 'financement', libelle: 'Financement' }],
      questions: [...COMMUNES, { id: 'Q05', bloc: 'rentabilite', question: 'Les investissements couvrent-ils au moins le renouvellement (investissements / dotations ≥ 1 à maturité) ?', preuve: 'Plan d\'investissement', importance: 'Moyenne' },
        { id: 'Q06', bloc: 'activite', question: 'Les délais de BFR (clients, stocks, fournisseurs) sont-ils réalistes pour le secteur et le pays ?', preuve: 'Balance âgée, historique', importance: 'Moyenne' },
        { id: 'Q07', bloc: 'rentabilite', question: 'Le CMPC est-il cohérent avec le pays et le secteur ? Le poids de la valeur terminale est-il raisonnable ?', preuve: 'Note CMPC (wacc43)', importance: 'Moyenne' }] }),
    distribution: normaliserRef({ id: 'distribution', nom: 'Distribution (négoce, gros, détail)', version: '1.0', source: 'modele43', profil: 'entreprise',
      blocs: [{ id: 'marche', libelle: 'Marché & ventes' }, { id: 'achats', libelle: 'Achats & marge' }, { id: 'bfr', libelle: 'Stocks & BFR' }, { id: 'financement', libelle: 'Financement' }],
      questions: [...COMMUNES, { id: 'D01', bloc: 'achats', question: 'La marge commerciale est-elle cohérente avec le format (gros, détail) et l\'enseigne ?', preuve: 'Grille tarifaire, historique de marge', importance: 'Haute' },
        { id: 'D02', bloc: 'bfr', question: 'La rotation des stocks est-elle réaliste au regard des délais d\'approvisionnement ?', preuve: 'Délais fournisseurs, inventaires', importance: 'Haute' },
        { id: 'D03', bloc: 'marche', question: 'Les ventes par point de vente sont-elles étayées (surface, fréquentation, panier moyen) ?', preuve: 'Données de caisse, études de zone', importance: 'Moyenne' }] }),
    industrie: normaliserRef({ id: 'industrie', nom: 'Industrie (transformation)', version: '1.0', source: 'modele43', profil: 'entreprise',
      blocs: [{ id: 'capacite', libelle: 'Capacité & production' }, { id: 'couts', libelle: 'Coûts de production' }, { id: 'invest', libelle: 'Investissements' }, { id: 'financement', libelle: 'Financement' }],
      questions: [...COMMUNES, { id: 'I01', bloc: 'capacite', question: 'Le volume produit reste-t-il sous la capacité installée ?', preuve: 'Fiches machines, taux d\'utilisation', importance: 'Haute' },
        { id: 'I02', bloc: 'couts', question: 'Le coût matière et les rendements sont-ils étayés (fiches techniques, historique) ?', preuve: 'Nomenclatures, historique', importance: 'Haute' },
        { id: 'I03', bloc: 'invest', question: 'Les investissements de maintien sont-ils prévus au-delà de l\'investissement initial ?', preuve: 'Plan de maintenance', importance: 'Moyenne' }] }),
    energie: normaliserRef({
      id: 'energie-pv', nom: 'Énergie — centrale solaire PV (producteur indépendant)', version: '0.1', secteur: 'Énergie', profil: 'projet',
      source: 'modele43 — trame indicative. Les seuils sont des repères de pratique courante à remplacer par votre référentiel.',
      description: 'Projet de production d\'électricité solaire vendue à un acheteur unique dans le cadre d\'un contrat d\'achat, financé sur le projet (dette senior, fonds propres, subvention éventuelle).',
      equation: 'Puissance × productible × disponibilité × (1 − dégradation)ᵗ = production ; production × tarif = revenus ; revenus − O&M, taxes = EBE ; EBE / service de la dette = DSCR ; flux résiduels = TRI actionnaire',
      blocs: [{ id: 'ressource', libelle: 'Ressource & production' }, { id: 'revenus', libelle: 'Contrat d\'achat & revenus' }, { id: 'couts', libelle: 'Investissement & exploitation' },
        { id: 'financement', libelle: 'Structure de financement' }, { id: 'rendement', libelle: 'Couverture & rentabilité' }, { id: 'fiscalite', libelle: 'Fiscalité & change' }],
      indicateurs: [
        { id: 'puissance', bloc: 'ressource', libelle: 'Puissance installée', unite: 'MWc', requis: true, motifs: ['^puissance( (installee|crete|nominale|totale|du projet))?$', 'capacite installee', 'installed capacity', 'puissance (installee|crete)'],
          conversions: { kw: 0.001, kwc: 0.001, kwp: 0.001, w: 1e-6, mw: 1, mwc: 1, mwp: 1 }, plausible: [0.01, 5000] },
        { id: 'productible', bloc: 'ressource', libelle: 'Productible spécifique retenu', unite: 'kWh/kWc/an', requis: true, motifs: ['productible specifique', 'production specifique', 'specific yield', '^production active$', '^productible'],
          plausible: [500, 3000], min: 1300, max: 2000, sourceSeuil: INDICATIF + ' (zone soudano-sahélienne ; à ajuster au site et à la technologie)' },
        { id: 'production', bloc: 'ressource', libelle: 'Production annuelle (première année)', unite: 'MWh/an', requis: true,
          motifs: ['production annuelle retenue', 'production annuelle( (estimee|calculee|nette))?$', 'productible annuel', 'annual (energy )?(production|yield)', 'energie (produite|vendue|injectee)'],
          conversions: { 'kwh/an': 0.001, kwh: 0.001, 'mwh/an': 1, mwh: 1, 'gwh/an': 1000, gwh: 1000 }, plausible: [10, 1e7] },
        { id: 'degradation', bloc: 'ressource', libelle: 'Dégradation annuelle des modules', unite: '%/an', motifs: ['degradation', 'perte annuelle d.energie', 'perte (annuelle )?de (rendement|performance)'],
          plausible: [0, 0.05], min: 0.0025, max: 0.008, sourceSeuil: INDICATIF },
        { id: 'disponibilite', bloc: 'ressource', libelle: 'Disponibilité (centrale et réseau)', unite: '%', motifs: ['taux de disponibilite', 'disponibilite', 'availability'], plausible: [0.3, 1], min: 0.95, max: 0.995, sourceSeuil: INDICATIF },
        { id: 'duree_vie', bloc: 'ressource', libelle: 'Durée de vie des modules (renouvellement)', unite: 'ans', motifs: ['duree de vie', 'renouvellement a compter de', 'useful life', 'duree d.utilisation'],
          conversions: MOIS_ANS, plausible: [5, 60] },
        { id: 'tarif', bloc: 'revenus', libelle: 'Tarif de vente (contrat d\'achat)', unite: '/MWh', requis: true,
          motifs: ['tarif moyen actualise', 'tarif (du )?(ppa|cae|contrat d.achat)', 'prix (de vente|d.achat) de l.electricite', 'ppa (tariff|price)', '^tarif', 'prix de cession total'],
          conversions: { 'eur/kwh': 1000, 'eur/mwh': 1, 'usd/kwh': 1000, 'usd/mwh': 1, 'xof/kwh': 1000, 'fcfa/kwh': 1000, 'xof/mwh': 1 }, plausible: [5, 1e6] },
        { id: 'duree_ppa', bloc: 'revenus', libelle: 'Durée du contrat d\'achat', unite: 'ans', requis: true, motifs: ['duree (du )?(ppa|cae|contrat d.achat|contrat de vente)', 'ppa (term|tenor|duration)'], conversions: MOIS_ANS, plausible: [1, 60] },
        { id: 'delai_paiement', bloc: 'revenus', libelle: 'Délai de paiement de l\'acheteur', unite: 'jours', motifs: ['delais? de paie?ment.*(ppa|acheteur|client)', 'delai (de )?(reglement|paiement) clients?', '^dso', 'payment (terms|days)'], plausible: [0, 365] },
        { id: 'capex', bloc: 'couts', libelle: 'Coût total d\'investissement (y.c. IDC et commissions)', unite: '', requis: true, entete: '^total',
          motifs: ['cout des capex initiaux', 'cout total (du projet|d.investissement|des investissements)', 'total (des )?(capex|investissements)', 'total project cost', 'total du plan de financement'], plausible: [0.1, 1e13] },
        { id: 'dette', bloc: 'financement', libelle: 'Dette senior', unite: '', entete: '^total', motifs: ['dettes financieres - moyen / long terme', 'dette senior', 'montant total de la dette', 'senior debt', 'emprunts? (bancaires?|a long terme)'], plausible: [0, 1e13] },
        { id: 'fonds_propres', bloc: 'financement', libelle: 'Capital social', unite: '', entete: '^total', motifs: ['^capital social$', '^fonds propres$', '^equity$'], plausible: [0, 1e13] },
        { id: 'pret_actionnaires', bloc: 'financement', libelle: 'Prêts d\'actionnaires', unite: '', entete: '^total', motifs: ['^prets? d.actionnaires?$', 'shareholder loans?'], plausible: [0, 1e13] },
        { id: 'subvention', bloc: 'financement', libelle: 'Subvention d\'investissement', unite: '', entete: '^total', motifs: ['^subventions? d.investissement$', '^grants?$'], plausible: [0, 1e13] },
        { id: 'taux_dette', bloc: 'financement', libelle: 'Taux d\'intérêt de la dette (hors marge)', unite: '%', motifs: ['interets - taux hors marge', 'taux d.interet', 'interest rate', 'taux (nominal|fixe)'], plausible: [0, 0.3] },
        { id: 'maturite', bloc: 'financement', libelle: 'Durée de remboursement de la dette', unite: 'ans', motifs: ['duree de remboursement', 'maturite', 'tenor', 'duree (totale )?de la dette'], conversions: MOIS_ANS, plausible: [1, 50] },
        { id: 'dsra', bloc: 'financement', libelle: 'Compte de réserve du service de la dette (échéances)', unite: 'échéances', motifs: ['nombre d.echeances? en compte de reserve', 'dsra', 'compte de reserve (du|su) service'], plausible: [0, 36] },
        { id: 'dscr_min', bloc: 'rendement', libelle: 'DSCR minimum', unite: 'x', requis: true, motifs: ['^a?dscr$ => ^minimum$', 'a?dscr min', 'ratio de couverture du service de la dette.*min'], plausible: [-100, 1000],
          min: 1.2, sourceSeuil: INDICATIF + ' (covenant courant pour un contrat d\'achat ferme)' },
        { id: 'dscr_moy', bloc: 'rendement', libelle: 'DSCR moyen', unite: 'x', motifs: ['^a?dscr$ => ^moyen', 'a?dscr moyen', 'average dscr'], plausible: [-100, 1000] },
        { id: 'dscr_max', bloc: 'rendement', libelle: 'DSCR maximum', unite: 'x', motifs: ['^a?dscr$ => ^maximum$', 'a?dscr max'], plausible: [-100, 10000] },
        { id: 'llcr_min', bloc: 'rendement', libelle: 'LLCR minimum', unite: 'x', motifs: ['^llcr$ => ^minimum$', 'llcr min'], plausible: [-100, 10000], min: 1.25, sourceSeuil: INDICATIF },
        { id: 'tri_projet', bloc: 'rendement', libelle: 'TRI projet', unite: '%', requis: true, motifs: ['^tri projet$', '^tri (du )?projet', 'project irr', '^irr projet'], plausible: [-0.5, 1] },
        { id: 'van_projet', bloc: 'rendement', libelle: 'VAN projet', unite: '', motifs: ['^van projet', '^van (du )?projet', 'project npv'], plausible: [-1e13, 1e13] },
        { id: 'tri_actionnaire', bloc: 'rendement', libelle: 'TRI actionnaire', unite: '%', requis: true, motifs: ['^tri (actionnaires?|fonds propres|equity)$', '^tri (actionnaires?|fonds propres)', 'equity irr'], plausible: [-0.9, 3] },
        { id: 'van_actionnaire', bloc: 'rendement', libelle: 'VAN actionnaire', unite: '', motifs: ['^van (actionnaires?|fonds propres)', 'equity npv'], plausible: [-1e13, 1e13] },
        { id: 'cmpc', bloc: 'rendement', libelle: 'Coût du capital (CMPC)', unite: '%', motifs: ['^cout du capital$', '^cmpc', '^wacc', 'cout moyen pondere du capital'], plausible: [-0.2, 1] },
        { id: 'cout_fp', bloc: 'rendement', libelle: 'Coût des fonds propres', unite: '%', motifs: ['^couts? des fonds propres', 'cost of equity', 'rentabilite exigee des actionnaires'], plausible: [-0.2, 2] },
        { id: 'taux_is', bloc: 'fiscalite', libelle: 'Taux de l\'impôt sur les bénéfices', unite: '%', motifs: ['taux d.imposition - annuel', 'impot sur les (benefices|societes)', '^taux (de l.)?is$', 'corporate (income )?tax rate'], plausible: [0, 0.6] },
        { id: 'credit_tva', bloc: 'fiscalite', libelle: 'Délai de remboursement du crédit de TVA', unite: 'mois', motifs: ['remboursement du credit de tva', 'credit de tva'], plausible: [0, 120] },
      ],
      calculs: [
        { id: 'facteur_charge', bloc: 'ressource', libelle: 'Facteur de charge', unite: '%', formule: 'production / (puissance * 8760)', min: 0.14, max: 0.26, sourceSeuil: INDICATIF },
        { id: 'capex_mwc', bloc: 'couts', libelle: 'Coût d\'investissement par MWc', unite: '/MWc', formule: 'capex / puissance',
          commentaire: 'À comparer à vos projets de référence de même année et même périmètre (EPC, raccordement, stockage, IDC).' },
        { id: 'quasi_fp', bloc: 'financement', libelle: 'Fonds propres et quasi-fonds propres / coût du projet', unite: '%', formule: 'si(present(fonds_propres) ou present(pret_actionnaires), (nz(fonds_propres) + nz(pret_actionnaires)) / capex, nd())', min: 0.15, sourceSeuil: INDICATIF },
        { id: 'part_dette', bloc: 'financement', libelle: 'Dette senior / coût du projet', unite: '%', formule: 'dette / capex', max: 0.85, sourceSeuil: INDICATIF },
        { id: 'part_subvention', bloc: 'financement', libelle: 'Subvention / coût du projet', unite: '%', formule: 'nz(subvention) / capex' },
        { id: 'revenu_an1', bloc: 'revenus', libelle: 'Revenu théorique de la première année (production × tarif)', unite: '', formule: 'production * tarif' },
      ],
      regles: [
        { id: 'P01', bloc: 'ressource', condition: 'disponibilite >= 0.995', severite: 'Majeur', constat: 'Disponibilité retenue de {disponibilite} : aucune indisponibilité technique ni perte réseau n\'est modélisée.',
          reco: 'Retenir la disponibilité garantie par le contrat O&M et un taux d\'indisponibilité du réseau documenté ; modéliser l\'énergie non évacuée ou la clause de compensation du contrat d\'achat.' },
        { id: 'P02', bloc: 'ressource', condition: 'facteur_charge > 0.26', severite: 'Majeur', constat: 'Facteur de charge de {facteur_charge} : élevé pour une centrale solaire PV.',
          reco: 'Vérifier les unités (kWh/kWc ou kWh/m²), la technologie (trackers, bifacial) et l\'étude de productible.' },
        { id: 'P03', bloc: 'ressource', condition: 'degradation < 0.0025', severite: 'Majeur', constat: 'Dégradation des modules de {degradation} par an : optimiste.', reco: 'Aligner sur la garantie de performance du fabricant et sur l\'étude de productible.' },
        { id: 'P04', bloc: 'rendement', condition: 'dscr_min < 1', severite: 'Critique', constat: 'DSCR minimum de {dscr_min} : le service de la dette n\'est pas couvert sur au moins une période.',
          reco: 'Revoir le profil de remboursement (sculpture), la taille de la dette ou le tarif ; vérifier le DSRA.' },
        { id: 'P05', bloc: 'rendement', condition: 'dscr_min >= 1 et dscr_min < 1.2', severite: 'Majeur', constat: 'DSCR minimum de {dscr_min} : sous le covenant usuel.', reco: 'Comparer au covenant de la term sheet et tester le cas P90.' },
        { id: 'P06', bloc: 'rendement', condition: 'dscr_max > 5 * dscr_min et dscr_min > 0', severite: 'Observation', constat: 'Profil de DSCR très heurté (minimum {dscr_min}, maximum {dscr_max}).',
          reco: 'Vérifier les périodes de différé et de fin de dette, et que le minimum n\'est pas calculé sur une période sans service de la dette.' },
        { id: 'P07', bloc: 'financement', condition: 'quasi_fp < 0.15', severite: 'Majeur', constat: 'Fonds propres et quasi-fonds propres : {quasi_fp} du coût du projet. L\'actionnaire porte peu de risque.',
          reco: 'Confronter aux exigences des prêteurs ; si une subvention tient lieu de fonds propres, le documenter (convention, conditions de décaissement).' },
        { id: 'P08', bloc: 'financement', condition: 'part_dette > 0.85', severite: 'Majeur', constat: 'Dette senior : {part_dette} du coût du projet.', reco: 'Vérifier la capacité d\'endettement au regard du DSCR de dimensionnement.' },
        { id: 'P09', bloc: 'financement', condition: 'maturite > duree_vie', severite: 'Majeur', constat: 'La dette court sur {maturite} pour des modules à renouveler après {duree_vie} : elle survit à l\'actif initial.',
          reco: 'Financer le renouvellement (réserve, provision) avant l\'échéance, ou raccourcir la maturité.' },
        { id: 'P10', bloc: 'financement', condition: 'present(duree_ppa) et maturite > duree_ppa - 1', severite: 'Majeur', constat: 'Pas de queue entre la fin de la dette ({maturite}) et la fin du contrat d\'achat ({duree_ppa}).',
          reco: 'Prévoir une queue d\'au moins un à deux ans, ou documenter le prix de vente après le contrat.' },
        { id: 'P11', bloc: 'rendement', condition: 'van_projet < 0', severite: 'Observation', constat: 'VAN projet négative ({van_projet}) au taux retenu : le projet ne rémunère pas le coût du capital sans concours concessionnel.',
          reco: 'Expliciter le rôle de la subvention et du financement concessionnel dans l\'équilibre.' },
        { id: 'P12', bloc: 'rendement', condition: 'tri_projet < taux_dette', severite: 'Majeur', constat: 'TRI projet ({tri_projet}) inférieur au taux de la dette ({taux_dette}) : effet de levier négatif.', reco: 'Revoir le tarif ou la structure de financement.' },
        { id: 'P13', bloc: 'rendement', condition: 'llcr_min < 1.25', severite: 'Majeur', constat: 'LLCR minimum de {llcr_min}.', reco: 'Comparer au covenant de la term sheet.' },
        { id: 'P16', bloc: 'rendement', condition: 'van_projet < 0 et tri_projet > cmpc', severite: 'Majeur', constat: 'VAN projet négative ({van_projet}) alors que le TRI projet ({tri_projet}) dépasse le coût du capital ({cmpc}) : le taux d\'actualisation ou les flux de la VAN diffèrent de ceux du TRI.',
          reco: 'Actualiser au CMPC affiché les mêmes flux que ceux du TRI (même date de valeur, mêmes périodes).' },
        { id: 'P17', bloc: 'rendement', condition: 'van_actionnaire > 0 et tri_actionnaire < cout_fp', severite: 'Majeur', constat: 'VAN actionnaire positive ({van_actionnaire}) alors que le TRI actionnaire ({tri_actionnaire}) est inférieur au coût des fonds propres ({cout_fp}) : la VAN n\'est pas calculée au coût des fonds propres.',
          reco: 'Calculer la VAN actionnaire au coût des fonds propres retenu, ou justifier le taux utilisé.' },
        { id: 'P18', bloc: 'rendement', condition: 'tri_actionnaire < cout_fp et (non present(van_actionnaire) ou van_actionnaire <= 0)', severite: 'Majeur', constat: 'TRI actionnaire ({tri_actionnaire}) inférieur au coût des fonds propres ({cout_fp}).', reco: 'Le projet ne rémunère pas le risque de l\'actionnaire au niveau exigé.' },
        { id: 'P14', bloc: 'fiscalite', condition: 'credit_tva > 12', severite: 'Observation', constat: 'Crédit de TVA remboursé en {credit_tva} : besoin de trésorerie pendant la construction.', reco: 'Vérifier le financement du crédit de TVA (ligne dédiée, exonération à l\'importation).' },
        { id: 'P15', bloc: 'financement', condition: 'part_subvention > 0.1', severite: 'Observation', constat: 'Subvention : {part_subvention} du coût du projet.', reco: 'Vérifier conditions, calendrier de décaissement et reprise au compte de résultat.' },
      ],
      risques: [
        { id: 'K01', categorie: 'Ressource solaire', risque: 'Productible surestimé (P50 optimiste, absence de P90, pertes sous-estimées)', indicateurs: ['productible', 'facteur_charge', 'degradation'],
          mitigants: ['Étude de productible indépendante (P50/P90)', 'Données satellite longues et mesure sur site', 'Bilan des pertes (salissure, température, onduleurs)'], importance: 'Haute' },
        { id: 'K02', categorie: 'Technique et performance', risque: 'Sous-performance de la centrale (dégradation, pannes d\'onduleurs, salissure)', indicateurs: ['disponibilite', 'degradation'],
          mitigants: ['Garantie de performance EPC (ratio de performance)', 'Garanties produit et performance des modules', 'Contrat O&M avec disponibilité garantie et pénalités', 'Plan de gros entretien (onduleurs)'], importance: 'Haute' },
        { id: 'K03', categorie: 'Construction', risque: 'Retard de mise en service ou dépassement de coût', indicateurs: ['capex', 'capex_mwc'],
          mitigants: ['Contrat EPC clé en main à prix ferme', 'Pénalités de retard et garantie de bonne fin', 'Provision pour aléas', 'Assurance tous risques chantier et perte d\'exploitation anticipée'], importance: 'Haute' },
        { id: 'K04', categorie: 'Acheteur (contrepartie)', risque: 'Défaut ou retard de paiement de l\'acheteur', indicateurs: ['delai_paiement', 'tarif'],
          mitigants: ['Garantie souveraine ou de l\'État actionnaire', 'Lettre de crédit / compte séquestre', 'Assurance risque politique (MIGA, ATI)', 'Historique de paiement de l\'acheteur'], importance: 'Haute' },
        { id: 'K05', categorie: 'Réseau et évacuation', risque: 'Écrêtement ou indisponibilité du réseau sans compensation', indicateurs: ['disponibilite'],
          mitigants: ['Clause d\'énergie réputée livrée (deemed energy)', 'Étude de raccordement et de stabilité', 'Stockage dimensionné pour le lissage'], importance: 'Haute' },
        { id: 'K06', categorie: 'Change', risque: 'Revenus en monnaie locale et dette en devise', indicateurs: ['tarif'],
          mitigants: ['Indexation du tarif sur la devise de la dette', 'Parité fixe (zone franc) : risque de modification de parité', 'Dette en monnaie locale'], importance: 'Moyenne' },
        { id: 'K07', categorie: 'Taux', risque: 'Hausse des taux sur une dette à taux variable', indicateurs: ['taux_dette'], mitigants: ['Taux fixe', 'Couverture (swap)'], importance: 'Moyenne' },
        { id: 'K08', categorie: 'Structure de la dette', risque: 'Maturité, profil et réserves inadaptés aux flux du projet', indicateurs: ['maturite', 'duree_vie', 'duree_ppa', 'dscr_min', 'llcr_min', 'dsra'],
          mitigants: ['Remboursement sculpté sur un DSCR cible', 'DSRA de 6 mois de service', 'Queue entre fin de dette et fin de contrat', 'Blocage des distributions (lock-up)'], importance: 'Haute' },
        { id: 'K09', categorie: 'Fiscal et réglementaire', risque: 'Perte des avantages fiscaux ou changement de réglementation', indicateurs: ['taux_is', 'credit_tva'],
          mitigants: ['Agrément au code des investissements', 'Clause de stabilité fiscale', 'Clause de changement de loi dans le contrat d\'achat'], importance: 'Moyenne' },
        { id: 'K10', categorie: 'Foncier, environnement et social', risque: 'Contentieux foncier, réinstallation, non-conformité aux normes E&S', indicateurs: [],
          mitigants: ['Titre foncier ou bail sécurisé', 'Plan d\'action de réinstallation mis en œuvre', 'PGES conforme aux normes de performance de la SFI'], importance: 'Moyenne' },
        { id: 'K11', categorie: 'Fin de vie et renouvellement', risque: 'Renouvellement des modules et des batteries, démantèlement non financés', indicateurs: ['duree_vie', 'maturite'],
          mitigants: ['Réserve de gros entretien (MRA)', 'Provision pour démantèlement', 'Plan de remplacement des batteries'], importance: 'Moyenne' },
        { id: 'K12', categorie: 'Financement concessionnel', risque: 'Équilibre dépendant d\'une subvention ou d\'un prêt bonifié (décaissement, conditions)', indicateurs: ['part_subvention', 'taux_dette', 'van_projet'],
          mitigants: ['Convention de subvention signée', 'Conditions suspensives levées', 'Cas sans concours concessionnel présenté'], importance: 'Moyenne' },
      ],
      sensibilites: [
        { id: 'T01', test: 'Production P90 (1 an et 10 ans)', description: 'DSCR minimum et TRI avec le productible P90.', motifs: ['\\bp ?90\\b', 'choix de productible'] },
        { id: 'T02', test: 'CAPEX +10 %', description: 'Dépassement de coût financé par fonds propres ou dette subordonnée.', motifs: ['sensibilite capex', 'surcout', 'cost overrun'] },
        { id: 'T03', test: 'OPEX +10 %', description: 'Hausse des coûts d\'exploitation et de maintenance.', motifs: ['sensibilite opex'] },
        { id: 'T04', test: 'Tarif −10 % ou renégociation', description: 'Baisse du tarif ou plafonnement par le régulateur.', motifs: ['sensibilite tarif'] },
        { id: 'T05', test: 'Retard de mise en service de 6 mois', description: 'Intérêts intercalaires et revenus perdus.', motifs: ['retard (de )?(mise en service|cod)', '\\bdelay\\b'] },
        { id: 'T06', test: 'Écrêtement ou indisponibilité du réseau', description: 'Énergie non évacuée, avec ou sans compensation.', motifs: ['ecretement', 'curtail', 'delestage', 'bridage'] },
        { id: 'T07', test: 'Dégradation accélérée', description: 'Dégradation des modules au-delà de la garantie.', motifs: ['sensibilite degradation'] },
        { id: 'T08', test: 'Taux d\'intérêt +100 pb', description: 'Pertinent si la dette est à taux variable.', motifs: ['sensibilite (des )?taux', 'interest rate sensitivity'] },
        { id: 'T09', test: 'Change', description: 'Variation de la parité entre la devise des revenus et celle de la dette.', motifs: ['variation annuelle entre devise', 'taux de change', 'sensibilite change'] },
        { id: 'T10', test: 'Retard de paiement de l\'acheteur', description: 'Allongement du délai de paiement de 60 à 180 jours.', motifs: ['retard de paiement', 'arrieres'] },
        { id: 'T11', test: 'Points morts', description: 'Tarif, production et CAPEX qui ramènent le DSCR minimum à 1,0.', motifs: ['point mort', 'break ?even', 'tarif d.equilibre'] },
      ],
      questions: [
        { id: 'E01', bloc: 'ressource', question: 'Le productible P50 provient-il d\'une étude indépendante (logiciel de simulation, données satellite longues, mesure sur site) ? Un P90 sur 1 an et sur 10 ans est-il calculé ?', preuve: 'Rapport de productible indépendant', importance: 'Haute' },
        { id: 'E02', bloc: 'ressource', question: 'Les pertes (salissure liée à l\'harmattan, température, câblage, onduleurs, indisponibilité) sont-elles détaillées et cohérentes avec le site ?', preuve: 'Bilan des pertes', importance: 'Moyenne' },
        { id: 'E03', bloc: 'ressource', question: 'Le stockage a-t-il un rôle défini (lissage, report, services au réseau), avec des pertes de cycle et un remplacement modélisés ?', preuve: 'Spécification du stockage, plan de remplacement', importance: 'Moyenne' },
        { id: 'E04', bloc: 'revenus', question: 'Le tarif, l\'indexation, la devise de facturation et la durée correspondent-ils au contrat d\'achat signé ?', preuve: 'Contrat d\'achat et avenants', importance: 'Haute' },
        { id: 'E05', bloc: 'revenus', question: 'Le contrat prévoit-il la compensation de l\'énergie non évacuée, et le modèle la reflète-t-il ?', preuve: 'Clauses du contrat d\'achat', importance: 'Haute' },
        { id: 'E06', bloc: 'revenus', question: 'La solidité de l\'acheteur est-elle documentée (historique de paiement, arriérés) et des sûretés existent-elles ?', preuve: 'États financiers de l\'acheteur, garanties', importance: 'Haute' },
        { id: 'E07', bloc: 'couts', question: 'Le CAPEX est-il adossé à un contrat EPC clé en main à prix ferme (périmètre, raccordement, stockage, aléas) ?', preuve: 'Contrat EPC, offres', importance: 'Haute' },
        { id: 'E08', bloc: 'couts', question: 'L\'O&M est-il adossé à un contrat (prix, indexation, disponibilité garantie, pénalités), y compris le remplacement des onduleurs ?', preuve: 'Contrat O&M, plan de gros entretien', importance: 'Moyenne' },
        { id: 'E09', bloc: 'couts', question: 'Le démantèlement et la remise en état du site sont-ils provisionnés ?', preuve: 'Étude de démantèlement, bail ou concession', importance: 'Basse' },
        { id: 'E10', bloc: 'financement', question: 'Les conditions de la dette (montant, taux, commissions, différé, profil, maturité, DSRA, covenants, blocage des distributions) correspondent-elles aux term sheets ?', preuve: 'Term sheets signées', importance: 'Haute' },
        { id: 'E11', bloc: 'financement', question: 'Les intérêts intercalaires, commissions et le premier abondement du DSRA sont-ils financés, et cohérents entre les phases ?', preuve: 'Plan de financement par phase', importance: 'Moyenne' },
        { id: 'E12', bloc: 'financement', question: 'Le calendrier et les conditions de décaissement de la subvention sont-ils documentés ?', preuve: 'Convention de subvention', importance: 'Moyenne' },
        { id: 'E13', bloc: 'fiscalite', question: 'Les avantages fiscaux (zone, durée, taux d\'exonération) sont-ils adossés à un agrément obtenu ?', preuve: 'Agrément, convention d\'établissement', importance: 'Moyenne' },
        { id: 'E14', bloc: 'fiscalite', question: 'Le risque de change (dette en devise, revenus en monnaie locale) est-il analysé ?', preuve: 'Note de change, couverture', importance: 'Moyenne' },
        { id: 'E15', bloc: 'rendement', question: 'Le taux d\'actualisation et le TRI cible sont-ils justifiés, et le tarif calculé compatible avec le prix de référence du régulateur ?', preuve: 'Note CMPC, arrêté tarifaire', importance: 'Moyenne' },
      ],
    }),
  };

  /* ------------------------------------------------------------------ */
  /* Grille de revue en trois familles : secteur, FAST, modèle en général */
  /* Les questions FAST et « modèle » sont pré-remplies à partir des      */
  /* constats du moteur de revue ; l'analyste peut toujours trancher.    */
  /* ------------------------------------------------------------------ */
  const FAMILLES = [
    { id: 'secteur', nom: 'Secteur', question: 'Le projet tient-il la route ?', desc: 'Business model, contrats, ressource, financement : les questions propres au secteur, d\'après le référentiel choisi.' },
    { id: 'fast', nom: 'FAST', question: 'Le fichier est-il bien construit ?', desc: 'Forme du classeur selon le FAST Standard 02d : structure, formules, présentation. Réponses déduites du fichier.' },
    { id: 'modele', nom: 'Modèle en général', question: 'Les calculs et les états sont-ils justes ?', desc: 'États SYSCOHADA, équilibres, hypothèses et usage du modèle.' },
  ];
  const R_ = (s) => new RegExp('^' + s.replace(/\./g, '\\.') + '$');
  const QUESTIONS_FAST = [
    { id: 'F01', theme: 'Structure du classeur', question: 'Les hypothèses sont-elles séparées des calculs et des résultats ?', preuve: 'Feuilles d\'inputs dédiées', regles: [R_('FAST 1.01-01')] },
    { id: 'F02', theme: 'Structure du classeur', question: 'Les années commencent-elles dans la même colonne sur toutes les feuilles ?', preuve: 'Colonnes de temps alignées', regles: [R_('FAST 1.01-02')] },
    { id: 'F03', theme: 'Structure du classeur', question: 'Le classeur est-il autonome, sans lien vers d\'autres fichiers ?', preuve: 'Aucun lien externe', regles: [R_('FAST 1.01-06')] },
    { id: 'F04', theme: 'Structure du classeur', question: 'Le calcul se passe-t-il de circularité et de macros ?', preuve: 'Calcul itératif désactivé, aucune macro de calcul', regles: [R_('FAST 1.01-11'), R_('FAST 1.01'), R_('Contrôle modele43 · recalcul'), R_('Contrôle modele43 · autoréférence')] },
    { id: 'F05', theme: 'Structure du classeur', question: 'Tout est-il visible (aucune feuille masquée) ?', preuve: 'Liste des feuilles', regles: [R_('FAST 2.01-08')] },
    { id: 'F06', theme: 'Structure du classeur', question: 'Un contrôle maître existe-t-il, et aucun contrôle n\'est-il neutralisé ?', preuve: 'Feuille de contrôles, contrôle en tête de feuille', regles: [R_('FAST 2.03')], constat: /contr[ôo]le neutralis/i },
    { id: 'F07', theme: 'Structure du classeur', question: 'Le classeur a-t-il une couverture, un sommaire et un journal des versions ?', preuve: 'Couverture, sommaire, journal', regles: [R_('FAST 2.06-01'), R_('FAST 2.06-02')] },
    { id: 'F08', theme: 'Formules', question: 'Chaque ligne a-t-elle une seule formule, recopiée sur toute la période ?', preuve: 'Cohérence des lignes, libellés fidèles aux calculs', regles: [R_('FAST 3.02-01'), R_('Contrôle modele43 · libellé recopié')] },
    { id: 'F09', theme: 'Formules', question: 'Les formules sont-elles courtes, sans SI imbriqués ni formules matricielles ?', preuve: 'Formules de moins de 120 caractères', regles: [R_('FAST 3.03-01'), R_('FAST 3.03-07'), R_('FAST 3.03-09')] },
    { id: 'F10', theme: 'Formules', question: 'Aucune cellule n\'est-elle en erreur (#REF!, #VALUE!, #DIV/0!) ?', preuve: 'Valeurs enregistrées sans erreur, aucune référence cassée masquée', regles: [R_('FAST 3.03-11'), R_('Contrôle modele43 · #REF! dans une formule')] },
    { id: 'F11', theme: 'Formules', question: 'Aucune constante n\'est-elle saisie en dur dans les formules ?', preuve: 'Constantes dans les feuilles d\'inputs', regles: [R_('FAST 3.04-01')] },
    { id: 'F12', theme: 'Formules', question: 'Les fonctions fragiles (DECALER, INDIRECT, RECHERCHEV, VAN) sont-elles évitées ?', preuve: 'INDEX/EQUIV, actualisation explicite', regles: [/^FAST 4\.01/] },
    { id: 'F13', theme: 'Présentation', question: 'L\'unité de chaque ligne est-elle indiquée ?', preuve: 'Colonne Unité', regles: [R_('FAST 3.05-04')] },
    { id: 'F14', theme: 'Présentation', question: 'Les noms définis sont-ils peu nombreux et valides ?', preuve: 'Gestionnaire de noms', regles: [R_('FAST 3.05')] },
    { id: 'F15', theme: 'Présentation', question: 'Le classeur évite-t-il les cellules fusionnées ?', preuve: 'Centrer sur plusieurs colonnes', regles: [R_('FAST 4.02-02')] },
    { id: 'F17', theme: 'Formules', question: 'Les SOMME.SI, les ratios et les protections contre la division par zéro sont-ils construits correctement ?', preuve: 'Plages alignées et de même taille, ratios consolidés par quotient, garde sur le dénominateur', regles: [R_('Contrôle modele43 · plages SOMME.SI'), R_('Contrôle modele43 · garde de division'), R_('Contrôle modele43 · somme de ratios')] },
    { id: 'F18', theme: 'Présentation', question: 'Le fichier est-il léger, sans calcul mort, et lisible dans la version d\'Excel des lecteurs ?', preuve: 'Zone utilisée ajustée, pas de feuilles dupliquées par phase, fonctions compatibles', regles: [R_('Contrôle modele43 · zone utilisée'), R_('Contrôle modele43 · fonctions Excel 365'), R_('Contrôle modele43 · feuilles jumelles'), R_('Contrôle modele43 · somme de cellules vides')] },
    { id: 'F16', theme: 'Présentation', question: 'Les cellules d\'hypothèse se distinguent-elles par un style (couleur) expliqué dans une légende ?', preuve: 'Légende des styles', regles: [] },
  ];
  const QUESTIONS_MODELE = [
    { id: 'G01', theme: 'États financiers SYSCOHADA', question: 'Le compte de résultat, le bilan et le TFT sont-ils présents au format SYSCOHADA ?', preuve: 'Références de poste TA–XI, AD–DZ, ZA–ZH', regles: [R_('SYSCOHADA révisé, états de synthèse')] },
    { id: 'G02', theme: 'États financiers SYSCOHADA', question: 'Le bilan s\'équilibre-t-il chaque année (BZ = DZ) ?', preuve: 'Contrôle d\'équilibre', regles: [R_('SYSCOHADA révisé, bilan')], etats: ['BI'] },
    { id: 'G03', theme: 'États financiers SYSCOHADA', question: 'Le résultat du CR et la trésorerie du TFT rejoignent-ils le bilan ?', preuve: 'XI = CJ ; ZH = BT − DT', regles: [R_('SYSCOHADA révisé, CR et bilan'), R_('SYSCOHADA révisé, TFT')], etats: ['CR', 'BI', 'TFT'] },
    { id: 'G04', theme: 'États financiers SYSCOHADA', question: 'Le compte de résultat suit-il les rubriques SYSCOHADA, HAO comprises ?', preuve: 'Rubriques TN à RP', regles: [R_('SYSCOHADA révisé, CR')], etats: ['CR'] },
    { id: 'G05', theme: 'États financiers SYSCOHADA', question: 'Le modèle évite-t-il les retraitements étrangers au SYSCOHADA (IFRS 16, impôt différé, EBITDA) ?', preuve: 'Traitements documentés', regles: [R_('SYSCOHADA révisé')] },
    { id: 'G06', theme: 'Hypothèses', question: 'Les hypothèses évoluent-elles de façon plausible (pas de séries figées ni de sauts injustifiés) ?', preuve: 'Inducteurs, montée en charge', regles: [R_('Prompt maître, axe 4')] },
    { id: 'G07', theme: 'Hypothèses', question: 'Chaque hypothèse clé est-elle sourcée (contrat, étude, historique) ?', preuve: 'Colonne Source dans les inputs', regles: [] },
    { id: 'G08', theme: 'Hypothèses', question: 'Le modèle propose-t-il des scénarios (base, bas, haut) pilotés par un sélecteur unique ?', preuve: 'Feuille Scénarios', regles: [] },
    { id: 'G09', theme: 'Usage', question: 'L\'historique (comptes audités) est-il repris et rapproché des états du modèle ?', preuve: 'États financiers certifiés', regles: [] },
    { id: 'G10', theme: 'Usage', question: 'Le modèle répond-il à sa finalité (périmètre, horizon, indicateurs demandés) ?', preuve: 'Lettre de mission, cahier des charges', regles: [] },
  ];
  const GRAVITE = { Critique: 3, Majeur: 2, Mineur: 1, Observation: 0 };
  /**
   * Évalue la grille. signaux : constats actifs du moteur de revue ; ref : référentiel ; evals.questions : choix de l'analyste.
   * Une question liée à des règles est « Conforme » si aucune ne s'est déclenchée, « Non conforme » sinon,
   * « À vérifier » si seules des observations la concernent. Sans règle, elle reste « À justifier ».
   */
  function grille(signaux, ref, evals = {}, o = {}) {
    const reperes = o.reperes || null;
    const eq = evals.questions || {};
    const actifs = (signaux || []).filter((s) => s.statut !== 'écarté');
    const evalue = (q, famille) => {
      let lies = [];
      if (q.regles && q.regles.length) lies = actifs.filter((s) => q.regles.some((re) => re.test(s.regle || '')));
      if (q.constat) lies = lies.concat(actifs.filter((s) => q.constat.test(s.constat || '') && !lies.includes(s)));
      // F08 : un contrôle neutralisé relève de F06
      if (q.id === 'F08') lies = lies.filter((s) => !/contr[ôo]le neutralis/i.test(s.constat || ''));
      const pire = lies.reduce((m, s) => Math.max(m, GRAVITE[s.sev] ?? 0), -1);
      // un contrôle sans objet (état absent du fichier) ne vaut pas conformité
      const manque = reperes && q.etats ? q.etats.filter((k) => !reperes[k]) : [];
      const auto = !q.regles || !q.regles.length ? null : lies.length ? (pire >= 1 ? 'Non conforme' : 'À vérifier') : manque.length ? 'À vérifier' : 'Conforme';
      const raison = !lies.length && manque.length ? 'Non vérifiable : ' + manque.map((k) => ({ CR: 'compte de résultat', BI: 'bilan', TFT: 'TFT' })[k]).join(', ') + ' SYSCOHADA non trouvé(s) dans le fichier.' : '';
      const choix = (eq[q.id] || {}).etat;
      const etat = choix && choix !== 'Auto' ? choix : auto || 'À justifier';
      return { id: q.id, famille, theme: q.theme, question: q.question, preuve: q.preuve || '', importance: q.importance || '', auto, etat, manuel: !!(choix && choix !== 'Auto'),
        note: (eq[q.id] || {}).note || '', raison, constats: lies, pire: lies.length ? Object.keys(GRAVITE).find((k) => GRAVITE[k] === pire) : null };
    };
    const blocs = Object.fromEntries((ref.blocs || []).map((b) => [b.id, b.libelle]));
    const qs = ref.questions || [];
    const secteur = qs.filter((q) => q.bloc).map((q) => evalue({ ...q, theme: blocs[q.bloc] || q.bloc }, 'secteur'));
    const fast = QUESTIONS_FAST.map((q) => evalue(q, 'fast'));
    const modele = QUESTIONS_MODELE.map((q) => evalue(q, 'modele')).concat(qs.filter((q) => !q.bloc).map((q) => evalue({ ...q, theme: 'Hypothèses générales' }, 'modele')));
    // constats sectoriels (règles et indicateurs hors seuil) : rattachés à la famille secteur
    const sectoriels = actifs.filter((s) => s.axe === 3 && String(s.id).startsWith('S-'));
    const familles = FAMILLES.map((F) => {
      const items = F.id === 'secteur' ? secteur : F.id === 'fast' ? fast : modele;
      const c = (e) => items.filter((x) => x.etat === e).length;
      const graves = (F.id === 'secteur' ? sectoriels : items.flatMap((x) => (x.etat === 'Non conforme' ? x.constats : [])));
      const g = (sev) => graves.filter((s) => s.sev === sev).length;
      const ko = c('Non conforme');
      const [verdict, ton] = F.id === 'secteur'
        ? (g('Critique') ? ['Fragile : conditions préalables à lever', 'warn'] : g('Majeur') || ko ? ['Défendable sous conditions', 'accent'] : ['Solide au regard des points vérifiés', 'green'])
        : (g('Critique') ? ['Non fiable en l\'état', 'warn'] : g('Majeur') ? ['Utilisable sous réserve des corrections', 'accent'] : ko ? ['Fiable, points mineurs à corriger', 'green'] : ['Conforme sur les points vérifiés', 'green']);
      return { ...F, items, verdict, ton, n: { total: items.length, ok: c('Conforme'), ko, verifier: c('À vérifier'), justifier: c('À justifier'), so: c('Sans objet') },
        graves: { Critique: g('Critique'), Majeur: g('Majeur') } };
    });
    return { familles, parId: Object.fromEntries(familles.flatMap((F) => F.items.map((x) => [x.id, x]))) };
  }
  function feuilleGrille(G) {
    return { nom: 'Grille_de_revue', largeurs: [8, 16, 26, 80, 16, 10, 40, 50, 50], lignes: [['id', 'Famille', 'Thème', 'Question', 'Réponse', 'Origine', 'Constats liés', 'Preuve attendue', 'Commentaire'],
      ...G.familles.flatMap((F) => F.items.map((x) => [x.id, F.nom, x.theme, x.question, x.etat, x.manuel ? 'analyste' : x.auto ? 'automatique' : 'à justifier',
        x.constats.slice(0, 6).map((s) => s.id + ' ' + s.sev).join(', '), x.preuve, x.note]))] };
  }
  function markdownGrille(G) {
    const l = ['## Grille de revue', ''];
    for (const F of G.familles) {
      l.push('### ' + F.nom + ' — ' + F.question, '', '**' + F.verdict + '** · ' + F.n.ok + ' conforme(s), ' + F.n.ko + ' non conforme(s), ' + (F.n.verifier + F.n.justifier) + ' à vérifier ou justifier.', '',
        '| id | Thème | Question | Réponse | Constats |', '|---|---|---|---|---|');
      for (const x of F.items) l.push('| ' + x.id + ' | ' + x.theme + ' | ' + x.question + ' | ' + x.etat + (x.manuel ? ' (analyste)' : '') + ' | ' + x.constats.slice(0, 4).map((s) => s.id).join(', ') + ' |');
      l.push('');
    }
    return l;
  }

  const api = { normaliserMarche, comparer, FAMILLES, QUESTIONS_FAST, QUESTIONS_MODELE, grille, feuilleGrille, markdownGrille, REFERENTIELS, auditer, bilan, formater, seuilTexte, lireReferentiel, versClasseur, depuisJson, depuisClasseur, normaliserRef, valider, feuillesExport, sectionsMarkdown,
    compiler, evaluer, lireAdresse, norm };
  if (estNode) module.exports = api;
  racine.M43 = racine.M43 || {};
  racine.M43.audit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
