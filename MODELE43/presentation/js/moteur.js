/* modele43 — moteur de calcul du modèle SYSCOHADA × FAST.
   Transcription ligne à ligne des formules du classeur généré par
   modele_vierge/outils/generer_modele.py : mêmes conventions, mêmes résultats
   (vérifié par tests/test_moteur.py contre le recalcul LibreOffice du classeur).
   Indices : 0 = ouverture (colonne J), 1..10 = exercices (colonnes K à T). */
(function (racine) {
  'use strict';

  const N = 10;
  const NA = 3, NK = 6, ND = 3;
  const CH = ['RE', 'RG', 'RH', 'RI', 'RJ'];
  const LIFEP = ['AE', 'AF', 'AG', 'AH', 'AK', 'AL', 'AM', 'AN'];
  const EXIST = ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS'];
  const ACTIF = ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS', 'BA', 'BB', 'BH', 'BI', 'BJ', 'BQ', 'BR', 'BS', 'BU'];
  const PASSIF = ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM', 'DA', 'DB', 'DC', 'DH', 'DI', 'DJ', 'DK', 'DM', 'DN', 'DQ', 'DR', 'DV'];
  const GROUPES = {
    AZ: ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS'], BA: ['BA'], BB: ['BB'], BG: ['BH', 'BI', 'BJ'],
    BT: ['BQ', 'BR', 'BS'], BU: ['BU'], CP: ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM'], DD: ['DA', 'DB', 'DC'],
    DP: ['DH', 'DI', 'DJ', 'DK', 'DM', 'DN'], DT: ['DQ', 'DR'], DV: ['DV'],
  };
  const TFT_IMMO = { AE: 'FF', AF: 'FF', AG: 'FF', AH: 'FF', AJ: 'FG', AK: 'FG', AL: 'FG', AM: 'FG', AN: 'FG', AP: 'FG', AR: 'FH', AS: 'FH' };

  const POSTES = [
    ['TA', 'Ventes de marchandises'], ['RA', 'Achats de marchandises'], ['RB', 'Variation de stocks de marchandises'],
    ['XA', 'MARGE COMMERCIALE'], ['TB', 'Ventes de produits fabriqués'], ['TC', 'Travaux, services vendus'], ['TD', 'Produits accessoires'],
    ['XB', "CHIFFRE D'AFFAIRES"], ['TE', 'Production stockée (ou déstockage)'], ['TF', 'Production immobilisée'],
    ['TG', "Subventions d'exploitation"], ['TH', 'Autres produits'], ['TI', "Transferts de charges d'exploitation"],
    ['RC', 'Achats de matières premières et fournitures liées'], ['RD', 'Variation de stocks de matières premières et fournitures liées'],
    ['RE', 'Autres achats'], ['RF', "Variation de stocks d'autres approvisionnements"], ['RG', 'Transports'], ['RH', 'Services extérieurs'],
    ['RI', 'Impôts et taxes'], ['RJ', 'Autres charges'], ['XC', 'VALEUR AJOUTÉE'], ['RK', 'Charges de personnel'],
    ['XD', "EXCÉDENT BRUT D'EXPLOITATION"], ['TJ', "Reprises d'amortissements, provisions et dépréciations"],
    ['RL', 'Dotations aux amortissements, aux provisions et dépréciations'], ['XE', "RÉSULTAT D'EXPLOITATION"],
    ['TK', 'Revenus financiers et assimilés'], ['TL', 'Reprises de provisions et dépréciations financières'],
    ['TM', 'Transferts de charges financières'], ['RM', 'Frais financiers et charges assimilées'],
    ['RN', 'Dotations aux provisions et aux dépréciations financières'], ['XF', 'RÉSULTAT FINANCIER'],
    ['XG', 'RÉSULTAT DES ACTIVITÉS ORDINAIRES'], ['TN', "Produits des cessions d'immobilisations"], ['TO', 'Autres produits HAO'],
    ['RO', "Valeurs comptables des cessions d'immobilisations"], ['RP', 'Autres charges HAO'], ['XH', 'RÉSULTAT HORS ACTIVITÉS ORDINAIRES'],
    ['RQ', 'Participation des travailleurs'], ['RS', 'Impôts sur le résultat'], ['XI', 'RÉSULTAT NET'],
  ];
  const CR_SIGNE = { TA: 1, RA: -1, RB: -1, TB: 1, TC: 1, TD: 1, TE: 1, TF: 1, TG: 1, TH: 1, TI: 1, RC: -1, RD: -1, RE: -1, RF: -1, RG: -1,
    RH: -1, RI: -1, RJ: -1, RK: -1, TJ: 1, RL: -1, TK: 1, TL: 1, TM: 1, RM: -1, RN: -1, TN: 1, TO: 1, RO: -1, RP: -1, RQ: -1, RS: -1 };
  const LIB_BILAN = {
    AD: 'IMMOBILISATIONS INCORPORELLES', AE: 'Frais de développement et de prospection', AF: 'Brevets, licences, logiciels et droits similaires',
    AG: 'Fonds commercial et droit au bail', AH: 'Autres immobilisations incorporelles', AI: 'IMMOBILISATIONS CORPORELLES', AJ: 'Terrains',
    AK: 'Bâtiments', AL: 'Aménagements, agencements et installations', AM: 'Matériel, mobilier et actifs biologiques', AN: 'Matériel de transport',
    AP: 'Avances et acomptes versés sur immobilisations', AQ: 'IMMOBILISATIONS FINANCIÈRES', AR: 'Titres de participation',
    AS: 'Autres immobilisations financières', AZ: 'TOTAL ACTIF IMMOBILISÉ', BA: 'Actif circulant HAO', BB: 'Stocks et encours',
    BG: 'CRÉANCES ET EMPLOIS ASSIMILÉS', BH: 'Fournisseurs avances versées', BI: 'Clients', BJ: 'Autres créances', BK: 'TOTAL ACTIF CIRCULANT',
    BQ: 'Titres de placement', BR: 'Valeurs à encaisser', BS: 'Banques, chèques postaux, caisse et assimilés', BT: 'TOTAL TRÉSORERIE-ACTIF',
    BU: 'Écart de conversion-Actif', BZ: 'TOTAL GÉNÉRAL ACTIF', CA: 'Capital', CB: 'Apporteurs capital non appelé (−)',
    CD: 'Primes liées au capital social', CE: 'Écarts de réévaluation', CF: 'Réserves indisponibles', CG: 'Réserves libres',
    CH: 'Report à nouveau (+ ou −)', CJ: "Résultat net de l'exercice", CL: "Subventions d'investissement", CM: 'Provisions réglementées',
    CP: 'TOTAL CAPITAUX PROPRES ET RESSOURCES ASSIMILÉES', DA: 'Emprunts et dettes financières diverses', DB: 'Dettes de location-acquisition',
    DC: 'Provisions pour risques et charges', DD: 'TOTAL DETTES FINANCIÈRES ET RESSOURCES ASSIMILÉES', DF: 'TOTAL RESSOURCES STABLES',
    DH: 'Dettes circulantes HAO', DI: 'Clients, avances reçues', DJ: "Fournisseurs d'exploitation", DK: 'Dettes fiscales et sociales',
    DM: 'Autres dettes', DN: 'Provisions pour risques à court terme', DP: 'TOTAL PASSIF CIRCULANT', DQ: "Banques, crédits d'escompte",
    DR: 'Banques, établissements financiers et crédits de trésorerie', DT: 'TOTAL TRÉSORERIE-PASSIF', DV: 'Écart de conversion-Passif',
    DZ: 'TOTAL GÉNÉRAL PASSIF',
  };
  const B_ACT = [['AD', ['AE', 'AF', 'AG', 'AH']], ['AE'], ['AF'], ['AG'], ['AH'], ['AI', ['AJ', 'AK', 'AL', 'AM', 'AN']], ['AJ'], ['AK'], ['AL'],
    ['AM'], ['AN'], ['AP'], ['AQ', ['AR', 'AS']], ['AR'], ['AS'], ['AZ', ['AD', 'AI', 'AP', 'AQ']], ['BA'], ['BB'], ['BG', ['BH', 'BI', 'BJ']],
    ['BH'], ['BI'], ['BJ'], ['BK', ['BA', 'BB', 'BG']], ['BQ'], ['BR'], ['BS'], ['BT', ['BQ', 'BR', 'BS']], ['BU'], ['BZ', ['AZ', 'BK', 'BT', 'BU']]];
  const B_PAS = [['CA'], ['CB'], ['CD'], ['CE'], ['CF'], ['CG'], ['CH'], ['CJ'], ['CL'], ['CM'],
    ['CP', ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM']], ['DA'], ['DB'], ['DC'], ['DD', ['DA', 'DB', 'DC']], ['DF', ['CP', 'DD']],
    ['DH'], ['DI'], ['DJ'], ['DK'], ['DM'], ['DN'], ['DP', ['DH', 'DI', 'DJ', 'DK', 'DM', 'DN']], ['DQ'], ['DR'], ['DT', ['DQ', 'DR']], ['DV'],
    ['DZ', ['DF', 'DP', 'DT', 'DV']]];
  const CODES_VALIDES = new Set([...POSTES.map((p) => p[0]), ...Object.keys(LIB_BILAN), 'FF', 'FG', 'FH', 'FI', 'FJ', 'FK', 'FL', 'FM', 'FN', 'FO', 'FP', 'FQ']);
  // seuls les postes de la table d'Inp_Général sont « connus » (pas les sous-totaux)
  const CODES_TABLE = new Set([...Object.keys(CR_SIGNE), ...ACTIF, ...PASSIF, 'FF', 'FG', 'FH', 'FI', 'FJ', 'FK', 'FL', 'FM', 'FN', 'FO', 'FP', 'FQ']);

  /* ------------------------------------------------------------------ */
  /* Jeu d'hypothèses vierge                                              */
  /* ------------------------------------------------------------------ */
  const serie = () => Array(N).fill(null);
  function hypothesesVierges() {
    return {
      cadrage: { finalite: '', secteur: '', pays: '', devise: 'FCFA', horizon_txt: '', historique: '', financement: '', scenarios: '', indicateurs: '', contraintes: '' },
      temps: { year0: 2027, horizon: 10, cod: 2027, days: 365, infl: serie(), infls: serie() },
      gen: { name: '', country: '', cur: 'FCFA', unit: 'M FCFA', factor: 1000000, system: 'Système normal', is: null, imf_rate: null, imf_min: null,
        loss_years: null, part: null, irvm: null, taxpay: null, reint: serie(), rl_rate: 0.10, rl_cap: 0.20, cp_alert: 0.50, cash_rate: null,
        od_rate: null, min_cash: null, wacc: null, g: null },
      sect: {
        act: [1, 2, 3].map((a) => ({ on: a === 1 ? 1 : 0, name: '', rev: 'TC', buy: 'RC', vunit: '', price: null, pidx: 1, cost: null, cidx: 1,
          dso: null, dio: null, dpo: null, vol: serie() })),
        ch: Object.fromEntries(CH.map((c) => [c, { fix: null, var: null }])),
        hc: serie(), wage: null, tg: serie(), th: serie(), to: serie(), rp: serie(), dpo_ext: null, dso_soc: null,
        comp: ['AF', 'AJ', 'AK', 'AL', 'AM', 'AN'].map((p) => ({ name: '', post: p, life: null, capex: serie() })),
      },
      fin: {
        eq: serie(),
        dette: [1, 2, 3].map((i) => ({ name: i === 1 ? 'Dette existante (ouverture)' : '', draw: serie(), rate: null, start: null, n: null })),
        l_new: serie(), l_post: 'AM', l_life: null, l_rate: null, l_res: null, sub_in: serie(), sub_k: 1, sub_res: null, div: null, cov_dscr: null,
      },
      hist: { bal: [], life: Object.fromEntries(LIFEP.map((c) => [c, null])), loss0: null },
      scen: { sel: 1, sc: { vol: [null, null, null], price: [null, null, null], vcost: [null, null, null], fix: [null, null, null], capex: [null, null, null], rate: [null, null, null] } },
    };
  }

  /* ------------------------------------------------------------------ */
  /* Calcul                                                              */
  /* ------------------------------------------------------------------ */
  const z = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v) ? 0 : +v);
  const s0 = (arr) => [0, ...Array.from({ length: N }, (_, i) => z(arr && arr[i]))]; // index 0 inutilisé (J vide)
  const vec = (f) => { const v = Array(N + 1).fill(0); for (let t = 1; t <= N; t++) v[t] = f(t); return v; };
  const sum = (v) => v.slice(1).reduce((a, b) => a + b, 0);

  function calculer(H) {
    const lignes = [];          // lignes codées des onglets de calcul : {feuille, cle, code, v[0..N], total}
    const L = (feuille, cle, code, v, opts = {}) => { lignes.push({ feuille, cle, code, v, total: opts.total !== false && !opts.bilan, bilan: !!opts.bilan }); return v; };
    const R = {};               // résultats nommés

    /* Temps */
    const T = H.temps;
    const year0 = z(T.year0), horizon = z(T.horizon), cod = z(T.cod), days = z(T.days);
    const infl = s0(T.infl), infls = s0(T.infls);
    const counter = vec((t) => t);
    const year = vec((t) => year0 + t - 1); year[0] = year0 - 1;
    const f_fc = vec((t) => (t <= horizon ? 1 : 0));
    const f_con = vec((t) => (year[t] < cod ? 1 : 0) * f_fc[t]);
    const f_op = vec((t) => (year[t] >= cod ? 1 : 0) * f_fc[t]);
    const f_last = vec((t) => (t === horizon ? 1 : 0));
    const idx = Array(N + 1).fill(0); idx[0] = 1;
    const idxs = Array(N + 1).fill(0); idxs[0] = 1;
    for (let t = 1; t <= N; t++) { idx[t] = idx[t - 1] * (1 + infl[t]); idxs[t] = idxs[t - 1] * (1 + infls[t]); }
    Object.assign(R, { counter, year, f_fc, f_con, f_op, f_last, idx, idxs });

    /* Scénarios */
    const sel = Math.max(1, Math.min(3, Math.round(z(H.scen.sel)) || 1));
    const sc = {};
    for (const k of ['vol', 'price', 'vcost', 'fix', 'capex', 'rate']) sc[k] = z(H.scen.sc[k] && H.scen.sc[k][sel - 1]);

    const G = H.gen;
    const factor = z(G.factor);

    /* Historique */
    const hist = {};
    for (const c of [...ACTIF, ...PASSIF]) hist[c] = 0;
    let unmapped = 0, badcode = 0;
    for (const b of H.hist.bal || []) {
      const v = z(b.solde);
      const p = (b.post || '').trim();
      if (v !== 0 && !p) unmapped++;
      if (p && !CODES_TABLE.has(p)) badcode++;
      if (ACTIF.includes(p)) hist[p] += v;
      else if (PASSIF.includes(p)) hist[p] -= v;
    }
    const histG = {};
    for (const [g, l] of Object.entries(GROUPES)) histG[g] = l.reduce((s, c) => s + hist[c], 0);
    const hBZ = histG.AZ + histG.BA + histG.BB + histG.BG + histG.BT + histG.BU;
    const hDZ = histG.CP + histG.DD + histG.DP + histG.DT + histG.DV;
    Object.assign(R, { hist, histG, hBZ, hDZ, unmapped, badcode });

    /* Cal_Activité */
    const S = H.sect;
    const act = [];
    for (let a = 0; a < NA; a++) {
      const A = S.act[a];
      const on = z(A.on), price = z(A.price), pidx = z(A.pidx), cost = z(A.cost), cidx = z(A.cidx);
      const vol = s0(A.vol);
      const volr = vec((t) => vol[t] * (1 + sc.vol) * on * f_op[t]);
      const pr = vec((t) => price * (1 + sc.price) * (1 + pidx * (idx[t] - 1)));
      const ca = vec((t) => volr[t] * pr[t] / factor);
      const cr = vec((t) => cost * (1 + sc.vcost) * (1 + cidx * (idx[t] - 1)));
      const cons = vec((t) => volr[t] * cr[t] / factor);
      L('Cal_Activité', 'a' + (a + 1) + '_ca', A.rev || '', ca);
      act.push({ volr, pr, ca, cr, cons, A });
    }
    const ca_tot = vec((t) => act.reduce((s, x) => s + x.ca[t], 0));
    const cons_tot = vec((t) => act.reduce((s, x) => s + x.cons[t], 0));
    Object.assign(R, { act, ca_tot, cons_tot });

    /* Cal_Charges */
    const ch = {};
    for (const c of CH) {
      const fix = z(S.ch[c].fix), vr = z(S.ch[c].var);
      ch[c] = L('Cal_Charges', 'ch_' + c, c, vec((t) => (fix * idx[t] * (1 + sc.fix) + vr * ca_tot[t]) * f_op[t]));
    }
    const ext_tot = vec((t) => CH.reduce((s, c) => s + ch[c][t], 0));
    const hc = s0(S.hc), wage = z(S.wage);
    const rk = L('Cal_Charges', 'ch_RK', 'RK', vec((t) => hc[t] * wage * idxs[t] * (1 + sc.fix)));
    const tg = L('Cal_Charges', 'pr_TG', 'TG', s0(S.tg));
    const th = L('Cal_Charges', 'pr_TH', 'TH', s0(S.th));
    const to = L('Cal_Charges', 'pr_TO', 'TO', s0(S.to));
    const rp = L('Cal_Charges', 'ch_RP', 'RP', s0(S.rp));
    Object.assign(R, { ch, ext_tot, rk });

    /* Cal_Invest */
    const F = H.fin;
    const sub_in_raw = s0(F.sub_in), sub_k = z(F.sub_k);
    const comps = [];
    const compo = (k, inv, life, post, lease) => {
      const cum = Array(N + 1).fill(0);
      for (let t = 1; t <= N; t++) cum[t] = cum[t - 1] + inv[t];
      const lag = vec((t) => cum[Math.max(1, t - life + 1) - 1] * (t >= life ? 1 : 0));
      const dot = vec((t) => (cum[t] - lag[t]) / Math.max(1, life) * (life > 0 ? 1 : 0));
      const gb = Array(N + 1).fill(0), am = Array(N + 1).fill(0);
      for (let t = 1; t <= N; t++) { gb[t] = gb[t - 1] + inv[t]; am[t] = am[t - 1] + dot[t]; }
      const vnc = vec((t) => gb[t] - am[t]);
      L('Cal_Invest', 'k' + k + '_dot', 'RL', dot);
      L('Cal_Invest', 'k' + k + '_vnc', post, vnc, { bilan: true });
      const c = { k, inv, cum, dot, gb, am, vnc, post };
      if (!lease) {
        const subc = Array(N + 1).fill(0);
        for (let t = 1; t <= N; t++) subc[t] = subc[t - 1] + sub_in_raw[t] * (sub_k === k ? 1 : 0);
        const rep = vec((t) => (gb[t] > 0 ? dot[t] * Math.min(1, subc[t] / gb[t]) : 0));
        L('Cal_Invest', 'k' + k + '_rep', 'TJ', rep);
        Object.assign(c, { subc, rep });
      }
      comps.push(c);
      return c;
    };
    for (let k = 1; k <= NK; k++) {
      const C = S.comp[k - 1];
      const post = (C.post || '').trim();
      const capex = s0(C.capex);
      const inv = vec((t) => capex[t] * (1 + sc.capex) * f_fc[t]);
      L('Cal_Invest', 'k' + k + '_inv', CODES_TABLE.has(post) ? (TFT_IMMO[post] || '') : '', inv);
      compo(k, inv, z(C.life), post, false);
    }
    const l_new = s0(F.l_new);
    const kL = compo('L', vec((t) => l_new[t] * f_fc[t]), z(F.l_life), (F.l_post || '').trim(), true);
    const exist = {};
    for (const c of EXIST) {
      const v0 = hist[c];
      const vnc = Array(N + 1).fill(0); vnc[0] = v0;
      const dot = Array(N + 1).fill(0);
      const life = LIFEP.includes(c) ? z(H.hist.life[c]) : 0;
      for (let t = 1; t <= N; t++) {
        if (LIFEP.includes(c)) dot[t] = Math.min(vnc[t - 1], v0 / Math.max(1, life)) * (life > 0 ? 1 : 0);
        vnc[t] = vnc[t - 1] - dot[t];
      }
      if (LIFEP.includes(c)) L('Cal_Invest', 'e' + c + '_dot', 'RL', dot);
      L('Cal_Invest', 'e' + c + '_vnc', c, vnc, { bilan: true });
      exist[c] = { vnc, dot };
    }
    const inv_tot = vec((t) => comps.filter((c) => c.k !== 'L').reduce((s, c) => s + c.inv[t], 0));
    const dot_tot = vec((t) => comps.reduce((s, c) => s + c.dot[t], 0) + LIFEP.reduce((s, c) => s + exist[c].dot[t], 0));
    const rep_k = vec((t) => comps.filter((c) => c.k !== 'L').reduce((s, c) => s + c.rep[t], 0));
    Object.assign(R, { comps, kL, exist, inv_tot, dot_tot, rep_k });

    /* Cal_BFR */
    let bfr = Array(N + 1).fill(0);
    for (let a = 0; a < NA; a++) {
      const X = act[a], A = X.A;
      const dio = z(A.dio), dso = z(A.dso), dpo = z(A.dpo);
      const st = vec((t) => X.cons[t] * dio / days); st[0] = a === 0 ? hist.BB : 0;
      const varS = vec((t) => st[t - 1] - st[t]);
      const buy = vec((t) => X.cons[t] - varS[t]);
      const cli = vec((t) => X.ca[t] * dso / days); cli[0] = a === 0 ? hist.BI : 0;
      const frs = vec((t) => Math.max(0, buy[t]) * dpo / days); frs[0] = a === 0 ? hist.DJ : 0;
      L('Cal_BFR', 'a' + (a + 1) + '_st', 'BB', st, { bilan: true });
      L('Cal_BFR', 'a' + (a + 1) + '_var', A.buy === 'RA' ? 'RB' : A.buy === 'RE' ? 'RF' : 'RD', varS);
      L('Cal_BFR', 'a' + (a + 1) + '_buy', A.buy || '', buy);
      L('Cal_BFR', 'a' + (a + 1) + '_cli', 'BI', cli, { bilan: true });
      L('Cal_BFR', 'a' + (a + 1) + '_frs', 'DJ', frs, { bilan: true });
      Object.assign(X, { st, varS, buy, cli, frs });
      for (let t = 0; t <= N; t++) bfr[t] += st[t] + cli[t] - frs[t];
    }
    const dpo_ext = z(S.dpo_ext), dso_soc = z(S.dso_soc);
    const frs_ext = vec((t) => ext_tot[t] * dpo_ext / days);
    const dk_soc = vec((t) => rk[t] * dso_soc / days); dk_soc[0] = hist.DK;
    L('Cal_BFR', 'frs_ext', 'DJ', frs_ext, { bilan: true });
    L('Cal_BFR', 'dk_soc', 'DK', dk_soc, { bilan: true });
    const cst = {};
    for (const c of ['BA', 'BH', 'BJ', 'BU', 'DH', 'DI', 'DM', 'DN', 'DV']) {
      cst[c] = Array(N + 1).fill(hist[c]);
      L('Cal_BFR', 'cst_' + c, c, cst[c], { bilan: true });
    }
    for (let t = 0; t <= N; t++) {
      bfr[t] += -frs_ext[t] - dk_soc[t] + cst.BA[t] + cst.BH[t] + cst.BJ[t] + cst.BU[t] - (cst.DH[t] + cst.DI[t] + cst.DM[t] + cst.DN[t] + cst.DV[t]);
    }
    const dbfr = vec((t) => bfr[t] - bfr[t - 1]);
    Object.assign(R, { bfr, dbfr, frs_ext, dk_soc });

    /* Cal_Financement */
    const eq = s0(F.eq);
    const fk = L('Cal_Financement', 'fk', 'FK', vec((t) => eq[t] * f_fc[t]));
    const cap = Array(N + 1).fill(0); cap[0] = hist.CA;
    for (let t = 1; t <= N; t++) cap[t] = cap[t - 1] + fk[t];
    L('Cal_Financement', 'cap', 'CA', cap, { bilan: true });
    for (const c of ['CB', 'CD', 'CE', 'CG', 'CM', 'DC']) L('Cal_Financement', 'cst_' + c, c, Array(N + 1).fill(hist[c]), { bilan: true });
    const dettes = [];
    for (let i = 0; i < ND; i++) {
      const D = F.dette[i];
      const drawi = s0(D.draw), rate = z(D.rate), start = z(D.start), n = z(D.n);
      const bal = Array(N + 1).fill(0); bal[0] = i === 0 ? hist.DA : 0;
      const draw = vec((t) => drawi[t] * f_fc[t]);
      const rep = Array(N + 1).fill(0), int = Array(N + 1).fill(0), after = Array(N + 1).fill(0);
      for (let t = 1; t <= N; t++) {
        const frep = (year[t] >= start ? 1 : 0) * (year[t] <= start + n - 1 ? 1 : 0);
        const rem = Math.max(1, start + n - year[t]);
        rep[t] = frep * bal[t - 1] / rem;
        bal[t] = bal[t - 1] + draw[t] - rep[t];
        int[t] = (bal[t - 1] + bal[t]) / 2 * (rate + sc.rate);
        after[t] = bal[t] * (year[t] >= start + n - 1 ? 1 : 0) * (n > 0 ? 1 : 0);
      }
      L('Cal_Financement', 'd' + (i + 1) + '_draw', 'FO', draw);
      L('Cal_Financement', 'd' + (i + 1) + '_rep', 'FQ', rep);
      L('Cal_Financement', 'd' + (i + 1) + '_bal', 'DA', bal, { bilan: true });
      L('Cal_Financement', 'd' + (i + 1) + '_int', 'RM', int);
      dettes.push({ draw, rep, bal, int, after });
    }
    const l_life = z(F.l_life), l_rate = z(F.l_rate), l_res = z(F.l_res);
    const l_in = kL.inv;
    const l_cum = Array(N + 1).fill(0);
    for (let t = 1; t <= N; t++) l_cum[t] = l_cum[t - 1] + l_in[t];
    const l_lag = vec((t) => l_cum[Math.max(1, t - l_life) - 1] * (t >= l_life + 1 ? 1 : 0));
    const l_repn = vec((t) => (l_cum[t - 1] - l_lag[t]) / Math.max(1, l_life) * (l_life > 0 ? 1 : 0));
    const ln = Array(N + 1).fill(0), le = Array(N + 1).fill(0), l_repe = Array(N + 1).fill(0), l_int = Array(N + 1).fill(0);
    le[0] = hist.DB;
    for (let t = 1; t <= N; t++) {
      ln[t] = ln[t - 1] + l_in[t] - l_repn[t];
      l_repe[t] = Math.min(le[t - 1], hist.DB / Math.max(1, l_res)) * (l_res > 0 ? 1 : 0);
      le[t] = le[t - 1] - l_repe[t];
      l_int[t] = (ln[t - 1] + ln[t] + le[t - 1] + le[t]) / 2 * l_rate;
    }
    L('Cal_Financement', 'l_repn', 'FQ', l_repn);
    L('Cal_Financement', 'ln_bal', 'DB', ln, { bilan: true });
    L('Cal_Financement', 'l_repe', 'FQ', l_repe);
    L('Cal_Financement', 'le_bal', 'DB', le, { bilan: true });
    L('Cal_Financement', 'l_int', 'RM', l_int);
    const sub_res = z(F.sub_res);
    const sub_fl = L('Cal_Financement', 'sub_fl', 'FL', vec((t) => sub_in_raw[t] * f_fc[t]));
    const cln = Array(N + 1).fill(0), cle = Array(N + 1).fill(0), rep_e = Array(N + 1).fill(0);
    cle[0] = hist.CL;
    for (let t = 1; t <= N; t++) {
      cln[t] = cln[t - 1] + sub_fl[t] - rep_k[t];
      rep_e[t] = Math.min(cle[t - 1], hist.CL / Math.max(1, sub_res)) * (sub_res > 0 ? 1 : 0);
      cle[t] = cle[t - 1] - rep_e[t];
    }
    L('Cal_Financement', 'cln_bal', 'CL', cln, { bilan: true });
    L('Cal_Financement', 'rep_e', 'TJ', rep_e);
    L('Cal_Financement', 'cle_bal', 'CL', cle, { bilan: true });
    const rep_tot = vec((t) => rep_k[t] + rep_e[t]);
    const rm_debt = vec((t) => dettes.reduce((s, d) => s + d.int[t], 0) + l_int[t]);
    const fin_in = vec((t) => fk[t] + sub_fl[t] + dettes.reduce((s, d) => s + d.draw[t], 0));
    const fin_out = vec((t) => dettes.reduce((s, d) => s + d.rep[t], 0) + l_repn[t] + l_repe[t]);

    /* Cal_Impôts + Cal_Affectation (bouclés par période : intérêts de trésorerie sur soldes d'ouverture) */
    const cash_rate = z(G.cash_rate), od_rate = z(G.od_rate);
    const reint = s0(G.reint);
    const isr = z(G.is), imf_rate = z(G.imf_rate), imf_min = z(G.imf_min), Nl = z(G.loss_years), part = z(G.part), taxpay = z(G.taxpay);
    const loss0 = z(H.hist.loss0);
    const rl_rate = z(G.rl_rate), rl_cap = z(G.rl_cap), min_cash = z(G.min_cash), divr = z(F.div);
    const A_ = (init) => { const v = Array(N + 1).fill(0); v[0] = init; return v; };
    const tk = A_(0), od_int = A_(0), rm_tot = A_(0);
    const ebe = A_(0), rex = A_(0), rfi = A_(0), rhao = A_(0), rav = A_(0), rq = A_(0), base0 = A_(0);
    const l_gen = A_(0), l_cgen = A_(loss0), l_lagx = A_(0), l_exp = A_(0), l_use = A_(0), l_bal = A_(loss0), l_cuse = A_(0), l_cexp = A_(0);
    const base = A_(0), is_c = A_(0), imf = A_(0), rs = A_(0), f_imf = A_(0), rn = A_(0), tax_bal = A_(0), dtax = A_(0);
    const cj = A_(hist.CJ), rl_dot = A_(0), rl = A_(hist.CF), distr = A_(0), div_prop = A_(0), cafg = A_(0), cash_av = A_(0), div_paid = A_(0);
    const ran = A_(hist.CH), dtn = A_(0);
    const tn = A_(hist.BQ + hist.BR + hist.BS - hist.DQ - hist.DR), bs = A_(hist.BQ + hist.BR + hist.BS), dr = A_(hist.DQ + hist.DR);
    for (let t = 1; t <= N; t++) {
      tk[t] = bs[t - 1] * cash_rate;
      od_int[t] = dr[t - 1] * od_rate;
      rm_tot[t] = rm_debt[t] + od_int[t];
      ebe[t] = ca_tot[t] + tg[t] + th[t] - cons_tot[t] - ext_tot[t] - rk[t];
      rex[t] = ebe[t] + rep_tot[t] - dot_tot[t];
      rfi[t] = tk[t] - rm_tot[t];
      rhao[t] = to[t] - rp[t];
      rav[t] = rex[t] + rfi[t] + rhao[t];
      rq[t] = Math.max(0, rav[t]) * part;
      base0[t] = rav[t] - rq[t] + reint[t];
      l_gen[t] = Math.max(0, -base0[t]);
      l_cgen[t] = l_cgen[t - 1] + l_gen[t];
      l_lagx[t] = l_cgen[Math.max(1, t - Nl) - 1] * (t >= Nl + 1 ? 1 : 0);
      l_exp[t] = Math.max(0, l_lagx[t] - l_cuse[t - 1] - l_cexp[t - 1]) * (Nl > 0 ? 1 : 0);
      l_use[t] = Math.min(Math.max(0, base0[t]), l_bal[t - 1] - l_exp[t]);
      l_bal[t] = l_bal[t - 1] + l_gen[t] - l_use[t] - l_exp[t];
      l_cuse[t] = l_cuse[t - 1] + l_use[t];
      l_cexp[t] = l_cexp[t - 1] + l_exp[t];
      base[t] = Math.max(0, base0[t]) - l_use[t];
      is_c[t] = base[t] * isr;
      imf[t] = Math.max(imf_min, imf_rate * ca_tot[t]) * f_op[t];
      rs[t] = Math.max(is_c[t], imf[t]);
      f_imf[t] = imf[t] > is_c[t] ? 1 : 0;
      rn[t] = rav[t] - rq[t] - rs[t];
      tax_bal[t] = rs[t] * taxpay;
      dtax[t] = tax_bal[t] - tax_bal[t - 1];
      // affectation
      cj[t] = rn[t];
      const res_prev = cj[t - 1];
      rl_dot[t] = Math.min(Math.max(0, res_prev + Math.min(0, ran[t - 1])) * rl_rate, Math.max(0, rl_cap * cap[t - 1] - rl[t - 1]));
      rl[t] = rl[t - 1] + rl_dot[t];
      distr[t] = Math.max(0, res_prev - rl_dot[t] + ran[t - 1]);
      div_prop[t] = distr[t] * divr;
      cafg[t] = rn[t] + dot_tot[t] - rep_tot[t];
      const flux = cafg[t] - dbfr[t] + dtax[t] - inv_tot[t] + fin_in[t] - fin_out[t];
      cash_av[t] = tn[t - 1] + flux - min_cash;
      div_paid[t] = Math.min(div_prop[t], Math.max(0, cash_av[t]));
      ran[t] = ran[t - 1] + res_prev - rl_dot[t] - div_paid[t];
      dtn[t] = flux - div_paid[t];
      tn[t] = tn[t - 1] + dtn[t];
      bs[t] = Math.max(0, tn[t]);
      dr[t] = Math.max(0, -tn[t]);
    }
    L('Cal_Financement', 'tk', 'TK', tk);
    L('Cal_Financement', 'od_int', 'RM', od_int);
    L('Cal_Impôts', 'rq', 'RQ', rq);
    L('Cal_Impôts', 'rs', 'RS', rs);
    L('Cal_Impôts', 'tax_bal', 'DK', tax_bal, { bilan: true });
    L('Cal_Affectation', 'cj', 'CJ', cj, { bilan: true });
    L('Cal_Affectation', 'rl', 'CF', rl, { bilan: true });
    L('Cal_Affectation', 'div_paid', 'FN', div_paid);
    L('Cal_Affectation', 'ran', 'CH', ran, { bilan: true });
    L('Cal_Affectation', 'bs', 'BS', bs, { bilan: true });
    L('Cal_Affectation', 'dr', 'DR', dr, { bilan: true });
    Object.assign(R, { dettes, ln, le, cln, cle, tk, od_int, rm_debt, rm_tot, rep_tot, fin_in, fin_out, ebe, rex, rfi, rhao, rav, rq, base0,
      l_gen, l_use, l_exp, l_bal, base, is_c, imf, rs, f_imf, rn, tax_bal, dtax, cj, rl_dot, rl, distr, div_prop, cafg, cash_av, div_paid, ran, dtn, tn, bs, dr });

    /* Agrégation par poste (SOMME.SI sur la colonne H) */
    const parCode = {};
    for (const l of lignes) {
      if (!l.code) continue;
      const p = parCode[l.code] || (parCode[l.code] = Array(N + 1).fill(0));
      for (let t = 0; t <= N; t++) p[t] += l.v[t];
    }
    const agg = (c) => parCode[c] || Array(N + 1).fill(0);

    /* CR */
    const CR = {};
    for (const [c, s] of Object.entries(CR_SIGNE)) { CR[c] = agg(c).map((x, t) => (t === 0 ? 0 : s * x)); }
    const add = (...codes) => vec((t) => codes.reduce((s, c) => s + CR[c][t], 0));
    CR.XA = add('TA', 'RA', 'RB');
    CR.XB = add('TA', 'TB', 'TC', 'TD');
    CR.XC = vec((t) => CR.XB[t] + CR.RA[t] + CR.RB[t] + ['TE', 'TF', 'TG', 'TH', 'TI', 'RC', 'RD', 'RE', 'RF', 'RG', 'RH', 'RI', 'RJ'].reduce((s, c) => s + CR[c][t], 0));
    CR.XD = vec((t) => CR.XC[t] + CR.RK[t]);
    CR.XE = vec((t) => CR.XD[t] + CR.TJ[t] + CR.RL[t]);
    CR.XF = add('TK', 'TL', 'TM', 'RM', 'RN');
    CR.XG = vec((t) => CR.XE[t] + CR.XF[t]);
    CR.XH = add('TN', 'TO', 'RO', 'RP');
    CR.XI = vec((t) => CR.XG[t] + CR.XH[t] + CR.RQ[t] + CR.RS[t]);

    /* Bilan */
    const BI = {};
    for (const [c, l] of [...B_ACT, ...B_PAS]) if (!l) BI[c] = agg(c).slice();
    for (const [c, l] of [...B_ACT, ...B_PAS]) if (l) BI[c] = Array.from({ length: N + 1 }, (_, t) => l.reduce((s, x) => s + BI[x][t], 0));

    /* TFT */
    const TF = {};
    TF.ZA = vec((t) => BI.BT[t - 1] - BI.DT[t - 1]);
    TF.FA = vec((t) => CR.XD[t] + CR.TK[t] + CR.TM[t] + CR.TO[t] + CR.RM[t] + CR.RP[t] + CR.RQ[t] + CR.RS[t]);
    TF.FB = vec((t) => -(BI.BA[t] - BI.BA[t - 1]));
    TF.FC = vec((t) => -(BI.BB[t] - BI.BB[t - 1]));
    TF.FD = vec((t) => -(BI.BG[t] - BI.BG[t - 1]));
    TF.FE = vec((t) => BI.DP[t] - BI.DP[t - 1]);
    TF.ZB = vec((t) => TF.FA[t] + TF.FB[t] + TF.FC[t] + TF.FD[t] + TF.FE[t]);
    for (const c of ['FF', 'FG', 'FH']) TF[c] = vec((t) => -agg(c)[t]);
    TF.FI = vec(() => 0); TF.FJ = vec(() => 0);
    TF.ZC = vec((t) => TF.FF[t] + TF.FG[t] + TF.FH[t] + TF.FI[t] + TF.FJ[t]);
    TF.FK = vec((t) => agg('FK')[t]); TF.FL = vec((t) => agg('FL')[t]); TF.FM = vec(() => 0); TF.FN = vec((t) => -agg('FN')[t]);
    TF.ZD = vec((t) => TF.FK[t] + TF.FL[t] + TF.FM[t] + TF.FN[t]);
    TF.FO = vec((t) => agg('FO')[t]); TF.FP = vec(() => 0); TF.FQ = vec((t) => -agg('FQ')[t]);
    TF.ZE = vec((t) => TF.FO[t] + TF.FP[t] + TF.FQ[t]);
    TF.ZF = vec((t) => TF.ZD[t] + TF.ZE[t]);
    TF.ZG = vec((t) => TF.ZB[t] + TF.ZC[t] + TF.ZF[t]);
    TF.ZH = vec((t) => TF.ZG[t] + TF.ZA[t]);

    /* Ratios */
    const RA = {};
    RA.g_ca = vec((t) => (t === 1 || CR.XB[t - 1] === 0 ? 0 : CR.XB[t] / CR.XB[t - 1] - 1));
    RA.m_va = vec((t) => (CR.XB[t] === 0 ? 0 : CR.XC[t] / CR.XB[t]));
    RA.m_ebe = vec((t) => (CR.XB[t] === 0 ? 0 : CR.XD[t] / CR.XB[t]));
    RA.m_re = vec((t) => (CR.XB[t] === 0 ? 0 : CR.XE[t] / CR.XB[t]));
    RA.m_rn = vec((t) => (CR.XB[t] === 0 ? 0 : CR.XI[t] / CR.XB[t]));
    RA.roe = vec((t) => (BI.CP[t] <= 0 ? 0 : CR.XI[t] / BI.CP[t]));
    RA.dn = Array.from({ length: N + 1 }, (_, t) => BI.DA[t] + BI.DB[t] + BI.DT[t] - BI.BT[t]);
    RA.gear = vec((t) => (BI.CP[t] <= 0 ? 0 : RA.dn[t] / BI.CP[t]));
    RA.dn_ebe = vec((t) => (CR.XD[t] <= 0 ? 0 : RA.dn[t] / CR.XD[t]));
    RA.bfr_j = vec((t) => (CR.XB[t] === 0 ? 0 : (BI.BB[t] + BI.BG[t] - BI.DP[t]) / CR.XB[t] * days));
    RA.capex_dot = vec((t) => (CR.RL[t] === 0 ? 0 : TF.ZC[t] / CR.RL[t]));
    RA.etr = vec((t) => (CR.XI[t] - CR.RS[t] <= 0 ? 0 : -CR.RS[t] / (CR.XI[t] - CR.RS[t])));
    RA.cp_cap = vec((t) => (BI.CA[t] === 0 ? 0 : BI.CP[t] / BI.CA[t]));
    const cpal = z(G.cp_alert), cov = z(F.cov_dscr);
    RA.a_cp = vec((t) => (BI.CA[t] > 0 ? 1 : 0) * (RA.cp_cap[t] < cpal ? 1 : 0));
    RA.cfads = vec((t) => TF.ZB[t] + rm_debt[t]);
    RA.ds = vec((t) => rm_debt[t] - TF.FQ[t]);
    RA.dscr = vec((t) => (RA.ds[t] > 0 ? RA.cfads[t] / RA.ds[t] : 0));
    RA.a_dscr = vec((t) => (RA.ds[t] > 0 ? 1 : 0) * (RA.dscr[t] < cov ? 1 : 0));

    /* Valorisation */
    const wacc = z(G.wacc), g = z(G.g), irvm = z(G.irvm);
    const VA = {};
    VA.nopat = vec((t) => CR.XE[t] * (1 - isr));
    VA.fcff = vec((t) => (VA.nopat[t] - CR.RL[t] - CR.TJ[t] + TF.FB[t] + TF.FC[t] + TF.FD[t] + TF.FE[t] + TF.ZC[t]) * f_fc[t]);
    VA.df = vec((t) => 1 / Math.pow(1 + wacc, t));
    VA.pv = vec((t) => VA.fcff[t] * VA.df[t]);
    VA.tv = vec((t) => (wacc > g ? VA.fcff[t] * (1 + g) / (wacc - g) : 0) * f_last[t]);
    VA.pvtv = vec((t) => VA.tv[t] * VA.df[t]);
    VA.ev = sum(VA.pv) + sum(VA.pvtv);
    VA.dn0 = RA.dn[0];
    VA.eqv = VA.ev - VA.dn0;
    VA.tvw = VA.ev === 0 ? 0 : sum(VA.pvtv) / VA.ev;
    VA.irr_p_fl = vec((t) => VA.fcff[t] + VA.tv[t]);
    VA.irr_e_fl = vec((t) => -TF.FK[t] - TF.FN[t] * (1 - irvm) + (VA.tv[t] - RA.dn[t]) * f_last[t]);
    VA.irr_p = tri(VA.irr_p_fl.slice(1));
    VA.irr_e = tri(VA.irr_e_fl.slice(1));

    /* Contrôles */
    const checks = [];
    const absSum = (v, from = 0) => v.slice(from).reduce((s, x) => s + Math.abs(x), 0);
    const chk = (id, libelle, groupe, v, tol = 0.001, from = 0) => {
      const e = absSum(v, from);
      checks.push({ id, libelle, groupe, ecart: e > tol ? e : 0, brut: e });
    };
    chk('c_bal', 'Équilibre du bilan : total actif (BZ) − total passif (DZ)', 'Équilibres', Array.from({ length: N + 1 }, (_, t) => BI.BZ[t] - BI.DZ[t]));
    chk('c_cash', 'Trésorerie : ZH du TFT − (BT − DT) du bilan', 'Équilibres', vec((t) => TF.ZH[t] - (BI.BT[t] - BI.DT[t])), 0.001, 1);
    chk('c_res', 'Résultat : XI du CR − CJ du bilan', 'Équilibres', vec((t) => CR.XI[t] - BI.CJ[t]), 0.001, 1);
    chk('c_rn', 'Résultat calculé − XI du CR', 'Équilibres', vec((t) => rn[t] - CR.XI[t]), 0.001, 1);
    chk('c_cafg', 'CAFG calculée − FA du TFT', 'Équilibres', vec((t) => cafg[t] - TF.FA[t]), 0.001, 1);
    chk('c_hbal', "Balance d'ouverture équilibrée", 'Historique', [hBZ - hDZ]);
    for (const gk of Object.keys(GROUPES)) chk('c_h_' + gk, "Bilan d'ouverture modélisé − dernier bilan réel : " + gk, 'Historique', [BI[gk][0] - histG[gk]]);
    chk('c_unm', 'Lignes de balance avec solde et sans poste', 'Mapping', [unmapped], 0);
    chk('c_badh', 'Lignes de balance avec un poste inconnu', 'Mapping', [badcode], 0);
    const inconnus = lignes.filter((l) => l.code && !CODES_TABLE.has(l.code)).length;
    chk('c_code', 'Codes de poste inconnus dans les onglets de calcul', 'Mapping', [inconnus], 0);
    let cov_ecart = 0;
    for (const c of [...Object.keys(CR_SIGNE), 'FF', 'FG', 'FH', 'FI', 'FJ', 'FK', 'FL', 'FM', 'FN', 'FO', 'FP', 'FQ']) {
      const calc = lignes.filter((l) => l.code === c && l.total).reduce((s, l) => s + sum(l.v), 0);
      const etat = CR_SIGNE[c] ? CR_SIGNE[c] * sum(CR[c]) : ({ FF: -1, FG: -1, FH: -1, FN: -1, FM: -1, FQ: -1 }[c] || 1) * sum(TF[c]);
      cov_ecart += Math.abs(calc - etat);
    }
    chk('c_cov', 'Couverture du mapping des flux', 'Mapping', [cov_ecart]);
    dettes.forEach((d, i) => {
      chk('c_d' + (i + 1) + 'neg', 'Tranche ' + (i + 1) + ' : encours négatif', 'Dettes', d.bal.map((x) => Math.min(0, x)), 0.001, 1);
      chk('c_d' + (i + 1) + 'mat', 'Tranche ' + (i + 1) + ' : encours restant après la dernière échéance', 'Dettes', d.after, 0.001, 1);
    });
    chk('c_dbneg', 'Location-acquisition : encours négatif', 'Dettes', vec((t) => Math.min(0, ln[t]) + Math.min(0, le[t])), 0.001, 1);
    const master = checks.reduce((s, c) => s + c.ecart, 0);
    const alertes = [
      { id: 'a_od', libelle: 'Découvert utilisé (trésorerie nette négative)', n: sum(vec((t) => (dr[t] > 0 ? 1 : 0))) },
      { id: 'a_dscr', libelle: 'DSCR sous le covenant', n: sum(RA.a_dscr) },
      { id: 'a_cp', libelle: 'Capitaux propres inférieurs à la moitié du capital social', n: sum(RA.a_cp) },
      { id: 'a_imf', libelle: 'Impôt minimum appliqué (information)', n: sum(f_imf) },
      { id: 'a_cl', libelle: "Subventions d'investissement : solde négatif", n: sum(vec((t) => (cln[t] < 0 ? 1 : 0))) },
      { id: 'a_dfin', libelle: "Dettes financières restant dues à la fin de l'horizon", n: sum(vec((t) => (BI.DA[t] + BI.DB[t] > 0.001 ? 1 : 0) * f_last[t])) },
      { id: 'a_tv', libelle: 'CMPC inférieur ou égal au taux de croissance à l\'infini', n: (wacc <= g ? 1 : 0) * (wacc > 0 ? 1 : 0) },
    ];
    const nAlertes = alertes.reduce((s, a) => s + a.n, 0);

    /* Indicateurs clés */
    const dscrPos = RA.dscr.slice(1).filter((x, i) => RA.ds[i + 1] > 0);
    const KPI = {
      ca: sum(CR.XB), ebe: sum(CR.XD), marge_ebe: sum(CR.XB) === 0 ? 0 : sum(CR.XD) / sum(CR.XB), rn: sum(CR.XI), cafg: sum(TF.FA),
      capex: -sum(TF.ZC), dn_max: Math.max(...RA.dn.slice(1)), tn_min: Math.min(...TF.ZH.slice(1)),
      dscr_min: dscrPos.length ? Math.min(...dscrPos) : 0, ev: VA.ev, eqv: VA.eqv, irr_p: VA.irr_p, irr_e: VA.irr_e,
    };

    return { R, CR, BI, TF, RA, VA, checks, master, alertes, nAlertes, KPI, lignes, year, sel };
  }

  /* TRI : renvoie null (« n.d. ») sans changement de signe ou sans convergence, comme SIERREUR(TRI()). */
  function tri(flux) {
    const pos = flux.some((x) => x > 1e-12), neg = flux.some((x) => x < -1e-12);
    if (!pos || !neg) return null;
    const van = (r) => flux.reduce((s, f, i) => s + f / Math.pow(1 + r, i), 0);
    const dvan = (r) => flux.reduce((s, f, i) => s - i * f / Math.pow(1 + r, i + 1), 0);
    let r = 0.1;
    for (let it = 0; it < 100; it++) {
      const d = dvan(r);
      if (!isFinite(d) || d === 0) break;
      const nr = r - van(r) / d;
      if (!isFinite(nr) || nr <= -0.9999) break;
      if (Math.abs(nr - r) < 1e-10) return nr;
      r = nr;
    }
    // repli : dichotomie sur [-0,99 ; 10]
    let a = -0.99, b = 10, fa = van(a), fb = van(b);
    if (fa * fb > 0) return null;
    for (let it = 0; it < 200; it++) {
      const m = (a + b) / 2, fm = van(m);
      if (Math.abs(fm) < 1e-9) return m;
      if (fa * fm < 0) { b = m; fb = fm; } else { a = m; fa = fm; }
    }
    return (a + b) / 2;
  }

  /* Jeu de démonstration — données FICTIVES, signalées comme telles dans l'interface. */
  function hypothesesDemo() {
    const H = hypothesesVierges();
    const yrs = Array.from({ length: N }, (_, i) => 2027 + i);
    const ser = (f) => yrs.map(f);
    const at = (o) => yrs.map((y) => (o[y] !== undefined ? o[y] : null));
    H.cadrage = { finalite: 'Démonstration (données fictives)', secteur: 'Négoce et services', pays: 'Pays fictif', devise: 'FCFA',
      horizon_txt: '10 ans, annuel', historique: '1 exercice (balance fictive)', financement: 'Capital, dette bancaire, location-acquisition, subvention',
      scenarios: 'Base, bas, haut', indicateurs: 'TRI, VAN, DSCR', contraintes: 'Aucune' };
    Object.assign(H.temps, { year0: 2027, horizon: 10, cod: 2028, days: 365, infl: ser(() => 0.03), infls: ser(() => 0.04) });
    Object.assign(H.gen, { name: 'Projet de démonstration (fictif)', country: 'Pays fictif', is: 0.25, imf_rate: 0.005, imf_min: 3, loss_years: 5,
      part: 0, irvm: 0.10, taxpay: 0.30, cash_rate: 0.02, od_rate: 0.09, min_cash: 50, wacc: 0.12, g: 0.02 });
    Object.assign(H.sect.act[0], { on: 1, name: 'Produits fabriqués', rev: 'TB', buy: 'RC', vunit: 'unités', price: 1000, cost: 400, dso: 60, dio: 45, dpo: 30,
      vol: ser((y) => (y < 2028 ? null : 900000 * Math.pow(1.05, y - 2028))) });
    Object.assign(H.sect.act[1], { on: 1, name: 'Négoce', rev: 'TA', buy: 'RA', vunit: 'unités', price: 5000, cost: 3500, dso: 30, dio: 60, dpo: 45,
      vol: ser((y) => (y < 2028 ? null : 90000 * Math.pow(1.03, y - 2028))) });
    Object.assign(H.sect.ch.RE, { fix: 10, var: 0.02 }); Object.assign(H.sect.ch.RH, { fix: 20 }); Object.assign(H.sect.ch.RI, { fix: 5, var: 0.01 });
    Object.assign(H.sect.ch.RJ, { fix: 3 });
    Object.assign(H.sect, { wage: 2.0, dpo_ext: 30, dso_soc: 30, hc: ser((y) => (y < 2028 ? 10 : 50)), tg: at({ 2028: 5 }), to: at({ 2030: 4 }), rp: at({ 2031: 6 }) });
    const cp = [['Logiciels', 'AF', 5, { 2027: 200 }], ['Terrain', 'AJ', 0, { 2027: 100 }], ['Bâtiment', 'AK', 20, { 2027: 1500 }],
      ['Équipements', 'AM', 8, { 2027: 800, 2032: 300 }], ['Véhicules', 'AN', 5, { 2028: 100, 2033: 100 }]];
    cp.forEach(([name, post, life, cx], i) => Object.assign(H.sect.comp[i], { name, post, life, capex: at(cx) }));
    H.fin.eq = at({ 2027: 1000 });
    Object.assign(H.fin.dette[0], { rate: 0.08, start: 2027, n: 3 });
    Object.assign(H.fin.dette[1], { name: 'Prêt bancaire', draw: at({ 2027: 1500 }), rate: 0.09, start: 2029, n: 7 });
    Object.assign(H.fin, { l_new: at({ 2028: 200 }), l_post: 'AN', l_life: 5, l_rate: 0.10, l_res: 2, sub_in: at({ 2027: 300 }), sub_k: 3, sub_res: 4,
      div: 0.5, cov_dscr: 1.2 });
    H.hist.bal = [['101', 'Capital social', 'CA', -500], ['111', 'Réserve légale', 'CF', -20], ['121', 'Report à nouveau', 'CH', -15],
      ['131', 'Résultat net', 'CJ', -30], ['141', "Subventions d'équipement", 'CL', -40], ['162', 'Emprunts', 'DA', -300],
      ['172', 'Dettes de crédit-bail', 'DB', -50], ['401', 'Fournisseurs', 'DJ', -80], ['441', 'État, impôt sur les bénéfices', 'DK', -20],
      ['561', 'Crédits de trésorerie', 'DR', -10], ['231', 'Bâtiments', 'AK', 600], ['2831', 'Amortissements des bâtiments', 'AK', -200],
      ['241', 'Matériel', 'AM', 300], ['31', 'Marchandises', 'BB', 50], ['411', 'Clients', 'BI', 120], ['521', 'Banque', 'BS', 195]]
      .map(([acc, lab, post, solde]) => ({ acc, lab, post, solde }));
    Object.assign(H.hist.life, { AK: 15, AM: 5 });
    H.hist.loss0 = 0;
    H.scen.sc.vol = [null, -0.15, 0.10]; H.scen.sc.price = [null, -0.10, null]; H.scen.sc.rate = [null, 0.02, null]; H.scen.sc.capex = [null, null, -0.05];
    return H;
  }

  const api = { N, NA, NK, ND, CH, LIFEP, EXIST, ACTIF, PASSIF, GROUPES, POSTES, CR_SIGNE, LIB_BILAN, B_ACT, B_PAS, CODES_TABLE, CODES_VALIDES,
    hypothesesVierges, hypothesesDemo, calculer, tri };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.M43 = racine.M43 || {};
  racine.M43.moteur = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
