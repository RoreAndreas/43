/* modele43 — interface : outil 01 (construire) et outil 02 (revoir). */
(function () {
  'use strict';
  const { moteur: Mo, gabarit: Gb, revue: Rv, zip: Z } = window.M43;
  const CLE = 'modele43.hypotheses.v1';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ------------------------------------------------------------------ */
  /* Formats                                                              */
  /* ------------------------------------------------------------------ */
  const nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signe = (s) => s.replace('-', '−');
  const fNum = (v) => (v === null || v === undefined || !isFinite(v) ? 'n.d.' : Math.abs(v) < 0.05 ? '–' : signe(nf1.format(v)));
  const fPct = (v) => (v === null || v === undefined || !isFinite(v) ? 'n.d.' : Math.abs(v) < 0.0005 ? '–' : signe(nf1.format(v * 100)) + ' %');
  const fX = (v) => (v === null || v === undefined || !isFinite(v) ? 'n.d.' : Math.abs(v) < 0.005 ? '–' : signe(nf2.format(v)) + 'x');
  const fInt = (v) => signe(nf0.format(v));
  const enSaisie = (v, k) => {
    if (v === null || v === undefined || v === '') return '';
    if (k === 'pct') return String(+(v * 100).toFixed(8)).replace('.', ',');
    if (k === 'num' || k === 'int' || k === 'x') return String(+(+v).toFixed(8)).replace('.', ',');
    return String(v);
  };
  const lireSaisie = (s, k) => {
    if (k === 'txt' || k === 'sel') return s;
    const t = String(s).trim().replace(/[\s  ]/g, '').replace(',', '.').replace('−', '-').replace(/%$/, '');
    if (t === '') return null;
    const v = Number(t);
    if (!isFinite(v)) return undefined;
    return k === 'pct' ? v / 100 : k === 'int' ? Math.round(v) : v;
  };

  /* ------------------------------------------------------------------ */
  /* État                                                                 */
  /* ------------------------------------------------------------------ */
  function fusion(base, x) {
    if (Array.isArray(base)) return Array.isArray(x) ? (base.length && typeof base[0] === 'object' && base[0] !== null && !Array.isArray(base[0]) ? base.map((b, i) => fusion(b, x[i])) : (x.length ? x : base)) : base;
    if (base && typeof base === 'object') {
      const o = {};
      for (const k of Object.keys(base)) o[k] = x && k in x ? fusion(base[k], x[k]) : base[k];
      if (x && typeof x === 'object') for (const k of Object.keys(x)) if (!(k in o)) o[k] = x[k];
      return o;
    }
    return x === undefined ? base : x;
  }
  function charger() {
    try {
      const s = localStorage.getItem(CLE);
      if (s) { const x = JSON.parse(s); const h = fusion(Mo.hypothesesVierges(), x); h.hist.bal = x.hist && x.hist.bal ? x.hist.bal : []; return h; }
    } catch (e) { /* stockage indisponible */ }
    return Mo.hypothesesVierges();
  }
  let H = charger();
  let R = Mo.calculer(H);
  const UI = { outil: 'construire', vueC: 'projet', det: new Set(), vueR: 'depot', famille: 'secteur', etat: 'CR', filtre: { axe: '', sev: '', statut: '', q: '' }, ouverts: new Set(), qa: { prio: '', theme: '', feuille: '', q: '', fermes: false }, sel: null };
  let sauver = null;
  function persister() {
    clearTimeout(sauver);
    sauver = setTimeout(() => { try { localStorage.setItem(CLE, JSON.stringify(H)); } catch (e) { /* plein ou privé */ } }, 300);
  }
  const lirePath = (p) => p.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), H);
  function ecrirePath(p, v) {
    const ks = p.split('.');
    let o = H;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = v;
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }
  // Dans un cadre isolé (aperçu hébergé), les téléchargements passent par la plateforme.
  let capTelech = null;
  try { if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then((d) => { capTelech = d; }).catch(() => {}); } catch (e) { /* hors plateforme */ }
  async function telecharger(octets, nom, type) {
    if (capTelech) {
      try { await capTelech.save({ filename: nom, data: new Blob([octets], { type }) }); return true; }
      catch (err) { toast(err && err.code === 'declined' ? 'Téléchargement annulé.' : 'Téléchargement impossible ici (' + ((err && (err.code || err.message)) || 'erreur') + ').'); return false; }
    }
    const url = URL.createObjectURL(new Blob([octets], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  }

  /* Boîte de dialogue intégrée (confirm et prompt sont bloqués dans un cadre isolé). */
  function demander(message, o = {}) {
    return new Promise((ok) => {
      const fond = document.createElement('div');
      fond.className = 'dialogue';
      fond.innerHTML = '<div class="dialogue-boite" role="dialog" aria-modal="true"><p>' + esc(message) + '</p>' +
        (o.valeur !== undefined ? '<input type="text" inputmode="decimal" class="dialogue-champ" value="' + esc(o.valeur) + '">' : '') +
        (o.champs ? o.champs.map(([l, v]) => '<label class="field"><span class="field-label">' + esc(l) + '</span><input type="text" inputmode="decimal" class="dialogue-champ" value="' + esc(v) + '"></label>').join('') : '') +
        '<div class="boutons"><button type="button" class="bouton" data-r="non">Annuler</button><button type="button" class="bouton is-plein" data-r="oui">' + esc(o.ok || 'Confirmer') + '</button></div></div>';
      document.body.appendChild(fond);
      const champs = [...fond.querySelectorAll('.dialogue-champ')];
      const champ = champs[0];
      const fin = (r) => {
        fond.remove(); document.removeEventListener('keydown', clavier, true);
        ok(r ? (o.champs ? champs.map((c) => c.value) : champ ? champ.value : true) : (champ ? null : false));
      };
      const clavier = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fin(false); } else if (e.key === 'Enter') { e.preventDefault(); fin(true); } };
      document.addEventListener('keydown', clavier, true);
      fond.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) fin(b.dataset.r === 'oui'); else if (e.target === fond) fin(false); });
      (champ || fond.querySelector('[data-r="oui"]')).focus();
      if (champ) champ.select();
    });
  }
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  /* ------------------------------------------------------------------ */
  /* Composants de saisie                                                 */
  /* ------------------------------------------------------------------ */
  function champ(p, label, o = {}) {
    const k = o.k || 'num';
    const v = lirePath(p);
    const unite = o.unit ? '<span class="unite">' + esc(o.unit) + '</span>' : '';
    let input;
    if (k === 'sel') {
      input = '<select data-p="' + p + '" data-k="sel">' + o.options.map(([val, lab]) => '<option value="' + esc(val) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(lab) + '</option>').join('') + '</select>';
    } else if (k === 'txt') {
      input = '<input type="text" data-p="' + p + '" data-k="txt" value="' + esc(v) + '" placeholder="' + esc(o.ph || '') + '">';
    } else if (k === 'zone') {
      return '<label class="field' + (o.cls ? ' ' + o.cls : '') + '"><span class="field-label">' + esc(label) + '</span><textarea class="zone" data-p="' + p + '" data-k="txt" rows="' + (o.rows || 2) + '" placeholder="' + esc(o.ph || '') + '">' + esc(v) + '</textarea>' + (o.hint ? '<span class="field-hint">' + o.hint + '</span>' : '') + '</label>';
    } else {
      input = '<input type="text" inputmode="decimal" class="num' + (o.unit ? ' a-unite' : '') + '" data-p="' + p + '" data-k="' + k + '" value="' + esc(enSaisie(v, k)) + '" placeholder="' + esc(o.ph || '') + '">' + unite;
    }
    const vide = o.requis && (v === null || v === '' || v === undefined);
    return '<label class="field' + (vide ? ' is-vide' : '') + (o.cls ? ' ' + o.cls : '') + '"><span class="field-label">' + esc(label) + '</span><span class="saisie">' + input + '</span>' +
      (o.hint ? '<span class="field-hint' + (o.hintAccent ? ' is-accent' : '') + '">' + o.hint + '</span>' : '') + '</label>';
  }
  function serie(p, label, o = {}) {
    const k = o.k || 'num';
    const arr = lirePath(p) || [];
    const y0 = +H.temps.year0 || 0, hz = +H.temps.horizon || 0;
    let g = '';
    for (let i = 0; i < Mo.N; i++) g += '<span class="an">' + (y0 + i) + '</span>';
    for (let i = 0; i < Mo.N; i++) g += '<input type="text" inputmode="decimal" class="' + (i >= hz ? 'hors' : '') + '" data-p="' + p + '" data-i="' + i + '" data-k="' + k + '" value="' + esc(enSaisie(arr[i], k)) + '" aria-label="' + esc(label) + ' ' + (y0 + i) + '">';
    return '<div class="serie"><div class="serie-tete"><span class="field-label">' + esc(label) + (o.unit ? ' <span class="mono" style="color:var(--muted)">· ' + esc(o.unit) + '</span>' : '') + '</span>' +
      '<span class="serie-outils"><button type="button" class="mini" data-action="recopier" data-p="' + p + '" title="Recopier la première valeur saisie vers la droite">recopier →</button>' +
      '<button type="button" class="mini" data-action="croissance" data-p="' + p + '" data-k="' + k + '" title="Prolonger la première valeur avec un taux de croissance annuel">+ % / an</button>' +
      '<button type="button" class="mini" data-action="effacer" data-p="' + p + '" title="Vider la série">effacer</button>' + (o.outil || '') + '</span></div>' +
      '<div class="serie-grille">' + g + '</div>' + (o.hint ? '<span class="field-hint">' + o.hint + '</span>' : '') + '</div>';
  }
  const carte = (titre, corps, o = {}) => '<section class="card-block' + (o.off ? ' bloc-off' : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '><div class="block-head"><h2>' + titre + '</h2>' + (o.tete || '') + '</div>' + corps + '</section>';
  const OUI_NON = [[1, 'Oui'], [0, 'Non']];
  const POSTES_IMMO = ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS'].map((c) => [c, c + ' · ' + Mo.LIB_BILAN[c]]);
  const POSTES_BILAN = [...Mo.ACTIF, ...Mo.PASSIF].map((c) => [c, c + ' · ' + Mo.LIB_BILAN[c]]);
  /** Bloc repliable : les options avancées restent à portée sans encombrer l'écran. */
  const plus = (id, titre, corps, sous) => '<details class="plus" data-d="' + id + '"' + (UI.det.has(id) ? ' open' : '') + '><summary><span>' + titre + '</span>' +
    (sous ? '<small>' + sous + '</small>' : '') + '</summary><div class="plus-corps">' + corps + '</div></details>';
  const U = () => esc(H.gen.unit || 'M FCFA');

  /* ------------------------------------------------------------------ */
  /* Modèles sectoriels : ils fixent la structure, jamais les montants    */
  /* ------------------------------------------------------------------ */
  const MODELES = {
    generique: {
      nom: 'Générique', desc: 'Toute activité : services, production ou commerce, structure libre.',
      secteur: 'Générique : activité et inducteurs à préciser',
      act: [{ name: 'Activité principale', vunit: 'unités', rev: 'TC', buy: 'RC' }],
      comp: [],
      kpi: ['ca', 'marge_ebe', 'rn', 'tn_min', 'dscr_min', 'ev'],
    },
    distribution: {
      nom: 'Distribution', desc: 'Négoce, gros ou détail : volumes × prix, marge commerciale, stocks.',
      secteur: 'Distribution : marchandises revendues en l\'état ; inducteurs volumes vendus × prix, marge commerciale, rotation des stocks',
      act: [{ name: 'Ventes de marchandises', vunit: 'unités vendues', rev: 'TA', buy: 'RA' }],
      comp: [{ name: 'Aménagement des points de vente', post: 'AL' }, { name: 'Mobilier et matériel de magasin', post: 'AM' },
        { name: 'Véhicules de livraison', post: 'AN' }, { name: 'Logiciels de gestion', post: 'AF' }],
      kpi: ['ca', 'marge_com', 'marge_ebe', 'bfr_j', 'tn_min', 'rn'],
    },
    energie: {
      nom: 'Énergie', desc: 'Production d\'électricité : MWh vendus × tarif, investissement lourd financé par dette.',
      secteur: 'Énergie : production et vente d\'électricité ; inducteurs puissance installée × facteur de charge × tarif, service de la dette',
      act: [{ name: 'Vente d\'électricité', vunit: 'MWh', rev: 'TB', buy: 'RE' }],
      comp: [{ name: 'Études et développement', post: 'AE' }, { name: 'Terrain', post: 'AJ' }, { name: 'Génie civil et ouvrages', post: 'AK' },
        { name: 'Équipements de production', post: 'AM' }],
      kpi: ['ca', 'marge_ebe', 'dscr_min', 'dn_ebe_max', 'irr_p', 'irr_e'],
      assistant: 'energie',
    },
    industrie: {
      nom: 'Industrie', desc: 'Transformation : matières premières, capacité de production, valeur ajoutée.',
      secteur: 'Industrie : transformation de matières premières ; inducteurs capacité × taux d\'utilisation, coût matière, valeur ajoutée',
      act: [{ name: 'Produits fabriqués', vunit: 'tonnes', rev: 'TB', buy: 'RC' }],
      comp: [{ name: 'Terrain', post: 'AJ' }, { name: 'Bâtiments industriels', post: 'AK' }, { name: 'Machines et équipements', post: 'AM' },
        { name: 'Matériel de transport', post: 'AN' }, { name: 'Logiciels', post: 'AF' }],
      kpi: ['ca', 'm_va', 'marge_ebe', 'capex', 'tn_min', 'rn'],
      assistant: 'capacite',
    },
  };
  const modele = () => MODELES[H.modele] || MODELES.generique;
  const aDesMontants = (arr) => (arr || []).some((x) => x !== null && x !== '' && +x !== 0);
  function appliquerModele(k) {
    const M = MODELES[k], ancien = modele();
    H.modele = k;
    if (!H.cadrage.secteur || H.cadrage.secteur === ancien.secteur) H.cadrage.secteur = M.secteur;
    H.sect.act.forEach((A, i) => {
      const a = M.act[i];
      if (a) Object.assign(A, { on: 1 }, a);
      else if (!A.price && !A.cost && !aDesMontants(A.vol)) A.on = 0;     // une activité chiffrée reste active
    });
    const nomsModeles = new Set(Object.values(MODELES).flatMap((m) => m.comp.map((c) => c.name)));
    H.sect.comp.forEach((K, i) => {
      const c = M.comp[i];
      if (c) Object.assign(K, c, { _vis: 1 });
      else if (!aDesMontants(K.capex) && !K.life && (!K.name || nomsModeles.has(K.name))) { K.name = ''; K._vis = 0; }
    });
  }

  /* Indicateurs du panneau de droite, choisis par le modèle sectoriel. */
  const actives = (arr) => arr.slice(1, 1 + (+H.temps.horizon || 0));
  const somme = (arr) => actives(arr).reduce((s, x) => s + x, 0);
  const KPIS = {
    ca: ['Chiffre d\'affaires cumulé', () => fNum(R.KPI.ca)],
    marge_ebe: ['Marge d\'EBE moyenne', () => fPct(R.KPI.marge_ebe)],
    rn: ['Résultat net cumulé', () => fNum(R.KPI.rn), () => R.KPI.rn < 0],
    tn_min: ['Trésorerie nette minimale', () => fNum(R.KPI.tn_min), () => R.KPI.tn_min < 0],
    dscr_min: ['DSCR minimum', () => fX(R.KPI.dscr_min), () => R.KPI.dscr_min && H.fin.cov_dscr && R.KPI.dscr_min < H.fin.cov_dscr],
    ev: ['Valeur d\'entreprise', () => fNum(R.KPI.ev)],
    irr_p: ['TRI projet', () => (R.KPI.irr_p === null ? 'n.d.' : fPct(R.KPI.irr_p))],
    irr_e: ['TRI actionnaire', () => (R.KPI.irr_e === null ? 'n.d.' : fPct(R.KPI.irr_e))],
    capex: ['Investissements cumulés', () => fNum(R.KPI.capex)],
    marge_com: ['Marge commerciale / ventes', () => { const ta = somme(R.CR.TA); return ta ? fPct(somme(R.CR.XA) / ta) : 'n.d.'; }],
    m_va: ['Valeur ajoutée / CA', () => { const xb = somme(R.CR.XB); return xb ? fPct(somme(R.CR.XC) / xb) : 'n.d.'; }],
    bfr_j: ['BFR moyen en jours de CA', () => {
      const v = actives(R.RA.bfr_j).filter((x, i) => actives(R.CR.XB)[i] > 0);
      return v.length ? fInt(v.reduce((s, x) => s + x, 0) / v.length) + ' j' : 'n.d.';
    }],
    dn_ebe_max: ['Dette nette / EBE maximale', () => { const v = actives(R.RA.dn_ebe); return v.length ? fX(Math.max(...v)) : 'n.d.'; }],
  };

  /* ------------------------------------------------------------------ */
  /* Outil 01 : cinq étapes, puis les résultats                           */
  /* ------------------------------------------------------------------ */
  const VUES_C = [['projet', '1 · Projet'], ['activite', '2 · Activité'], ['invest', '3 · Investissements'], ['financement', '4 · Financement'],
    ['ouverture', '5 · Bilan de départ'], ['resultats', 'Résultats']];
  const navPas = () => {
    const i = VUES_C.findIndex(([k]) => k === UI.vueC);
    const prec = VUES_C[i - 1], suiv = VUES_C[i + 1];
    return '<div class="pas-nav">' + (prec ? '<button type="button" class="bouton" data-aller="' + prec[0] + '">← ' + prec[1].replace(/^\d · /, '') + '</button>' : '<span></span>') +
      (suiv ? '<button type="button" class="bouton is-plein" data-aller="' + suiv[0] + '">' + (suiv[0] === 'resultats' ? 'Voir les résultats' : 'Suivant : ' + suiv[1].replace(/^\d · /, '')) + ' →</button>' : '') + '</div>';
  };
  const FINALITES_C = ['Pilotage interne et budget', 'Dossier bancaire (prêteur)', 'Levée de fonds (investisseur)', 'Évaluation', 'Étude de faisabilité'];

  const V = {};
  const intro = (t) => '<p class="intro-pas">' + t + '</p>';
  const estVierge = () => !H._demo && !H.gen.name && !H.sect.act.some((A) => A.price || aDesMontants(A.vol)) && !H.sect.comp.some((K) => aDesMontants(K.capex));
  const depart = () => (!UI.departVu && estVierge() ? '<section class="depart"><div><span class="eyebrow">Pour commencer</span><p>Trois façons de démarrer. Rien n\'est envoyé : tout reste dans ce navigateur.</p></div><div class="depart-choix">' +
    '<button type="button" class="depart-btn is-plein" data-depart="zero"><b>Nouveau modèle</b><span>Je saisis mes hypothèses, étape par étape.</span></button>' +
    '<button type="button" class="depart-btn" data-depart="demo"><b>Voir un exemple</b><span>Un modèle complet aux données fictives, pour découvrir l\'outil.</span></button>' +
    '<label class="depart-btn"><b>Reprendre une sauvegarde</b><span>Fichier .json enregistré avec « Sauvegarder ».</span><input type="file" accept=".json,application/json" data-action="chargerJson"></label></div></section>' : '');
  V.projet = () => {
    const c = 'cadrage.';
    const cartes = Object.entries(MODELES).map(([k, m]) => '<button type="button" class="modele' + ((H.modele || 'generique') === k ? ' is-active' : '') + '" data-modele="' + k + '"><b>' + m.nom + '</b><span>' + m.desc + '</span></button>').join('');
    const unites = [['M ' + (H.gen.cur || 'FCFA'), 1e6], ['k ' + (H.gen.cur || 'FCFA'), 1e3], [H.gen.cur || 'FCFA', 1]];
    const fin = FINALITES_C.includes(H.cadrage.finalite) || !H.cadrage.finalite ? FINALITES_C : [H.cadrage.finalite, ...FINALITES_C];
    const vides = ['is', 'imf_rate', 'loss_years', 'taxpay'].filter((k) => H.gen[k] === null || H.gen[k] === '').length;
    return depart() + intro('Choisissez le secteur, nommez le projet, puis renseignez le calendrier et les impôts du pays. Le reste est facultatif.') +
      (H._demo ? '<div class="bandeau">Jeu de démonstration chargé : <b>toutes les données sont fictives</b>. Videz le modèle avant de saisir un cas réel.</div>' : '') +
      carte('Modèle sectoriel', '<div class="modeles">' + cartes + '</div><p class="note">Le modèle choisi pré-remplit la <strong>structure</strong> : activités, postes SYSCOHADA, composants d\'investissement, indicateurs suivis et aide à la saisie des volumes. Il ne propose aucun montant. Vous pouvez en changer à tout moment : les montants saisis sont conservés.</p>') +
      carte('Projet', '<div class="grid-3">' + champ('gen.name', 'Nom du projet ou de l\'entité', { k: 'txt' }) + champ('gen.country', 'Pays', { k: 'txt', ph: 'Pays de l\'espace OHADA' }) +
        champ('cadrage.finalite', 'Usage du modèle', { k: 'sel', options: [['', '—'], ...fin.map((f) => [f, f])] }) +
        champ('gen.cur', 'Devise', { k: 'txt' }) +
        '<label class="field"><span class="field-label">Unité des montants</span><span class="saisie"><select data-p="_unite" data-k="sel">' + unites.map(([u, f]) => '<option value="' + f + '"' + (+H.gen.factor === f ? ' selected' : '') + '>' + esc(u) + '</option>').join('') + '</select></span></label>' +
        '<span></span>' +
        champ('temps.year0', 'Premier exercice prévisionnel', { k: 'int' }) + champ('temps.horizon', 'Nombre d\'exercices (10 au plus)', { k: 'int' }) +
        champ('temps.cod', 'Début d\'exploitation', { k: 'int', hint: 'Mise en service : pas de ventes avant.' }) + '</div>') +
      carte('Fiscalité du pays', (vides ? '<div class="bandeau">Aucun taux n\'est proposé par défaut : saisissez-les et sourcez-les (Code général des impôts, loi de finances).</div>' : '') +
        '<div class="grid-4">' + champ('gen.is', 'Impôt sur les sociétés', { k: 'pct', unit: '%', requis: true }) +
        champ('gen.imf_rate', 'Impôt minimum (% du CA)', { k: 'pct', unit: '%', requis: true, hint: '0 si aucun.' }) +
        champ('gen.loss_years', 'Report des déficits', { k: 'int', unit: 'ans', requis: true, hint: '0 = illimité.' }) +
        champ('gen.taxpay', 'Impôt payé l\'année suivante', { k: 'pct', unit: '%', requis: true }) + '</div>') +
      plus('p-avances', 'Paramètres avancés', serie('temps.infl', 'Inflation générale', { k: 'pct', unit: '%' }) + serie('temps.infls', 'Indexation des salaires', { k: 'pct', unit: '%' }) +
        '<div class="grid-4">' + champ('temps.days', 'Jours par exercice', { k: 'int' }) + champ('gen.imf_min', 'Impôt minimum : plancher', { unit: U() }) +
        champ('gen.part', 'Participation des travailleurs', { k: 'pct', unit: '%' }) +
        champ('gen.system', 'Système comptable', { k: 'sel', options: [['Système normal', 'Système normal'], ['Système minimal de trésorerie', 'SMT']] }) +
        champ('gen.rl_rate', 'Dotation à la réserve légale', { k: 'pct', unit: '%' }) + champ('gen.rl_cap', 'Plafond de la réserve légale', { k: 'pct', unit: '% cap.' }) +
        champ('gen.cp_alert', 'Alerte capitaux propres / capital', { k: 'pct', unit: '%' }) + '</div>' +
        serie('gen.reint', 'Réintégrations (+) ou déductions (−) fiscales', { unit: U() }), 'inflation, impôt minimum plancher, réserve légale…') +
      plus('p-cadrage', 'Cadrage détaillé', '<p class="note">Les questions de cadrage du prompt maître fixent le périmètre avant de modéliser. Elles n\'entrent pas dans le calcul : elles sont écrites dans l\'onglet Journal de l\'Excel exporté pour que tout lecteur sache pour quoi et avec quoi le modèle a été construit. L\'usage et le secteur sont déjà renseignés par vos choix ci-dessus.</p><div class="grid-2">' +
        champ(c + 'secteur', 'Secteur et inducteurs d\'activité', { k: 'zone' }) + champ(c + 'pays', 'Pays (fiscalité, TVA)', { k: 'zone' }) +
        champ(c + 'devise', 'Devise et flux en devises', { k: 'zone', ph: 'FCFA ; écarts de conversion ?' }) + champ(c + 'horizon_txt', 'Horizon et périodicité', { k: 'zone' }) +
        champ(c + 'historique', 'Historique disponible', { k: 'zone', ph: 'Balance, états financiers' }) + champ(c + 'financement', 'Structure de financement', { k: 'zone' }) +
        champ(c + 'scenarios', 'Scénarios et sensibilités', { k: 'zone' }) + champ(c + 'indicateurs', 'Indicateurs attendus', { k: 'zone', ph: 'TRI, VAN, DSCR…' }) +
        champ(c + 'contraintes', 'Usage et contraintes', { k: 'zone', ph: 'Utilisateurs, version d\'Excel, confidentialité' }) + '</div>', 'facultatif, écrit dans le Journal') + navPas();
  };

  V.activite = () => {
    const M = modele();
    const nOn = H.sect.act.filter((A) => +A.on).length;
    let s = intro('Ce que vous vendez : volumes, prix et coûts unitaires, puis les charges fixes et le personnel. Un champ vide compte pour zéro.');
    H.sect.act.forEach((A, i) => {
      if (!+A.on) return;
      const p = 'sect.act.' + i + '.';
      const assist = M.assistant === 'energie' ? '<button type="button" class="mini is-accent" data-action="assistant" data-i="' + i + '">assistant · puissance × facteur de charge</button>'
        : M.assistant === 'capacite' ? '<button type="button" class="mini is-accent" data-action="assistant" data-i="' + i + '">assistant · capacité × taux d\'utilisation</button>' : '';
      s += carte('Activité ' + (i + 1) + (A.name ? ' · ' + esc(A.name) : ''),
        '<div class="grid-3">' + champ(p + 'name', 'Libellé', { k: 'txt' }) + champ(p + 'vunit', 'Unité de volume', { k: 'txt', ph: 'unités, tonnes, MWh…' }) + '<span></span>' +
        champ(p + 'price', 'Prix de vente unitaire HT', { unit: H.gen.cur || 'FCFA', hint: 'Aux conditions de ' + (H.temps.year0 || 'l\'année de base') + ', indexé ensuite.' }) +
        champ(p + 'cost', 'Coût d\'achat unitaire HT', { unit: H.gen.cur || 'FCFA', hint: M.assistant === 'energie' ? 'Combustible par MWh ; 0 pour le solaire, l\'éolien ou l\'hydraulique.' : '' }) + '<span></span>' +
        champ(p + 'dso', 'Délai clients', { k: 'int', unit: 'jours' }) + champ(p + 'dio', 'Stock', { k: 'int', unit: 'jours' }) + champ(p + 'dpo', 'Délai fournisseurs', { k: 'int', unit: 'jours' }) + '</div>' +
        serie(p + 'vol', 'Volumes vendus', { unit: A.vunit || 'unités', outil: assist }) +
        plus('act-' + i, 'Postes SYSCOHADA et indexation', '<div class="grid-4">' +
          champ(p + 'rev', 'Poste de produit', { k: 'sel', options: [['TA', 'TA · Ventes de marchandises'], ['TB', 'TB · Ventes de produits fabriqués'], ['TC', 'TC · Travaux, services vendus'], ['TD', 'TD · Produits accessoires']] }) +
          champ(p + 'buy', 'Poste d\'achat', { k: 'sel', options: [['RA', 'RA · Marchandises'], ['RC', 'RC · Matières premières'], ['RE', 'RE · Autres achats (combustibles…)']] }) +
          champ(p + 'pidx', 'Prix indexé sur l\'inflation', { k: 'sel', options: OUI_NON }) + champ(p + 'cidx', 'Coût indexé sur l\'inflation', { k: 'sel', options: OUI_NON }) + '</div>',
          A.rev + ' · ' + A.buy),
        { tete: nOn > 1 ? '<button type="button" class="mini" data-action="retirerAct" data-i="' + i + '">retirer</button>' : '' });
    });
    if (nOn < Mo.NA) s += '<button type="button" class="ajout" data-action="ajoutAct">+ Ajouter une activité</button>';
    const CHL = { RE: 'Autres achats', RG: 'Transports', RH: 'Services extérieurs', RI: 'Impôts et taxes', RJ: 'Autres charges' };
    s += carte('Charges de structure et personnel', '<div class="tableau-cadre"><table class="etat saisie-tab"><thead><tr><th class="g">Poste</th><th>Montant fixe · ' + U() + '</th><th>Part variable · % du CA</th></tr></thead><tbody>' +
      Mo.CH.map((c) => '<tr><td class="lib"><span class="code">' + c + '</span> ' + CHL[c] + '</td><td style="width:170px"><input class="num" data-p="sect.ch.' + c + '.fix" data-k="num" value="' + esc(enSaisie(H.sect.ch[c].fix, 'num')) + '" placeholder="0"></td>' +
        '<td style="width:170px"><input class="num" data-p="sect.ch.' + c + '.var" data-k="pct" value="' + esc(enSaisie(H.sect.ch[c].var, 'pct')) + '" placeholder="0"></td></tr>').join('') +
      '</tbody></table></div><p class="note">Montants fixes aux conditions de ' + (H.temps.year0 || 'l\'année de base') + ', indexés sur l\'inflation.</p>' +
      serie('sect.hc', 'Effectif moyen (RK)', { unit: 'personnes' }) +
      '<div class="grid-3">' + champ('sect.wage', 'Coût annuel chargé par personne', { unit: U() }) + '</div>');
    s += plus('act-autres', 'Autres produits, opérations HAO et délais hors activités',
      serie('sect.tg', 'TG · Subventions d\'exploitation', { unit: U() }) + serie('sect.th', 'TH · Autres produits', { unit: U() }) +
      serie('sect.to', 'TO · Autres produits HAO encaissables', { unit: U(), hint: 'Hors cessions d\'immobilisations.' }) + serie('sect.rp', 'RP · Autres charges HAO décaissables', { unit: U() }) +
      '<div class="grid-3">' + champ('sect.dpo_ext', 'Délai fournisseurs sur charges externes', { k: 'int', unit: 'jours' }) +
      champ('sect.dso_soc', 'Délai de paiement du personnel', { k: 'int', unit: 'jours' }) + '</div>', 'subventions d\'exploitation, HAO, délais');
    return s + navPas();
  };

  const compVisible = (K) => !!(K._vis || K.name || K.life || aDesMontants(K.capex));
  V.invest = () => {
    let s = intro('Ce que vous achetez pour exploiter : une ligne par type d\'actif (bâtiment, équipement, véhicule…), avec son montant par année.') + '<p class="note">Un composant par durée d\'utilité (approche par composants du SYSCOHADA révisé). Investissements en montants courants ; amortissement linéaire, en année pleine l\'année d\'entrée.</p>';
    let n = 0;
    H.sect.comp.forEach((K, i) => {
      if (!compVisible(K)) return;
      n++;
      const p = 'sect.comp.' + i + '.';
      s += carte('Composant ' + (i + 1) + (K.name ? ' · ' + esc(K.name) : ''),
        '<div class="grid-3">' + champ(p + 'name', 'Libellé', { k: 'txt' }) + champ(p + 'post', 'Poste du bilan', { k: 'sel', options: POSTES_IMMO }) +
        champ(p + 'life', 'Durée d\'amortissement', { k: 'int', unit: 'ans', hint: '0 = non amortissable (terrain).' }) + '</div>' +
        serie(p + 'capex', 'Investissements HT', { unit: H.gen.unit }),
        { tete: '<button type="button" class="mini" data-action="retirerComp" data-i="' + i + '">retirer</button>' });
    });
    if (!n) s += '<div class="bandeau is-accent">Aucun composant. Ajoutez-en un par catégorie d\'actif (bâtiments, équipements, véhicules…).</div>';
    if (n < Mo.NK) s += '<button type="button" class="ajout" data-action="ajoutComp">+ Ajouter un composant</button>';
    return s + navPas();
  };

  const detteVisible = (D, i) => i === 0 || !!(D._vis || aDesMontants(D.draw) || D.rate || D.n || (D.name && D.name.trim()));
  V.financement = () => {
    let s = intro('Comment le projet est financé : apports des actionnaires, emprunts et subventions.') + carte('Capital', serie('fin.eq', 'Apports en capital en numéraire', { unit: H.gen.unit }));
    let n = 0;
    H.fin.dette.forEach((D, i) => {
      if (!detteVisible(D, i)) return;
      n++;
      const p = 'fin.dette.' + i + '.';
      s += carte('Emprunt ' + (i + 1) + (D.name ? ' · ' + esc(D.name) : ''),
        (i === 0 ? '<p class="note">L\'emprunt 1 reprend aussi l\'encours de dette du bilan d\'ouverture, s\'il y en a un.</p>' : '') +
        '<div class="grid-4">' + champ(p + 'name', 'Libellé', { k: 'txt' }) + champ(p + 'rate', 'Taux d\'intérêt', { k: 'pct', unit: '%' }) +
        champ(p + 'start', '1er remboursement', { k: 'int', hint: 'Exercice.' }) + champ(p + 'n', 'Nombre d\'échéances', { k: 'int', hint: 'Annuelles, amortissement constant.' }) + '</div>' +
        serie(p + 'draw', 'Tirages', { unit: H.gen.unit }),
        { tete: i > 0 ? '<button type="button" class="mini" data-action="retirerDette" data-i="' + i + '">retirer</button>' : '' });
    });
    if (n < H.fin.dette.length) s += '<button type="button" class="ajout" data-action="ajoutDette">+ Ajouter un emprunt</button>';
    s += carte('Dividendes, trésorerie et valorisation', '<div class="grid-3">' + champ('fin.div', 'Taux de distribution du bénéfice', { k: 'pct', unit: '%' }) +
      champ('gen.min_cash', 'Trésorerie minimale avant dividendes', { unit: U() }) + champ('fin.cov_dscr', 'Covenant : DSCR minimum', { k: 'x', unit: 'x' }) +
      champ('gen.wacc', 'CMPC (taux d\'actualisation)', { k: 'pct', unit: '%' }) + champ('gen.g', 'Croissance à l\'infini', { k: 'pct', unit: '%' }) +
      champ('gen.irvm', 'Retenue sur dividendes (IRVM)', { k: 'pct', unit: '%' }) + '</div>');
    s += plus('fin-autres', 'Crédit-bail, subventions d\'investissement, taux de trésorerie',
      '<p class="note">Location-acquisition (crédit-bail) : bien à l\'actif, dette en DB, remboursements en FQ.</p>' +
      serie('fin.l_new', 'Nouveaux contrats : valeur d\'entrée', { unit: H.gen.unit }) +
      '<div class="grid-4">' + champ('fin.l_post', 'Poste du bilan', { k: 'sel', options: POSTES_IMMO.filter(([c]) => ['AJ', 'AK', 'AL', 'AM', 'AN'].includes(c)) }) +
      champ('fin.l_life', 'Durée des contrats', { k: 'int', unit: 'ans' }) + champ('fin.l_rate', 'Taux implicite', { k: 'pct', unit: '%' }) +
      champ('fin.l_res', 'Durée résiduelle (ouverture)', { k: 'int', unit: 'ans' }) + '</div>' +
      serie('fin.sub_in', 'Subventions d\'investissement reçues', { unit: H.gen.unit }) +
      '<div class="grid-4">' + champ('fin.sub_k', 'Composant financé', { k: 'sel', options: H.sect.comp.map((K, i) => [i + 1, (i + 1) + ' · ' + (K.name || K.post)]) }) +
      champ('fin.sub_res', 'Reprise de la subvention d\'ouverture sur', { k: 'int', unit: 'ans' }) +
      champ('gen.cash_rate', 'Rémunération de la trésorerie', { k: 'pct', unit: '%' }) + champ('gen.od_rate', 'Taux du découvert', { k: 'pct', unit: '%' }) + '</div>',
      'location-acquisition, subventions, intérêts de trésorerie');
    return s + navPas();
  };

  const RACINES = [['101', 'CA'], ['102', 'CA'], ['103', 'CA'], ['104', 'CA'], ['109', 'CB'], ['105', 'CD'], ['106', 'CE'], ['111', 'CF'], ['112', 'CF'], ['113', 'CF'], ['118', 'CG'],
    ['12', 'CH'], ['13', 'CJ'], ['14', 'CL'], ['15', 'CM'], ['16', 'DA'], ['18', 'DA'], ['17', 'DB'], ['19', 'DC'], ['211', 'AE'], ['212', 'AF'], ['213', 'AF'], ['214', 'AF'],
    ['215', 'AG'], ['216', 'AG'], ['217', 'AH'], ['218', 'AH'], ['219', 'AH'], ['22', 'AJ'], ['231', 'AK'], ['232', 'AK'], ['233', 'AK'], ['234', 'AK'], ['235', 'AL'], ['237', 'AL'],
    ['238', 'AL'], ['245', 'AN'], ['24', 'AM'], ['25', 'AP'], ['26', 'AR'], ['27', 'AS'], ['3', 'BB'], ['409', 'BH'], ['419', 'DI'], ['40', 'DJ'], ['41', 'BI'],
    ['481', 'DH'], ['482', 'DH'], ['485', 'BA'], ['486', 'BA'], ['487', 'BA'], ['488', 'BA'], ['478', 'BU'], ['479', 'DV'], ['491', 'BI'], ['499', 'DN'], ['50', 'BQ'], ['51', 'BR'],
    ['565', 'DQ'], ['561', 'DR'], ['564', 'DR'], ['5', 'BS']];
  function suggererPoste(compte, solde) {
    let c = String(compte || '').trim();
    if (!c) return '';
    if (/^2[89]/.test(c)) c = '2' + c.slice(2);            // amortissements et dépréciations : poste de l'actif
    if (/^39/.test(c)) return 'BB';
    if (/^478/.test(c)) return 'BU';
    if (/^479/.test(c)) return 'DV';
    if (/^5[2-8]/.test(c) && !/^56[145]/.test(c) && (+solde || 0) < 0) return 'DR';
    if (/^4[2-7]/.test(c)) return (+solde || 0) >= 0 ? 'BJ' : (/^4[67]/.test(c) ? 'DM' : 'DK');
    const r = RACINES.filter(([x]) => c.startsWith(x)).sort((a, b) => b[0].length - a[0].length)[0];
    return r ? r[1] : '';
  }

  const modeOuverture = () => H.hist.mode || (H.hist.bal.length ? 'existant' : 'nouveau');
  function tuilesBalance() {
    const r = R.R, e = r.hBZ - r.hDZ;
    return '<div class="tile"><span class="tile-label">Total actif</span><span class="tile-value">' + fNum(r.hBZ) + '</span></div><div class="tile"><span class="tile-label">Total passif</span><span class="tile-value">' + fNum(r.hDZ) + '</span></div>' +
      '<div class="tile"><span class="tile-label">Écart</span><span class="tile-value ' + (Math.abs(e) > 0.001 ? 'is-warn' : 'is-green') + '">' + fNum(e) + '</span></div><div class="tile"><span class="tile-label">Lignes sans poste</span><span class="tile-value ' + (r.unmapped ? 'is-warn' : 'is-green') + '">' + r.unmapped + '</span></div>';
  }
  V.ouverture = () => {
    const m = modeOuverture();
    const choix = '<div class="vues">' + [['nouveau', 'Projet nouveau'], ['existant', 'Entreprise existante']].map(([k, l]) => '<button type="button" data-ouv="' + k + '" class="' + (m === k ? 'is-active' : '') + '">' + l + '</button>').join('') + '</div>';
    if (m === 'nouveau') {
      return carte('Bilan d\'ouverture', choix + '<p class="note">Le modèle part d\'un bilan vide : le capital et les emprunts viennent de l\'étape Financement. Choisissez « Entreprise existante » pour reprendre la balance du dernier exercice clos.</p>') + navPas();
    }
    const bal = H.hist.bal;
    const lignes = bal.map((b, i) => '<tr><td><input data-p="hist.bal.' + i + '.acc" data-k="txt" value="' + esc(b.acc) + '" placeholder="N°"></td>' +
      '<td><input data-p="hist.bal.' + i + '.lab" data-k="txt" value="' + esc(b.lab) + '"></td>' +
      '<td><select data-p="hist.bal.' + i + '.post" data-k="sel"><option value="">—</option>' + POSTES_BILAN.map(([c, l]) => '<option value="' + c + '"' + (b.post === c ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></td>' +
      '<td><input class="num" data-p="hist.bal.' + i + '.solde" data-k="num" value="' + esc(enSaisie(b.solde, 'num')) + '"></td>' +
      '<td><button type="button" class="mini" data-action="supprLigne" data-i="' + i + '" title="Supprimer">×</button></td></tr>').join('');
    return carte('Balance au 31/12 du dernier exercice clos', choix + '<p class="note">Comptes de bilan (classes 1 à 5), résultat en compte 13. Solde : <strong>débiteur +, créditeur −</strong>, en ' + U() + '. Le poste SYSCOHADA est proposé d\'après le numéro de compte ; vérifiez-le.</p>' +
      champ('_coller', 'Coller depuis Excel : compte, libellé, poste (facultatif), solde', { k: 'zone', rows: 3, ph: '101\tCapital social\t\t-500' }) +
      '<div class="boutons"><button type="button" class="bouton is-plein" data-action="coller">Importer les lignes collées</button><button type="button" class="bouton" data-action="ajoutLigne">+ Ajouter une ligne</button>' +
      (bal.length ? '<button type="button" class="bouton is-danger" data-action="viderBalance">Vider la balance</button>' : '') + '</div>' +
      '<div class="tiles" id="tuilesBalance">' + tuilesBalance() + '</div>' +
      (bal.length ? '<div class="tableau-cadre"><table class="etat saisie-tab"><thead><tr><th class="g" style="width:110px">Compte</th><th class="g">Libellé</th><th class="g" style="width:260px">Poste SYSCOHADA</th><th style="width:130px">Solde</th><th style="width:36px"></th></tr></thead><tbody>' + lignes + '</tbody></table></div>' : ''),
    { id: 'carteBalance' }) +
      carte('Contrôle par masse', '<div id="masses">' + tableauMasses() + '</div>') +
      plus('ouv-params', 'Durées résiduelles et déficits reportables', '<div class="grid-4">' + Mo.LIFEP.map((c) => champ('hist.life.' + c, c + ' · ' + Mo.LIB_BILAN[c], { k: 'int', unit: 'ans' })).join('') +
        champ('hist.loss0', 'Déficits fiscaux reportables', { unit: U() }) + '</div>', 'amortissement des immobilisations d\'ouverture') + navPas();
  };
  function tableauMasses() {
    const r = R.R, B = R.BI;
    const L = [['AZ', 'Actif immobilisé'], ['BA', 'Actif circulant HAO'], ['BB', 'Stocks'], ['BG', 'Créances'], ['BT', 'Trésorerie-actif'], ['BU', 'Écart de conversion-Actif'],
      ['CP', 'Capitaux propres'], ['DD', 'Dettes financières'], ['DP', 'Passif circulant'], ['DT', 'Trésorerie-passif'], ['DV', 'Écart de conversion-Passif']];
    return '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Code</th><th class="g">Masse</th><th>Balance</th><th>Modèle (ouverture)</th><th>Écart</th></tr></thead><tbody>' +
      L.map(([c, l]) => { const e = B[c][0] - r.histG[c]; return '<tr><td class="code">' + c + '</td><td class="lib">' + l + '</td><td class="v">' + fNum(r.histG[c]) + '</td><td class="v">' + fNum(B[c][0]) + '</td><td class="' + (Math.abs(e) > 0.001 ? 'ko' : 'ok') + '">' + (Math.abs(e) > 0.001 ? fNum(e) : 'OK') + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
  }

  const vueScenarios = () => {
    const P = [['vol', 'Volumes'], ['price', 'Prix de vente'], ['vcost', 'Coûts d\'achat unitaires'], ['fix', 'Charges de structure et personnel'],
      ['capex', 'Investissements'], ['rate', 'Taux d\'intérêt des emprunts (écart en points)']];
    return '<p class="note">Variations appliquées aux hypothèses de base, en %. Vide = 0. Le scénario affiché se choisit dans le panneau de droite ; l\'Excel exporté garde les trois jeux et le sélecteur.</p>' +
      '<div class="tableau-cadre"><table class="etat saisie-tab"><thead><tr><th class="g">Paramètre</th><th>Base</th><th>Bas</th><th>Haut</th></tr></thead><tbody>' +
      P.map(([k, l]) => '<tr><td class="lib">' + l + '</td>' + [0, 1, 2].map((j) => '<td style="width:120px"><input class="num" data-p="scen.sc.' + k + '.' + j + '" data-k="pct" value="' + esc(enSaisie(H.scen.sc[k][j], 'pct')) + '" placeholder="0"></td>').join('') + '</tr>').join('') +
      '</tbody></table></div>';
  };

  /* ---- États ---- */
  const ANS = () => R.year.slice(1);
  function tableEtat(lignes, o = {}) {
    const ouv = !!o.ouverture;
    const tete = '<tr><th class="g">Réf.</th><th class="g">Libellé</th>' + (ouv ? '<th>Ouv.</th>' : '') + ANS().map((y) => '<th>' + y + '</th>').join('') + (o.total ? '<th>Total</th>' : '') + '</tr>';
    const corps = lignes.map((l) => {
      if (l.sec) return '<tr class="sec"><td></td><td colspan="' + (12 + (ouv ? 1 : 0)) + '">' + esc(l.sec) + '</td></tr>';
      const f = l.f || fNum;
      const vals = l.v;
      const nul = vals.slice(1).every((x) => Math.abs(x) < 1e-9) && (!ouv || Math.abs(vals[0]) < 1e-9);
      const cell = (x, cls = '') => '<td class="v ' + cls + (x < -1e-9 && !l.pasRouge ? ' neg' : '') + '">' + f(x) + '</td>';
      const tot = o.total && !l.pasTotal ? cell(vals.slice(1).reduce((a, b) => a + b, 0)) : (o.total ? '<td></td>' : '');
      return '<tr class="' + (l.st ? 'st' : l.tot ? 'tot' : '') + (nul ? ' nul' : '') + '"><td class="code">' + esc(l.code || '') + '</td><td class="lib">' + esc(l.lib) + '</td>' +
        (ouv ? cell(vals[0], 'ouv') : '') + vals.slice(1).map((x) => cell(x)).join('') + tot + '</tr>';
    }).join('');
    return '<div class="tableau-cadre"><table class="etat"><thead>' + tete + '</thead><tbody>' + corps + '</tbody></table></div>';
  }
  const LIB = Object.fromEntries(Mo.POSTES);
  const ETATS = {
    CR: () => tableEtat(Mo.POSTES.map(([c, l]) => ({ code: c, lib: l, v: R.CR[c], st: c[0] === 'X' })), { total: true }),
    Bilan: () => {
      const L = [{ sec: 'Actif (montants nets)' }];
      for (const [c, l] of Mo.B_ACT) L.push({ code: c, lib: Mo.LIB_BILAN[c], v: R.BI[c], st: !!l });
      L.push({ sec: 'Passif' });
      for (const [c, l] of Mo.B_PAS) L.push({ code: c, lib: Mo.LIB_BILAN[c], v: R.BI[c], st: !!l });
      return tableEtat(L, { ouverture: true });
    },
    TFT: () => tableEtat([
      { code: 'ZA', lib: 'Trésorerie nette au 1er janvier', v: R.TF.ZA, tot: true, pasTotal: true },
      { sec: 'Activités opérationnelles' },
      { code: 'FA', lib: 'Capacité d\'autofinancement globale (CAFG)', v: R.TF.FA },
      { code: 'FB', lib: '− Actif circulant HAO', v: R.TF.FB }, { code: 'FC', lib: '− Variation des stocks', v: R.TF.FC },
      { code: 'FD', lib: '− Variation des créances', v: R.TF.FD }, { code: 'FE', lib: '+ Variation du passif circulant', v: R.TF.FE },
      { code: 'ZB', lib: 'Flux des activités opérationnelles', v: R.TF.ZB, st: true },
      { sec: 'Activités d\'investissement' },
      { code: 'FF', lib: '− Acquisitions d\'immobilisations incorporelles', v: R.TF.FF }, { code: 'FG', lib: '− Acquisitions d\'immobilisations corporelles', v: R.TF.FG },
      { code: 'FH', lib: '− Acquisitions d\'immobilisations financières', v: R.TF.FH }, { code: 'FI', lib: '+ Cessions d\'immobilisations incorporelles et corporelles', v: R.TF.FI },
      { code: 'FJ', lib: '+ Cessions d\'immobilisations financières', v: R.TF.FJ },
      { code: 'ZC', lib: 'Flux des activités d\'investissement', v: R.TF.ZC, st: true },
      { sec: 'Financement par les capitaux propres' },
      { code: 'FK', lib: '+ Augmentations de capital par apports nouveaux', v: R.TF.FK }, { code: 'FL', lib: '+ Subventions d\'investissement reçues', v: R.TF.FL },
      { code: 'FM', lib: '− Prélèvements sur le capital', v: R.TF.FM }, { code: 'FN', lib: '− Dividendes versés', v: R.TF.FN },
      { code: 'ZD', lib: 'Flux des capitaux propres', v: R.TF.ZD, st: true },
      { sec: 'Financement par les capitaux étrangers' },
      { code: 'FO', lib: '+ Emprunts', v: R.TF.FO }, { code: 'FP', lib: '+ Autres dettes financières', v: R.TF.FP },
      { code: 'FQ', lib: '− Remboursements des emprunts et autres dettes financières', v: R.TF.FQ },
      { code: 'ZE', lib: 'Flux des capitaux étrangers', v: R.TF.ZE, st: true },
      { code: 'ZF', lib: 'Flux des activités de financement (D + E)', v: R.TF.ZF, st: true },
      { code: 'ZG', lib: 'Variation de la trésorerie nette (B + C + F)', v: R.TF.ZG, st: true },
      { code: 'ZH', lib: 'Trésorerie nette au 31 décembre (G + A)', v: R.TF.ZH, tot: true, pasTotal: true },
    ], { total: true }),
    Ratios: () => tableEtat([
      { sec: 'Soldes et marges' },
      { lib: 'Croissance du chiffre d\'affaires', v: R.RA.g_ca, f: fPct, pasTotal: true }, { lib: 'Valeur ajoutée / CA', v: R.RA.m_va, f: fPct },
      { lib: 'EBE / CA', v: R.RA.m_ebe, f: fPct }, { lib: 'Résultat d\'exploitation / CA', v: R.RA.m_re, f: fPct }, { lib: 'Résultat net / CA', v: R.RA.m_rn, f: fPct },
      { sec: 'Rentabilité et structure' },
      { lib: 'Rentabilité des capitaux propres', v: R.RA.roe, f: fPct }, { lib: 'Dette financière nette', v: R.RA.dn, pasRouge: true },
      { lib: 'Endettement net / capitaux propres', v: R.RA.gear, f: fX }, { lib: 'Dette financière nette / EBE', v: R.RA.dn_ebe, f: fX },
      { lib: 'BFR en jours de CA', v: R.RA.bfr_j, f: (x) => (Math.abs(x) < 0.5 ? '–' : fInt(x)) }, { lib: 'Investissements / dotations', v: R.RA.capex_dot, f: fX },
      { lib: 'Taux effectif d\'impôt', v: R.RA.etr, f: fPct }, { lib: 'Capitaux propres / capital social', v: R.RA.cp_cap, f: fPct },
      { sec: 'Ratios bancaires' },
      { lib: 'Flux disponible pour le service de la dette', v: R.RA.cfads }, { lib: 'Service de la dette', v: R.RA.ds },
      { lib: 'DSCR', v: R.RA.dscr, f: fX },
    ].map((l) => (l.sec ? l : Object.assign({ v: l.v }, l))), {}),
    Valorisation: () => {
      const VA = R.VA;
      const t = '<div class="tiles"><div class="tile"><span class="tile-label">Valeur d\'entreprise</span><span class="tile-value">' + fNum(VA.ev) + '</span></div>' +
        '<div class="tile"><span class="tile-label">Dette nette d\'ouverture</span><span class="tile-value">' + fNum(VA.dn0) + '</span></div>' +
        '<div class="tile"><span class="tile-label">Valeur des fonds propres</span><span class="tile-value is-green">' + fNum(VA.eqv) + '</span></div>' +
        '<div class="tile"><span class="tile-label">Poids de la valeur terminale</span><span class="tile-value' + (VA.tvw > 0.75 ? ' is-amber' : '') + '">' + fPct(VA.tvw) + '</span></div>' +
        '<div class="tile"><span class="tile-label">TRI projet</span><span class="tile-value is-accent">' + (VA.irr_p === null ? 'n.d.' : fPct(VA.irr_p)) + '</span></div>' +
        '<div class="tile"><span class="tile-label">TRI actionnaire</span><span class="tile-value is-accent">' + (VA.irr_e === null ? 'n.d.' : fPct(VA.irr_e)) + '</span></div>' +
        '<div class="tile"><span class="tile-label">CMPC</span><span class="tile-value">' + fPct(+H.gen.wacc || 0) + '</span></div>' +
        '<div class="tile"><span class="tile-label">Croissance à l\'infini</span><span class="tile-value">' + fPct(+H.gen.g || 0) + '</span></div></div>';
      return t + tableEtat([
        { lib: 'Résultat d\'exploitation après impôt normatif', v: VA.nopat }, { lib: 'Flux de trésorerie disponible (FTDE)', v: VA.fcff, tot: true },
        { lib: 'Facteur d\'actualisation', v: VA.df, f: (x) => (x ? nf2.format(x) : '–'), pasTotal: true }, { lib: 'FTDE actualisés', v: VA.pv },
        { lib: 'Valeur terminale (Gordon-Shapiro)', v: VA.tv }, { lib: 'Valeur terminale actualisée', v: VA.pvtv },
        { lib: 'Flux du TRI projet', v: VA.irr_p_fl }, { lib: 'Flux du TRI actionnaire (dividendes nets d\'IRVM)', v: VA.irr_e_fl },
      ], { total: true }) + '<p class="note">FTDE = résultat d\'exploitation × (1 − IS) + dotations nettes (RL, reprise TJ) − variation du BFR + flux d\'investissement. Actualisation en fin d\'exercice ; le TRI affiche « n.d. » sans changement de signe des flux.</p>';
    },
  };
  const vueControles = () => {
    const grp = {};
    for (const c of R.checks) (grp[c.groupe] = grp[c.groupe] || []).push(c);
    const ok = R.master === 0;
    return '<div class="bandeau ' + (ok ? 'is-green' : 'is-warn') + '">' + (ok ? 'Contrôle maître à zéro : les ' + R.checks.length + ' contrôles bloquants sont satisfaits.' : 'Contrôle maître ≠ 0 : ' + R.checks.filter((c) => c.ecart).length + ' contrôle(s) en écart. Ne pas diffuser en l\'état.') + '</div>' +
      '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Groupe</th><th class="g">Contrôle</th><th>Écart absolu</th><th>Statut</th></tr></thead><tbody>' +
      Object.entries(grp).map(([g, cs]) => cs.map((c, i) => '<tr><td class="lib" style="min-width:90px;color:var(--muted)">' + (i ? '' : esc(g)) + '</td><td class="lib">' + esc(c.libelle) + '</td><td class="v">' + fNum(c.brut) + '</td><td class="' + (c.ecart ? 'ko' : 'ok') + '">' + (c.ecart ? 'ÉCART' : 'OK') + '</td></tr>').join('')).join('') +
      '</tbody></table></div>' +
      '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Alerte métier (non bloquante)</th><th>Exercices</th></tr></thead><tbody>' +
      R.alertes.map((a) => '<tr><td class="lib">' + esc(a.libelle) + '</td><td class="' + (a.n ? 'ko' : 'ok') + '" style="text-align:right">' + (a.n ? a.n : '–') + '</td></tr>').join('') + '</tbody></table></div>';
  };
  const RES = [['CR', 'Compte de résultat'], ['Bilan', 'Bilan'], ['TFT', 'Flux de trésorerie'], ['Ratios', 'Ratios'], ['Valorisation', 'Valorisation'], ['Scenarios', 'Scénarios'], ['Controles', 'Contrôles']];
  const corpsResultat = () => (UI.etat === 'Scenarios' ? vueScenarios() : UI.etat === 'Controles' ? vueControles() : ETATS[UI.etat]());
  V.resultats = () => intro('Les états se recalculent à chaque saisie. Le contrôle maître (à droite) doit rester à 0 ; exportez ensuite le modèle Excel.') + '<div class="block-head"><div class="vues" id="vuesEtats">' + RES.map(([v, l]) => '<button type="button" data-etat="' + v + '" class="' + (UI.etat === v ? 'is-active' : '') + '">' + l +
      (v === 'Controles' ? '<span class="pastille' + (R.master === 0 ? '' : ' is-warn') + '"></span>' : '') + '</button>').join('') + '</div>' +
    '<span class="chips"><span class="chip">' + U() + '</span><span class="chip is-accent">Scénario ' + ['base', 'bas', 'haut'][R.sel - 1] + '</span></span></div>' +
    '<div id="etatCorps" class="pile">' + corpsResultat() + '</div>';

  /* ---- Panneau de droite ---- */
  function aside() {
    const ok = R.master === 0;
    const M = modele();
    const lig = (k) => { const [l, f, alerte] = KPIS[k]; return '<div class="result-row' + (alerte && alerte() ? ' is-warn' : '') + '"><span>' + l + '</span><span>' + f() + '</span></div>'; };
    return '<div class="aside-tete"><h2>' + esc(H.gen.name || 'Nouveau modèle') + '</h2><span class="chips"><span class="chip is-accent">' + M.nom + '</span>' + (H._demo ? '<span class="chip is-amber">données fictives</span>' : '') + '</span></div>' +
      '<div class="vues" id="vuesScen">' + ['Base', 'Bas', 'Haut'].map((s, i) => '<button type="button" data-scen="' + (i + 1) + '" class="' + (R.sel === i + 1 ? 'is-active' : '') + '">' + s + '</button>').join('') + '</div>' +
      '<div class="result-hero"><span class="result-hero-sub">Contrôle maître</span><div class="result-hero-row"><span class="result-hero-value' + (ok ? '' : ' is-warn') + '">' + (ok ? '0' : fNum(R.master)) + '</span>' +
      '<span class="chip ' + (ok ? 'is-green' : 'is-warn') + '">' + (ok ? 'modèle équilibré' : 'écart à corriger') + '</span>' + (R.nAlertes ? '<span class="chip is-amber">' + R.nAlertes + ' alerte' + (R.nAlertes > 1 ? 's' : '') + '</span>' : '') + '</div></div>' +
      '<div class="result-rows">' + M.kpi.map(lig).join('') + '</div>' +
      '<span class="result-hero-sub">Montants en ' + U() + ' · scénario ' + ['base', 'bas', 'haut'][R.sel - 1] + '</span>' +
      '<button type="button" class="cta" data-action="exporter">Exporter le modèle Excel</button>' +
      '<div class="liens"><button type="button" data-action="demo">Démonstration</button><button type="button" data-action="sauverJson">Sauvegarder</button>' +
      '<label>Ouvrir<input type="file" accept=".json,application/json" data-action="chargerJson"></label><button type="button" data-action="vider">Nouveau</button></div>';
  }

  /* ------------------------------------------------------------------ */
  /* Rendu                                                                */
  /* ------------------------------------------------------------------ */
  function sousVues() {
    const el = $('#sousVues');
    if (UI.outil === 'construire') {
      el.innerHTML = VUES_C.map(([k, l]) => '<button type="button" role="tab" data-vue="' + k + '" class="' + (UI.vueC === k ? 'is-active' : '') + (k === 'resultats' ? ' is-res' : '') + '">' + l +
        (k === 'resultats' ? '<span class="pastille' + (R.master === 0 ? '' : ' is-warn') + '"></span>' : '') + '</button>').join('');
    } else {
      const nv = aVerifier(), nE = REV.A ? REV.A.signaux.filter((x) => x.axe < 3 && x.statut !== 'écarté' && x.prio === 'Élevée' && x.suivi !== 'Fermé').length : 0;
      el.innerHTML = [['depot', '1 · Fichier'], ['modele', '2 · Modèle'], ['indicateurs', '3 · Données du secteur'], ['marche', '4 · Comparaison marché'], ['synthese', 'Synthèse']]
        .map(([k, l]) => '<button type="button" role="tab" data-vue="' + k + '" class="' + (UI.vueR === k ? 'is-active' : '') + (k === 'synthese' ? ' is-res' : '') + '"' + (!REV.A && k !== 'depot' ? ' disabled' : '') + '>' + l +
          (k === 'modele' && nE ? '<span class="compteur is-warn">' + nE + '</span>' : '') + (k === 'indicateurs' ? (REV.fige ? '<span class="compteur is-ok">figées</span>' : nv ? '<span class="compteur">' + nv + '</span>' : '') : '') + '</button>').join('');
    }
  }
  function rendreConstruire() {
    $('#construireMain').innerHTML = V[UI.vueC]();
    $('#construireAside').innerHTML = aside();
  }
  function rafraichirSorties() {
    // après une saisie : on ne reconstruit pas les champs (le focus reste), seulement les sorties
    $('#construireAside').innerHTML = aside();
    if (UI.vueC === 'resultats' && UI.etat !== 'Scenarios') { const c = $('#etatCorps'); if (c) c.innerHTML = corpsResultat(); }
    if (UI.vueC === 'ouverture') {
      const t = $('#tuilesBalance'); if (t) t.innerHTML = tuilesBalance();
      const m = $('#masses'); if (m) m.innerHTML = tableauMasses();
    }
    document.querySelectorAll('.pastille').forEach((p) => p.classList.toggle('is-warn', R.master !== 0));
  }
  let minuteur = null;
  function recalculer(complet) {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      R = Mo.calculer(H);
      persister();
      if (complet) { rendreConstruire(); sousVues(); } else rafraichirSorties();
    }, complet ? 0 : 90);
  }
  function rendre() {
    document.querySelectorAll('#onglets button').forEach((b) => b.classList.toggle('is-active', b.dataset.outil === UI.outil));
    $('#outil-construire').hidden = UI.outil !== 'construire';
    $('#outil-revoir').hidden = UI.outil !== 'revoir';
    sousVues();
    if (UI.outil === 'construire') rendreConstruire(); else rendreRevoir();
    const dl = $('#telecharger');
    dl.disabled = UI.outil === 'revoir' && !REV.A;
    dl.title = UI.outil === 'construire' ? 'Exporter le modèle Excel (gabarit FAST)' : 'Exporter le registre des constats (Excel)';
  }
  function allerA(vue) {
    UI.vueC = vue;
    rendre();
    window.scrollTo({ top: 0 });
  }

  /* ------------------------------------------------------------------ */
  /* Événements de l'outil 01                                             */
  /* ------------------------------------------------------------------ */
  const main = $('#construireMain');
  main.addEventListener('input', (e) => {
    const t = e.target;
    const p = t.dataset.p;
    if (!p || p === '_coller') return;
    const k = t.dataset.k;
    if (k === 'bool') return;
    if (p === '_unite') {
      const f = +t.value;
      H.gen.factor = f;
      H.gen.unit = (f === 1e6 ? 'M ' : f === 1e3 ? 'k ' : '') + (H.gen.cur || 'FCFA');
      recalculer(true);
      return;
    }
    if (t.dataset.i !== undefined) {
      const v = lireSaisie(t.value, k);
      if (v === undefined) return;
      lirePath(p)[+t.dataset.i] = v;
    } else {
      let v = lireSaisie(t.value, k);
      if (v === undefined) return;
      if (k === 'sel' && /^\d+$/.test(v) && /(pidx|cidx|sub_k)$/.test(p)) v = +v;
      ecrirePath(p, v);
      // poste proposé à partir du numéro de compte
      const m = /^hist\.bal\.(\d+)\.(acc|solde)$/.exec(p);
      if (m) {
        const b = H.hist.bal[+m[1]];
        if (!b.post || b._auto) {
          const sp = suggererPoste(b.acc, b.solde);
          if (sp !== b.post) {
            b.post = sp; b._auto = true;
            const sel = t.closest('tr').querySelector('select');
            if (sel) sel.value = sp;
          }
        }
      }
      if (/^hist\.bal\.\d+\.post$/.test(p)) delete H.hist.bal[+p.split('.')[2]]._auto;
    }
    recalculer(false);
  });
  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.action === 'chargerJson') { chargerJson(t.files[0]); return; }
    const p = t.dataset.p || '';
    if (t.dataset.k === 'bool') { ecrirePath(p, t.checked ? 1 : 0); recalculer(true); return; }
    // libellés et unités affichés dans les titres : on redessine l'étape une fois la saisie terminée
    if (/^temps\.(year0|horizon)$/.test(p) || /\.(name|vunit|rev|buy)$/.test(p) || p === 'gen.cur') {
      if (p === 'gen.cur') H.gen.unit = (+H.gen.factor === 1e6 ? 'M ' : +H.gen.factor === 1e3 ? 'k ' : '') + (H.gen.cur || 'FCFA');
      recalculer(true);
    }
  });
  main.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.dataset && d.dataset.d) (d.open ? UI.det.add(d.dataset.d) : UI.det.delete(d.dataset.d));
  }, true);
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action],[data-etat],[data-aller],[data-modele],[data-ouv],[data-depart]');
    if (!b) return;
    if (b.dataset.depart === 'demo') { chargerDemo(false); return; }
    if (b.dataset.depart === 'zero') { UI.departVu = true; rendreConstruire(); const n = main.querySelector('[data-p="gen.name"]'); if (n) n.focus(); return; }
    if (b.dataset.etat) { UI.etat = b.dataset.etat; rendreConstruire(); return; }
    if (b.dataset.aller) { allerA(b.dataset.aller); return; }
    if (b.dataset.modele) {
      const k = b.dataset.modele;
      if (k === (H.modele || 'generique')) return;
      const saisi = H.sect.act.some((A) => A.price || aDesMontants(A.vol)) || H.sect.comp.some((K) => aDesMontants(K.capex));
      if (saisi && !(await demander('Passer au modèle « ' + MODELES[k].nom + ' » ? Les libellés, postes et composants sont remplacés ; les montants saisis sont conservés.', { ok: 'Changer de modèle' }))) return;
      appliquerModele(k);
      recalculer(true);
      toast('Modèle « ' + MODELES[k].nom + ' » appliqué.');
      return;
    }
    if (b.dataset.ouv) {
      const m = b.dataset.ouv;
      if (m === 'nouveau' && H.hist.bal.length) {
        if (!(await demander('Passer en projet nouveau vide la balance d\'ouverture (' + H.hist.bal.length + ' lignes). Continuer ?', { ok: 'Vider et continuer' }))) return;
        H.hist.bal = [];
      }
      H.hist.mode = m;
      recalculer(true);
      return;
    }
    const a = b.dataset.action, p = b.dataset.p;
    if (a === 'recopier') {
      const arr = lirePath(p);
      const i0 = arr.findIndex((x) => x !== null && x !== '');
      if (i0 < 0) return toast('Saisissez d\'abord une valeur.');
      for (let i = i0 + 1; i < arr.length; i++) arr[i] = arr[i0];
      recalculer(true);
    } else if (a === 'croissance') {
      const arr = lirePath(p);
      const i0 = arr.findIndex((x) => x !== null && x !== '');
      if (i0 < 0) return toast('Saisissez d\'abord la valeur de départ.');
      const g = lireSaisie((await demander('Croissance annuelle en % (ex. 5 ou -2,5) :', { valeur: '5', ok: 'Appliquer' })) || '', 'pct');
      if (g === null || g === undefined) return;
      for (let i = i0 + 1; i < arr.length; i++) arr[i] = arr[i - 1] * (1 + g);
      recalculer(true);
    } else if (a === 'effacer') {
      const arr = lirePath(p);
      for (let i = 0; i < arr.length; i++) arr[i] = null;
      recalculer(true);
    } else if (a === 'assistant') {
      const A = H.sect.act[+b.dataset.i];
      const energie = modele().assistant === 'energie';
      const r = await demander(energie ? 'Volumes vendus = puissance × 8 760 heures × facteur de charge, à partir du début d\'exploitation (' + H.temps.cod + ').'
        : 'Volumes vendus = capacité annuelle × taux d\'utilisation, à partir du début d\'exploitation (' + H.temps.cod + ').', {
        champs: energie ? [['Puissance installée (MW)', ''], ['Facteur de charge (%)', '']] : [['Capacité annuelle (' + (A.vunit || 'unités') + ')', ''], ['Taux d\'utilisation (%)', '']],
        ok: 'Calculer les volumes',
      });
      if (!r) return;
      const x = lireSaisie(r[0], 'num'), taux = lireSaisie(r[1], 'pct');
      if (!x || !taux) return toast('Renseignez les deux valeurs.');
      const debut = Math.max(0, (+H.temps.cod || 0) - (+H.temps.year0 || 0));
      A.vol = A.vol.map((v, i) => (i < debut ? null : x * taux * (energie ? 8760 : 1)));
      if (energie && !A.vunit) A.vunit = 'MWh';
      recalculer(true);
      toast('Volumes calculés de ' + (+H.temps.year0 + debut) + ' à ' + (+H.temps.year0 + Mo.N - 1) + '. Ajustez-les librement (montée en charge, arrêts).');
    } else if (a === 'ajoutAct') {
      const A = H.sect.act.find((x) => !+x.on);
      if (A) { A.on = 1; recalculer(true); }
    } else if (a === 'retirerAct') {
      H.sect.act[+b.dataset.i].on = 0;
      recalculer(true);
      toast('Activité retirée du calcul ; ses saisies sont conservées.');
    } else if (a === 'ajoutComp') {
      const K = H.sect.comp.find((x) => !compVisible(x));
      if (K) { K._vis = 1; recalculer(true); }
    } else if (a === 'retirerComp') {
      const K = H.sect.comp[+b.dataset.i];
      if ((aDesMontants(K.capex) || K.life) && !(await demander('Retirer le composant « ' + (K.name || b.dataset.i) + ' » et effacer ses investissements ?', { ok: 'Retirer' }))) return;
      Object.assign(K, { name: '', life: null, _vis: 0 });
      K.capex = K.capex.map(() => null);
      recalculer(true);
    } else if (a === 'ajoutDette') {
      const D = H.fin.dette.find((x, i) => !detteVisible(x, i));
      if (D) { D._vis = 1; recalculer(true); }
    } else if (a === 'retirerDette') {
      const D = H.fin.dette[+b.dataset.i];
      if ((aDesMontants(D.draw) || D.rate) && !(await demander('Retirer l\'emprunt « ' + (D.name || b.dataset.i) + ' » et effacer ses tirages ?', { ok: 'Retirer' }))) return;
      Object.assign(D, { name: '', rate: null, start: null, n: null, _vis: 0 });
      D.draw = D.draw.map(() => null);
      recalculer(true);
    } else if (a === 'ajoutLigne') {
      H.hist.bal.push({ acc: '', lab: '', post: '', solde: null });
      recalculer(true);
    } else if (a === 'supprLigne') {
      H.hist.bal.splice(+b.dataset.i, 1);
      recalculer(true);
    } else if (a === 'viderBalance') {
      if (H.hist.bal.length && !(await demander('Vider les ' + H.hist.bal.length + ' lignes de la balance ?', { ok: 'Vider' }))) return;
      H.hist.bal = [];
      recalculer(true);
    } else if (a === 'coller') {
      const z = main.querySelector('[data-p="_coller"]');
      const n = collerBalance(z ? z.value : '');
      toast(n + ' ligne(s) importée(s).');
      recalculer(true);
    }
  });
  function collerBalance(txt) {
    let n = 0;
    for (const brut of txt.split(/\r?\n/)) {
      if (!brut.trim()) continue;
      const c = brut.split(/\t|;/).map((x) => x.trim());
      if (c.length < 3) continue;
      const solde = lireSaisie(c[c.length - 1], 'num');
      if (solde === undefined || solde === null) continue;
      const post = c.length >= 4 ? c[2].toUpperCase() : '';
      const okPost = Mo.ACTIF.includes(post) || Mo.PASSIF.includes(post);
      const sp = okPost ? post : suggererPoste(c[0], solde);
      const l = { acc: c[0], lab: c[1], post: sp, solde };
      if (!okPost && sp) l._auto = true;
      H.hist.bal.push(l);
      n++;
    }
    return n;
  }

  const asideEl = $('#construireAside');
  asideEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action],[data-scen]');
    if (!b) return;
    if (b.dataset.scen) { H.scen.sel = +b.dataset.scen; recalculer(true); return; }
    const a = b.dataset.action;
    if (a === 'exporter') exporterModele();
    else if (a === 'demo') chargerDemo(true);
    else if (a === 'vider') {
      if (!(await demander('Commencer un nouveau modèle ? Toutes les hypothèses seront effacées.', { ok: 'Nouveau modèle' }))) return;
      H = Mo.hypothesesVierges(); UI.vueC = 'projet'; UI.departVu = false; recalculer(true);
    } else if (a === 'sauverJson') {
      telecharger(new TextEncoder().encode(JSON.stringify(H, null, 1)), 'hypotheses_' + nomFichier() + '.json', 'application/json');
    }
  });
  async function chargerDemo(confirmer) {
    if (confirmer && !estVierge() && !(await demander('Charger l\'exemple ? Les hypothèses actuelles seront remplacées par des données fictives.', { ok: 'Charger' }))) return;
    H = Mo.hypothesesDemo(); H._demo = true; H.modele = 'generique'; H.hist.mode = 'existant';
    UI.vueC = 'resultats'; UI.etat = 'CR';
    recalculer(true); toast('Exemple chargé : données fictives.');
  }
  async function chargerJson(f) {
    if (!f) return;
    try {
      const x = JSON.parse(await f.text());
      H = fusion(Mo.hypothesesVierges(), x);
      H.hist.bal = x.hist && Array.isArray(x.hist.bal) ? x.hist.bal : [];
      UI.departVu = true;
      recalculer(true);
      toast('Hypothèses chargées.');
    } catch (err) { toast('Fichier illisible : ' + err.message); }
  }
  asideEl.addEventListener('change', (e) => { if (e.target.dataset.action === 'chargerJson') chargerJson(e.target.files[0]); });
  const nomFichier = () => (H.gen.name || 'modele').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'modele';

  let gabaritOctets = null, carteGabarit = null;
  async function exporterModele() {
    try {
      if (!gabaritOctets) {
        gabaritOctets = Z.base64VersOctets($('#gabaritXlsx').textContent.trim());
        carteGabarit = JSON.parse($('#carteGabarit').textContent);
      }
      const o = await Gb.remplir(gabaritOctets, carteGabarit, H);
      if (!(await telecharger(o, 'Modele_SYSCOHADA_FAST_' + nomFichier() + '.xlsx', XLSX))) return;
      toast(R.master === 0 ? 'Modèle exporté. Excel recalcule à l\'ouverture.' : 'Modèle exporté, mais le contrôle maître n\'est pas à zéro.');
    } catch (err) { toast('Export impossible : ' + err.message); console.error(err); }
  }

  /* ------------------------------------------------------------------ */
  /* Outil 02 : revoir                                                    */
  /* ------------------------------------------------------------------ */
  const Au = window.M43.audit;
  const REV = { fige: null, fichier: '', C: null, A: null, finalite: 'Pilotage interne', externe: false, ajout: false, refId: 'generique', audit: null, sur: {},
    ev: { kpis: {}, risques: {}, sens: {}, questions: {} } };
  /* Référentiels : intégrés, puis importés par l'utilisateur (gardés dans ce navigateur). */
  const REFS = Object.assign({}, Au.REFERENTIELS);
  try { for (const r of JSON.parse(localStorage.getItem('m43.referentiels') || '[]')) REFS['imp:' + r.id] = Au.normaliserRef(r); } catch (err) { /* stockage indisponible */ }
  const sauverRefs = () => { try { localStorage.setItem('m43.referentiels', JSON.stringify(Object.entries(REFS).filter(([k]) => k.startsWith('imp:')).map(([, r]) => r))); } catch (err) { /* cadre isolé */ } };
  const refCourant = () => REFS[REV.refId] || REFS.generique;
  const FINALITES = [['Pilotage interne', false], ['Dossier bancaire (prêteur)', true], ['Levée de fonds (investisseur)', true], ['Évaluation', true], ['Étude de faisabilité', false]];
  const ST_KPI = { ok: ['Conforme', 'is-green'], hors: ['Hors seuil', 'is-warn'], info: ['Sans seuil', ''], manquant: ['Non trouvé', 'is-amber'] };
  const EVAL_R = ['À évaluer', 'Couvert', 'Partiel', 'Non couvert', 'Sans objet'];
  const EVAL_Q = ['À justifier', 'Conforme', 'Non conforme', 'Sans objet'];
  const tonR = (e) => (e === 'Couvert' ? 'is-green' : e === 'Partiel' ? 'is-amber' : e === 'Non couvert' ? 'is-warn' : '');
  const tonQ = (e) => (e === 'Conforme' ? 'is-green' : e === 'Non conforme' ? 'is-warn' : '');
  const fK = (k) => Au.formater(k.v, k.unite);
  const puce = (st) => '<span class="puce ' + (ST_KPI[st] || ['', ''])[1] + '" title="' + (ST_KPI[st] || [''])[0] + '"></span>';
  const blocsDe = (ref) => [...(ref.blocs || []), ...((ref.indicateurs || []).concat(ref.calculs || [], ref.questions || []).some((x) => !x.bloc) ? [{ id: '', libelle: 'Transverse' }] : [])];
  const VR = {};
  /* Trois étapes : 1 secteur et fichier, 2 vérifier les chiffres lus, 3 rapport. */
  const RESUMES = {
    generique: 'Toute activité. Contrôle du fichier Excel et questions de base.',
    distribution: 'Négoce, gros ou détail. Marges, stocks, délais de paiement.',
    energie: 'Centrale solaire. Production, tarif, dette, rendement.',
    industrie: 'Transformation. Capacité, coût matière, investissements.',
  };
  const NOMS_COURTS = { generique: 'Générique', distribution: 'Distribution', energie: 'Énergie solaire', industrie: 'Industrie' };
  const aVerifier = () => (REV.audit && !REV.fige ? REV.audit.kpis.filter((k) => k.statut !== 'manquant' && !k.valide).length : 0);
  VR.depot = () => {
    const ref = refCourant();
    const msgs = Au.valider(ref);
    const cartes = Object.entries(REFS).map(([k, r]) => '<button type="button" class="modele' + (REV.refId === k ? ' is-active' : '') + '" data-ref="' + esc(k) + '"><b>' +
      esc(NOMS_COURTS[k] || r.nom) + '</b><span>' + esc(RESUMES[k] || (k.startsWith('imp:') ? 'Votre référentiel importé.' : r.description || r.nom)) + '</span></button>').join('');
    const pour = '<div class="vues" role="radiogroup">' + FINALITES.map(([f]) => '<button type="button" data-finalite="' + esc(f) + '" class="' + (REV.finalite === f ? 'is-active' : '') + '">' + esc(f) + '</button>').join('') + '</div>';
    const depot = '<label class="depot" id="depot"><input type="file" id="revFichier" accept=".xlsx,.xlsm"><strong>' + (REV.A ? 'Déposer un autre fichier' : 'Déposez ici le fichier Excel à revoir') + '</strong>' +
      '<span>.xlsx ou .xlsm · glissez le fichier ou cliquez pour le choisir. Il reste sur votre poste et n\'est jamais modifié.</span></label>';
    const fait = REV.A ? '<div class="bandeau is-green etape-ok"><span>Fichier analysé : <b>' + esc(REV.fichier) + '</b> · ' + REV.A.stats.feuilles + ' feuilles · ' + esc(NOMS_COURTS[REV.refId] || ref.nom) + ' · ' + esc(REV.finalite) + '</span>' +
      '<button type="button" class="bouton is-plein" data-vue-aller="synthese">Voir la synthèse →</button></div>' : '';
    const perso = plus('ref-perso', 'Utiliser votre propre référentiel', '<p class="note"><strong>' + esc(ref.nom) + '</strong>' + (ref.version ? ' · version ' + esc(ref.version) : '') + ' · ' +
      (ref.indicateurs.length + ref.calculs.length) + ' indicateurs, ' + ref.regles.length + ' règles d\'alerte, ' + ref.risques.length + ' risques, ' + ref.questions.length + ' questions.' + (ref.source ? ' Source : ' + esc(ref.source) + '.' : '') + '</p>' +
      (msgs.length ? '<p class="note" style="color:var(--warn)">À corriger dans le référentiel : ' + esc(msgs.slice(0, 4).join(' · ')) + '</p>' : '') +
      '<ol class="etapes-simples"><li>Téléchargez la trame du secteur choisi.</li><li>Remplacez les seuils par ceux de votre maison et citez leur source.</li><li>Importez le fichier : il apparaît dans la liste des secteurs.</li></ol>' +
      '<div class="boutons"><button type="button" class="bouton is-petit" data-action="refTrame">1 · Télécharger la trame (.xlsx)</button>' +
      '<label class="bouton is-petit fichier">3 · Importer votre référentiel<input type="file" id="refFichier" accept=".xlsx,.json"></label>' +
      (REV.refId.startsWith('imp:') ? '<button type="button" class="bouton is-petit is-danger" data-action="refRetirer">Retirer ce référentiel</button>' : '') + '</div>',
      'seuils, alertes et questions de votre maison');
    if (REV.A) return fait + carte('Revoir un autre fichier', depot) +
      plus('reglages', 'Changer le secteur ou la finalité', '<div class="modeles">' + cartes + '</div><div style="margin-top:14px">' + pour + '</div><p class="note">La revue est relancée aussitôt sur le même fichier.</p>', esc(NOMS_COURTS[REV.refId] || ref.nom) + ' · ' + esc(REV.finalite)) + perso;
    return fait +
      carte('<span class="num-etape">1</span>Quel type de projet ?', '<div class="modeles">' + cartes + '</div><p class="note">Le secteur choisit les chiffres à chercher, les repères, les risques et les questions à poser. Les repères livrés sont indicatifs : remplacez-les par les vôtres (ci-dessous).</p>') +
      carte('<span class="num-etape">2</span>Pour qui est le modèle ?', pour + '<p class="note">Banque, investisseur ou évaluation : la revue est plus exigeante sur les états SYSCOHADA.</p>') +
      carte('<span class="num-etape">3</span>Le fichier', depot) + perso;
  };
  /* ---- Données de marché : référentiel + saisies locales (gardées dans ce navigateur) ---- */
  let MARCHE_LOC = {};
  try { MARCHE_LOC = JSON.parse(localStorage.getItem('m43.marche') || '{}'); } catch (err) { /* stockage indisponible */ }
  const sauverMarche = () => { try { localStorage.setItem('m43.marche', JSON.stringify(MARCHE_LOC)); } catch (err) { /* cadre isolé */ } };
  const marcheRef = () => Object.assign({}, refCourant().marche || {}, MARCHE_LOC[REV.refId] || {});
  const aMarche = (M) => !!M && (M.bas != null || M.central != null || M.haut != null);
  const lireMarche = (txt, unite) => {
    const t = String(txt || '').trim().replace(/[\s  ]/g, '').replace(',', '.').replace('−', '-');
    if (!t) return null;
    const v = parseFloat(t.replace('%', ''));
    if (!isFinite(v)) return undefined;
    return /%/.test(t) || (/%/.test(unite || '') && Math.abs(v) > 1) ? v / 100 : v;
  };
  const enMarche = (v, unite) => (v == null ? '' : String(+(/%/.test(unite || '') ? v * 100 : v).toFixed(6)).replace('.', ',') + (/%/.test(unite || '') ? ' %' : ''));
  const kpisFiges = () => (REV.fige ? REV.fige.kpis : []);
  const POS = { dans: ['dans la fourchette', 'is-green'], dessus: ['au-dessus du marché', 'is-amber'], dessous: ['en dessous du marché', 'is-amber'], central: ['comparé au central', ''], nd: ['sans donnée de marché', ''] };
  function comparaison() {
    const M = marcheRef();
    return kpisFiges().map((k) => Object.assign({}, k, { marche: M[k.id] || null }, Au.comparer(k.v, aMarche(M[k.id]) ? M[k.id] : null)));
  }
  const barreMarche = (v, M) => {
    if (!aMarche(M) || (M.bas == null && M.haut == null)) return '';
    const pts = [M.bas, M.central, M.haut, v].filter((x) => x != null && isFinite(x));
    let lo = Math.min(...pts), hi = Math.max(...pts);
    const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
    const x = (t) => (100 * (t - lo) / (hi - lo)).toFixed(1) + '%';
    const b0 = M.bas != null ? M.bas : lo, b1 = M.haut != null ? M.haut : hi;
    return '<span class="rb" aria-hidden="true"><span class="rb-band" style="left:' + x(b0) + ';width:' + (100 * (b1 - b0) / (hi - lo)).toFixed(1) + '%"></span>' +
      (M.central != null ? '<span class="rb-c" style="left:' + x(M.central) + '"></span>' : '') + '<span class="rb-v" style="left:' + x(v) + '"></span></span>';
  };

  /* ---- 3 · Données du secteur : vérifier, puis figer ---- */
  VR.indicateurs = () => {
    const X = REV.audit, ref = X.ref;
    if (!X.kpis.length) return '<div class="bandeau is-accent">Le secteur « ' + esc(NOMS_COURTS[REV.refId] || ref.nom) + ' » ne contient pas de données chiffrées à lire. Choisissez un secteur à l\'étape 1, ou importez votre référentiel.</div>';
    if (REV.fige) {
      const ks = kpisFiges();
      return '<div class="bandeau is-green etape-ok"><span><b>Données figées</b> le ' + esc(REV.fige.date) + ' · ' + ks.length + ' chiffres. Elles servent à la comparaison avec le marché.</span>' +
        '<span class="boutons"><button type="button" class="bouton is-petit" data-action="defiger">Défiger pour modifier</button><button type="button" class="bouton is-plein" data-vue-aller="marche">Comparer au marché →</button></span></div>' +
        '<section class="card-block"><div class="tableau-cadre"><table class="etat simple"><thead><tr><th class="g">Donnée</th><th>Valeur figée</th><th class="g">Lue dans le fichier</th></tr></thead><tbody>' +
        blocsDe(ref).map((b) => { const l = ks.filter((k) => k.bloc === b.id); return l.length ? '<tr class="groupe"><td colspan="3">' + esc(b.libelle) + '</td></tr>' +
          l.map((k) => '<tr><td class="lib">' + esc(k.libelle) + '</td><td class="n">' + esc(Au.formater(k.v, k.unite)) + '</td><td class="lib note">' + esc(k.ou) + '</td></tr>').join('') : ''; }).join('') +
        '</tbody></table></div></section>';
    }
    const lus = X.kpis.filter((k) => k.statut !== 'manquant'), manq = X.kpis.filter((k) => k.statut === 'manquant');
    const nOk = lus.filter((k) => k.valide).length;
    const ligne = (k) => {
      const ouvert = UI.ouverts.has('k:' + k.id);
      const ou = k.mode === 'analyste' ? 'votre correction' : k.type === 'calcul' ? 'calculé à partir des autres données' : k.source && k.source.ref ? '<span class="mono">' + esc(k.source.ref) + '</span>' : '';
      const corr = !ouvert ? '' : '<div class="kpi-corr">' +
        (k.type === 'lu' && k.candidats.length > 1 ? '<label class="field"><span class="field-label">Choisir une autre valeur trouvée dans le fichier</span><span class="saisie"><select data-cand="' + k.id + '">' +
          k.candidats.map((c, i) => '<option value="' + i + '"' + (k.source === c ? ' selected' : '') + '>' + esc(Au.formater(c.v, k.unite) + ' · ' + c.ref + ' · ' + c.libelle.slice(0, 40)) + '</option>').join('') + '</select></span></label>' : '') +
        '<label class="field"><span class="field-label">Ou saisir la bonne valeur' + (k.unite ? ' (' + esc(k.unite) + (/%/.test(k.unite) ? ', ex. 0,12 pour 12 %' : '') + ')' : '') + '</span><span class="saisie"><input data-val="' + k.id + '" inputmode="decimal" value="' + esc((REV.sur[k.id] || {}).valeur ?? '') + '"></span></label>' +
        (k.type === 'lu' ? '<label class="field"><span class="field-label">Ou indiquer la cellule</span><span class="saisie"><input data-adr="' + k.id + '" placeholder="Feuille!N14" value="' + esc((REV.sur[k.id] || {}).adresse || '') + '"></span></label>' : '') +
        (REV.sur[k.id] ? '<button type="button" class="mini" data-kreset="' + k.id + '">Annuler ma correction</button>' : '') + '</div>';
      const actions = k.statut === 'manquant'
        ? '<button type="button" class="bouton is-petit" data-kouvrir="' + k.id + '">' + (ouvert ? 'Fermer' : 'Saisir') + '</button>'
        : (k.valide ? '<button type="button" class="bouton is-petit is-ok" data-valide-btn="' + k.id + '">✓ Juste</button>' : '<button type="button" class="bouton is-petit" data-valide-btn="' + k.id + '">Juste</button>') +
          '<button type="button" class="bouton is-petit" data-kouvrir="' + k.id + '">' + (ouvert ? 'Fermer' : 'Corriger') + '</button>';
      return '<div class="kpi' + (ouvert ? ' is-ouvert' : '') + (k.valide ? ' is-valide' : '') + '"><div class="kpi-tete">' +
        '<span class="kpi-lib">' + esc(k.libelle) + '<small>' + ou + (k.ambigu && !k.valide ? ' · <span class="is-amber-t">autres valeurs : ' + k.ambigu.slice(1, 4).map((v) => esc(Au.formater(v, k.unite))).join(' ; ') + '</span>' : '') + '</small></span>' +
        '<span class="kpi-val">' + (k.statut === 'manquant' ? '<span class="note">non trouvé</span>' : esc(fK(k))) + '</span>' +
        '<span class="kpi-actions">' + actions + '</span></div>' + corr + '</div>';
    };
    const groupe = (ks) => blocsDe(ref).map((b) => { const l = ks.filter((k) => k.bloc === b.id); return l.length ? '<h3 class="kpi-groupe">' + esc(b.libelle) + '</h3>' + l.map(ligne).join('') : ''; }).join('');
    return '<div class="intro-etape"><p>Ces données ont été lues dans le fichier. Pour chacune : <b>Juste</b> ou <b>Corriger</b>. Puis <b>figez-les</b> : la comparaison avec le marché porte sur les données figées.</p>' +
      '<div class="progres"><span style="width:' + (lus.length ? Math.round(100 * nOk / lus.length) : 0) + '%"></span></div><span class="note">' + nOk + ' sur ' + lus.length + ' vérifiée(s)' +
      '</span><div class="boutons">' + (nOk < lus.length ? '<button type="button" class="bouton" data-action="toutValider">Tout marquer juste</button>' : '') +
      '<button type="button" class="bouton is-plein" data-action="figer">Figer et comparer au marché →</button></div></div>' +
      (X.erreurs.length ? '<div class="bandeau is-warn">Référentiel : ' + esc(X.erreurs.join(' · ')) + '</div>' : '') +
      '<section class="card-block"><div class="kpi-liste">' + groupe(lus) + '</div></section>' +
      (manq.length ? plus('k-manquants', 'Données non trouvées dans le fichier (' + manq.length + ')', '<div class="kpi-liste">' + groupe(manq) + '</div>', 'saisissez-les si vous les connaissez') : '') +
      '<div class="barre-action"><span class="note">' + (nOk < lus.length ? (lus.length - nOk) + ' donnée(s) pas encore vérifiée(s).' : 'Toutes les données sont vérifiées.') + '</span>' +
      '<button type="button" class="bouton is-plein" data-action="figer">Figer les données et comparer au marché →</button></div>';
  };

  /* ---- 4 · Comparaison avec le marché ---- */
  VR.marche = () => {
    const X = REV.audit, ref = X.ref;
    if (!X.kpis.length) return '<div class="bandeau is-accent">Pas de données du secteur à comparer pour « ' + esc(NOMS_COURTS[REV.refId] || ref.nom) + ' ».</div>';
    if (!REV.fige) return '<div class="vide-etape"><p>La comparaison porte sur des données <b>vérifiées et figées</b>.</p><button type="button" class="bouton is-plein" data-vue-aller="indicateurs">Vérifier et figer les données du secteur →</button></div>';
    const L = comparaison();
    const n = (p) => L.filter((x) => x.position === p).length;
    const avec = L.filter((x) => x.position !== 'nd').length;
    const ligne = (x) => {
      const M = x.marche, ouvert = UI.ouverts.has('m:' + x.id), [lib, ton] = POS[x.position];
      const mtxt = aMarche(M) ? '<b>' + esc(M.bas != null || M.haut != null ? (M.bas != null ? Au.formater(M.bas, x.unite) : '…') + ' – ' + (M.haut != null ? Au.formater(M.haut, x.unite) : '…') : Au.formater(M.central, x.unite)) + '</b>' +
        (M.central != null && (M.bas != null || M.haut != null) ? '<small>central ' + esc(Au.formater(M.central, x.unite)) + '</small>' : '') + (M.source ? '<small>' + esc(M.source) + (M.date ? ' · ' + esc(M.date) : '') + '</small>' : '<small class="is-amber-t">source à citer</small>')
        : '<span class="muet">—</span>';
      const edit = !ouvert ? '' : '<tr class="m-edit"><td colspan="5"><div class="m-champs">' +
        [['bas', 'Bas'], ['central', 'Central'], ['haut', 'Haut']].map(([c, l]) => '<label class="field"><span class="field-label">' + l + (x.unite ? ' (' + esc(x.unite) + ')' : '') + '</span><span class="saisie"><input data-m="' + c + '" inputmode="decimal" value="' + esc(enMarche(M && M[c], x.unite)) + '"></span></label>').join('') +
        '<label class="field m-source"><span class="field-label">Source</span><span class="saisie"><input data-m="source" value="' + esc((M && M.source) || '') + '" placeholder="Étude, base de données, transactions comparables…"></span></label>' +
        '<label class="field"><span class="field-label">Date</span><span class="saisie"><input data-m="date" value="' + esc((M && M.date) || '') + '" placeholder="2026-11"></span></label></div>' +
        (x.repere ? '<p class="note">Repère indicatif livré avec l\'outil (pas une donnée de marché) : ' + esc(x.repere) + '.</p>' : '') +
        '<div class="boutons"><button type="button" class="bouton is-plein is-petit" data-action="mEnregistrer" data-id="' + x.id + '">Enregistrer</button>' +
        (aMarche(M) ? '<button type="button" class="bouton is-petit is-danger" data-action="mEffacer" data-id="' + x.id + '">Effacer</button>' : '') +
        '<button type="button" class="bouton is-petit" data-mouvrir="' + x.id + '">Annuler</button></div></td></tr>';
      return '<tr><td class="lib">' + esc(x.libelle) + '</td><td class="n"><b>' + esc(Au.formater(x.v, x.unite)) + '</b></td><td class="lib marche">' + mtxt + '</td>' +
        '<td class="lib pos">' + barreMarche(x.v, M) + (x.position !== 'nd' ? '<span class="chip ' + ton + '">' + lib + '</span>' + (x.ecart != null ? '<small>' + (x.ecart >= 0 ? '+' : '−') + Math.abs(Math.round(x.ecart * 100)) + ' % par rapport au central</small>' : '') : '') + '</td>' +
        '<td class="act"><button type="button" class="lien petit" data-mouvrir="' + x.id + '">' + (aMarche(M) ? 'modifier' : 'saisir') + '</button></td></tr>' + edit;
    };
    const tab = '<div class="tableau-cadre"><table class="etat simple comparaison"><thead><tr><th class="g">Donnée</th><th>Modèle (figé)</th><th class="g">Marché</th><th class="g">Position</th><th></th></tr></thead><tbody>' +
      blocsDe(ref).map((b) => { const l = L.filter((x) => x.bloc === b.id); return l.length ? '<tr class="groupe"><td colspan="5">' + esc(b.libelle) + '</td></tr>' + l.map(ligne).join('') : ''; }).join('') + '</tbody></table></div>';
    const alertes = X.regles.filter((r) => r.etat === true);
    const G = grilleCourante(), Fs = G.familles.find((F) => F.id === 'secteur');
    return '<div class="intro-etape"><p>Les données figées du modèle face aux données de marché de votre référentiel. Une donnée hors de la fourchette n\'est pas une erreur : elle demande une justification.</p>' +
      '<span class="note">Figées le ' + esc(REV.fige.date) + ' · référentiel « ' + esc(ref.nom) + ' » · ' + avec + ' donnée(s) de marché sur ' + L.length + '</span></div>' +
      (avec ? '<div class="chips"><span class="chip is-green">' + n('dans') + ' dans la fourchette</span><span class="chip is-amber">' + (n('dessus') + n('dessous')) + ' hors fourchette</span><span class="chip">' + n('nd') + ' sans donnée de marché</span></div>'
        : '<div class="bandeau is-accent">Aucune donnée de marché n\'est encore renseignée pour ce secteur. Cliquez « Saisir » sur une ligne, ou importez votre référentiel (onglet « Marché » de la trame, étape 1).</div>') +
      '<section class="card-block">' + tab + '<div class="boutons"><button type="button" class="bouton is-petit" data-action="refTrame">Télécharger le référentiel avec ces données de marché (.xlsx)</button></div></section>' +
      (alertes.length ? plus('m-alertes', 'Alertes de cohérence sur ces données', '<ul class="liste-sev">' + alertes.map((r) => '<li><span class="sev ' + r.severite + '">' + r.severite + '</span><span>' + esc(r.texte) + (r.recoTexte ? '<small>' + esc(r.recoTexte) + '</small>' : '') + '</span></li>').join('') + '</ul>',
        alertes.length + ' alerte(s), dont ' + alertes.filter((r) => r.severite === 'Critique' || r.severite === 'Majeur').length + ' majeure(s) ou critique(s)') : '') +
      (Fs && Fs.items.length ? plus('q-secteur', 'Questions à poser au porteur du projet', listeQuestions(Fs.items, false), Fs.items.length + ' questions · preuve attendue pour chacune') : '') +
      (ref.risques.length ? plus('r-risques', 'Risques du secteur', UI.det.has('r-risques') ? VR.risques() : '<div data-lazy></div>', REV.audit.ref.risques.length + ' risques et leurs mitigants') : '') +
      (X.sensibilites.length ? plus('r-sens', 'Tests de sensibilité', UI.det.has('r-sens') ? VR.sensibilites() : '<div data-lazy></div>', X.sensibilites.filter((t) => t.trouve.length).length + ' sur ' + X.sensibilites.length + ' repérés dans le fichier') : '');
  };

  /* ---- Questions (grille) : une ligne par question, le détail à l'ouverture ---- */
  const grilleCourante = () => Au.grille(REV.A.signaux, REV.audit.ref, REV.ev, { reperes: REV.A.reperes });
  const TON_G = { 'Conforme': 'is-green', 'Non conforme': 'is-warn', 'À vérifier': 'is-amber', 'À justifier': '', 'Sans objet': 'is-muet' };
  function listeQuestions(items, filtrer, cle) {
    const pb = (x) => x.etat === 'Non conforme';
    const tout = !filtrer || UI.det.has('tout-' + cle);
    const vis = tout ? items : items.filter(pb);
    const themes = [...new Set(vis.map((x) => x.theme))];
    const ligne = (x) => {
      const ouvert = UI.ouverts.has('g:' + x.id);
      const opts = (x.auto ? [['Auto', 'Auto : ' + x.auto]] : [['Auto', 'À justifier']]).concat(['Conforme', 'Non conforme', 'À vérifier', 'Sans objet'].map((e) => [e, e]));
      const sous = x.constats.length ? x.constats.length + ' constat' + (x.constats.length > 1 ? 's' : '') : x.raison || '';
      return '<div class="gq' + (ouvert ? ' is-ouvert' : '') + '"><button type="button" class="gq-ligne" data-gouvrir="' + x.id + '"><span class="etat-g ' + (TON_G[x.etat] || '') + '">' + esc(x.etat) + '</span>' +
        '<span class="gq-txt">' + esc(x.question) + (sous ? '<small>' + esc(sous) + '</small>' : '') + '</span><span class="gq-fl">' + (ouvert ? '−' : '+') + '</span></button>' +
        (ouvert ? '<div class="gq-corps">' + (x.constats.length ? '<ul class="gq-constats">' + x.constats.slice(0, 6).map((s) => '<li><span class="sev ' + s.sev + '">' + s.sev + '</span><span>' + esc(s.constat) +
          '<small>' + esc(s.feuille) + (s.cellules ? ' · ' + esc(String(s.cellules).slice(0, 80)) : '') + '</small></span></li>').join('') + '</ul>' +
          (x.constats.length > 6 ? '<p class="note">… et ' + (x.constats.length - 6) + ' autre(s) dans « Tous les constats techniques ».</p>' : '') : '') +
          (x.id === 'F10' && (REV.A.erreurs || []).length ? '<button type="button" class="lien" data-saut="sec-erreurs">Voir le tableau des erreurs →</button>' : '') +
          '<p class="note">Preuve attendue : ' + esc(x.preuve || '—') + '</p><div class="gq-reponse"><span class="saisie"><select data-gq="' + x.id + '">' +
          opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (((REV.ev.questions[x.id] || {}).etat || 'Auto') === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></span>' +
          '<span class="saisie"><input data-qnote="' + x.id + '" value="' + esc(x.note) + '" placeholder="Votre commentaire : réponse, document vu, réserve…"></span></div></div>' : '') + '</div>';
    };
    const nCach = items.length - vis.length;
    return (vis.length ? themes.map((t) => '<h3 class="kpi-groupe">' + esc(t) + '</h3>' + vis.filter((x) => x.theme === t).map(ligne).join('')).join('') : '<p class="note">Aucun point à traiter.</p>') +
      (filtrer ? '<button type="button" class="lien voir-tout" data-action="toutQ" data-cle="' + cle + '">' + (tout ? 'Ne montrer que les points à traiter' : 'Voir les ' + nCach + ' autres questions (à vérifier, à justifier, conformes)') + '</button>' : '');
  }
  const TYPES_ERR = {
    '#REF!': 'Référence détruite : une ligne, une colonne ou une feuille utilisée par la formule a été supprimée.',
    '#VALUE!': 'Type de donnée incorrect : du texte entre dans un calcul, ou la fonction n\'est pas reconnue.',
    '#DIV/0!': 'Division par zéro.',
    '#N/A': 'Recherche sans résultat (RECHERCHEV, INDEX/EQUIV…).',
    '#NAME?': 'Nom ou fonction inconnus (faute de frappe, nom supprimé, fonction trop récente).',
    '#NUM!': 'Calcul impossible (TRI qui ne converge pas, valeur hors limites).',
    '#NULL!': 'Plages qui ne se croisent pas.',
  };
  const sectionErreurs = () => {
    const E = REV.A.erreurs || [], N = REV.A.nomsCasses || [];
    if (!E.length && !N.length) return '<div class="bandeau is-green">Aucune cellule en erreur (#REF!, #VALUE!, #DIV/0!, #N/A…) et aucun nom défini cassé.</div>';
    const parType = {};
    for (const e of E) parType[e.type] = (parType[e.type] || 0) + 1;
    const rang = (e) => (e.dep && !e.propagee ? 0 : e.propagee ? 2 : 1);
    const tri = E.slice().sort((a, b) => rang(a) - rang(b));
    const ligne = (e) => {
      const impact = e.propagee ? '<span class="chip">reçue d\'une autre cellule</span>'
        : e.dep ? '<span class="chip is-warn">à corriger en priorité</span><small>utilisée par ' + esc(e.deps.join(', ')) + (e.deps.length >= 3 ? '…' : '') + '</small>'
          : '<span class="chip is-amber">isolée</span><small>aucune formule n\'en dépend</small>';
      const fx = [...new Set((e.formule.match(/_xlfn\.(?:_xlws\.)?[A-Z.]+/g) || []).map((x) => x.replace(/_xlfn\.(_xlws\.)?/, '')))];
      const recent = fx.length ? ' Fonction(s) récente(s) d\'Excel 365 (' + esc(fx.join(', ')) + ') : vérifiez la version d\'Excel des lecteurs.' : '';
      return '<tr><td><span class="err-type">' + esc(e.type) + '</span></td><td class="lib"><b class="mono">' + esc(e.feuille + '!' + e.adr) + '</b>' +
        (e.formule && e.formule !== '#REF!' ? '<small class="mono formule">=' + esc(e.formule.replace(/_xlfn\.(_xlws\.)?/g, '').slice(0, 90)) + (e.formule.length > 90 ? '…' : '') + '</small>' : '<small>formule entièrement détruite</small>') + '</td>' +
        '<td class="lib">' + esc(TYPES_ERR[e.type] || 'Erreur Excel.') + recent + '</td><td class="lib impact">' + impact + '</td></tr>';
    };
    const tab = (l) => '<div class="tableau-cadre"><table class="etat erreurs"><thead><tr><th class="g">Erreur</th><th class="g">Cellule et formule</th><th class="g">Ce que cela veut dire</th><th class="g">Impact</th></tr></thead><tbody>' + l.map(ligne).join('') + '</tbody></table></div>';
    return '<div class="chips">' + Object.entries(parType).map(([t, n]) => '<span class="chip is-warn">' + n + ' × ' + esc(t) + '</span>').join('') + (N.length ? '<span class="chip is-amber">' + N.length + ' nom(s) défini(s) cassé(s)</span>' : '') + '</div>' +
      (E.length ? tab(tri.slice(0, 15)) + (tri.length > 15 ? plus('err-plus', 'Voir les ' + (tri.length - 15) + ' autres cellules en erreur', tab(tri.slice(15))) : '') : '') +
      (N.length ? '<p class="note">Noms définis qui pointent vers #REF! : <span class="mono">' + esc(N.slice(0, 12).join(', ')) + (N.length > 12 ? '…' : '') + '</span>. Sans effet tant qu\'aucune formule ne les utilise ; à supprimer.</p>' : '') +
      '<p class="note">Excel propage les erreurs : corrigez d\'abord les cellules « à corriger en priorité », les autres disparaissent souvent avec elles. Lecture des valeurs enregistrées à la dernière sauvegarde du fichier.</p>';
  };
  /* ---- 2 · Modèle : le fichier Excel est-il fiable ? ---- */
  const slug = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '-');
  const ouL = (s) => s.feuille + (s.cellules ? (s.feuille.includes(', ') ? ' · ' : '!') + String(s.cellules) : '');
  const prioChip = (p) => '<span class="prio p-' + slug(p) + '">' + esc(p || '') + '</span>';
  const PRIOS = ['Élevée', 'Moyenne', 'Faible'];
  const icoSuivi = (x) => '<span class="st-i s-' + slug(x || 'Ouvert') + '" aria-hidden="true"></span>';
  const pointsModele = () => Rv.synthese(REV.A).actifs.filter((x) => x.axe < 3).sort((a, b) => PRIOS.indexOf(a.prio) - PRIOS.indexOf(b.prio));
  // filtres de la revue point par point
  const filtrerQA = (L) => {
    const F = UI.qa, q = (F.q || '').toLowerCase();
    return L.filter((s) => (!F.prio || s.prio === F.prio) && (!F.theme || s.theme === F.theme) && (!F.feuille || String(s.feuille).split(', ').includes(F.feuille)) &&
      (F.fermes || s.suivi !== 'Fermé' || s.id === UI.sel) && (!q || (s.titre + ' ' + s.constat + ' ' + s.feuille + ' ' + s.cellules + ' ' + s.id).toLowerCase().includes(q)));
  };
  const detailQA = (s, pos, n) => {
    if (!s) return '<div class="tri-vide"><p>Aucun point pour ces filtres.</p><button type="button" class="lien" data-action="qaRaz">Effacer les filtres</button></div>';
    const statuts = '<div class="vues tri-statuts" role="radiogroup" aria-label="Statut">' + Rv.SUIVIS.map((x, i) => '<button type="button" data-psuivi="' + esc(x) + '" class="' + ((s.suivi || 'Ouvert') === x ? 'is-active' : '') + '" title="Touche ' + (i + 1) + '">' + icoSuivi(x) + x + '</button>').join('') + '</div>';
    return '<div class="tri-actions"><button type="button" class="bouton is-petit" data-pnav="-1"' + (pos <= 0 ? ' disabled' : '') + ' title="Point précédent (↑)">←</button>' + statuts +
      '<button type="button" class="bouton is-petit is-plein" data-pnav="1"' + (pos >= n - 1 ? ' disabled' : '') + ' title="Point suivant (↓)">Suivant →</button></div>' +
      '<div class="tri-d-tete">' + prioChip(s.prio) + '<span class="theme-code">' + esc(s.theme) + '</span><span class="note">' + esc((Rv.THEMES[s.theme] || '').replace(/ \(.*\)$/, '')) + '</span>' +
      '<span class="tri-pos">' + s.id + ' · ' + (pos + 1) + ' / ' + n + '</span></div>' +
      '<h3 class="tri-titre">' + esc(s.titre || '') + '</h3>' +
      '<p class="tri-lieu mono">' + esc(ouL(s)) + '</p>' +
      '<p class="tri-constat">' + esc(s.constat) + '</p>' +
      (s.formule ? '<div><span class="field-label">Formule concernée</span><pre>' + esc(String(s.formule).replace(/_xlfn\.(_xlws\.)?|_xlpm\./g, '')) + '</pre></div>' : '') +
      (s.impact ? '<div><span class="field-label">Pourquoi c\'est important</span><p>' + esc(s.impact) + '</p></div>' : '') +
      '<div><span class="field-label">Que faire</span><p>' + esc(s.reco || '') + '</p></div>' +
      (s.preuve ? '<details class="tri-preuve"><summary>Détail cellule par cellule</summary><pre>' + esc(s.preuve) + '</pre></details>' : '') +
      '<label class="field"><span class="field-label">Réponse du modélisateur</span><textarea class="zone" rows="2" data-reponse="' + s.id + '" placeholder="Réponse reçue, correction apportée…">' + esc(s.reponse || '') + '</textarea></label>' +
      '<p class="note tri-pied"><span>Clavier : ↑ ↓ pour changer de point, 1 à 4 pour le statut (« Fermé » passe au suivant).</span><button type="button" class="lien" data-statut="' + s.id + '">Écarter (faux positif)</button></p>';
  };
  const triQA = (Ltout) => {
    const F = UI.qa, L = filtrerQA(Ltout);
    if (!L.some((s) => s.id === UI.sel)) UI.sel = L.length ? L[0].id : null;
    const pos = L.findIndex((s) => s.id === UI.sel), s = L[pos];
    const nF = Ltout.filter((x) => x.suivi === 'Fermé').length;
    const nP = (p) => Ltout.filter((x) => x.prio === p && x.suivi !== 'Fermé').length;
    const themes = Object.keys(Rv.THEMES).filter((t) => Ltout.some((x) => x.theme === t));
    const feuilles = [...new Set(Ltout.flatMap((x) => String(x.feuille).split(', ')).filter((f) => f && f !== '(classeur)'))].sort();
    const sel = (cle, vide, opts) => '<span class="saisie"><select data-qaf="' + cle + '"><option value="">' + vide + '</option>' + opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (F[cle] === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></span>';
    const barre = '<div class="tri-barre"><div class="tri-filtres"><div class="vues">' + [['', 'Tous'], ...PRIOS.map((p) => [p, p + ' · ' + nP(p)])].map(([v, l]) => '<button type="button" data-qaprio="' + v + '" class="' + (F.prio === v ? 'is-active' : '') + '">' + esc(l) + '</button>').join('') + '</div>' +
      sel('theme', 'Tous les thèmes', themes.map((t) => [t, t + ' · ' + Rv.THEMES[t].replace(/ \(.*\)$/, '')])) + sel('feuille', 'Toutes les feuilles', feuilles.map((f) => [f, f])) +
      '<span class="saisie tri-q"><input type="search" data-qaf="q" placeholder="Rechercher (cellule, mot…)" value="' + esc(F.q || '') + '"></span>' +
      '<label class="tri-case"><input type="checkbox" data-qaf="fermes"' + (F.fermes ? ' checked' : '') + '> fermés (' + nF + ')</label></div></div>';
    let gp = '';
    const liste = L.map((x) => {
      const h = x.prio !== gp ? '<h4 class="tri-groupe">Priorité ' + esc(x.prio.toLowerCase()) + ' · ' + L.filter((y) => y.prio === x.prio).length + '</h4>' : '';
      gp = x.prio;
      return h + '<button type="button" class="tri-l p-' + slug(x.prio) + (x.id === UI.sel ? ' is-sel' : '') + (x.suivi === 'Fermé' ? ' is-ferme' : '') + '" data-psel="' + x.id + '">' +
        '<span class="tri-pt"></span><span class="tri-lt">' + esc(x.titre || x.constat) + '<small>' + esc(ouL(x).slice(0, 70)) + (ouL(x).length > 70 ? '…' : '') + '</small></span>' +
        '<span class="tri-st" title="' + esc(x.suivi) + '">' + icoSuivi(x.suivi) + '</span></button>';
    }).join('');
    return barre + '<div class="tri"><nav class="tri-liste" aria-label="Points de revue">' + (liste || '<p class="note">Aucun point.</p>') + '</nav>' +
      '<section class="tri-detail" aria-live="polite">' + detailQA(s, pos, L.length) + '</section></div>';
  };
  VR.modele = () => {
    const S = Rv.synthese(REV.A), G = grilleCourante();
    const qs = G.familles.filter((F) => F.id !== 'secteur').flatMap((F) => F.items.map((x) => Object.assign({}, x, { theme: F.nom + ' · ' + x.theme })));
    const ko = qs.filter((x) => x.etat === 'Non conforme').length;
    const L = pointsModele();
    const nErr = (REV.A.erreurs || []).length + (REV.A.nomsCasses || []).length;
    return triQA(L) +
      '<div class="tri-annexes">' +
      (nErr ? plus('err-detail', 'Détail des cellules en erreur (' + nErr + ')', sectionErreurs(), 'cellule par cellule, avec les formules qui en dépendent') : '') +
      plus('q-modele', 'Questions sur le modèle · ' + ko + ' non conforme(s)', '<p class="note">Construction du fichier (FAST) et justesse des états (SYSCOHADA), déduites du fichier. Cliquez une question pour voir les preuves ou changer la réponse.</p>' + listeQuestions(qs, true, 'modele'), 'grille FAST et SYSCOHADA') +
      plus('r-registre', 'Vue technique de tous les constats (' + S.actifs.length + ')', UI.det.has('r-registre') ? VR.registre() : '<div data-lazy></div>', 'filtrer par axe et sévérité, annoter, ajouter un constat') + '</div>';
  };
  const ligneC = (x) => '<li class="cliquable" data-paller="' + x.id + '">' + prioChip(x.prio) + '<span><b>' + esc(x.titre || '') + '</b><small>' + esc(ouL(x).slice(0, 90)) + '</small></span></li>';

  /* ---- Synthèse : deux réponses, l'essentiel, les exports ---- */
  VR.synthese = () => {
    const S = Rv.synthese(REV.A), X = REV.audit, ref = X.ref;
    const meca = S.actifs.filter((x) => x.axe < 3 && x.prio === 'Élevée' && x.suivi !== 'Fermé');
    const L = REV.fige ? comparaison() : [];
    const hors = L.filter((x) => x.position === 'dessus' || x.position === 'dessous');
    const alertes = X.regles.filter((r) => r.etat === true && (r.severite === 'Critique' || r.severite === 'Majeur')).slice(0, 5);
    const nbP = (p) => S.actifs.filter((x) => x.axe < 3 && x.prio === p).length;
    const carteV = (vue, q, V, l) => '<button type="button" class="verdict is-' + V.ton + ' cliquable" data-vue-aller="' + vue + '"><span class="verdict-q">' + q + '</span><span class="titre">' + esc(V.verdict) + '</span>' +
      '<span class="note">' + l + '</span><span class="verdict-lien">Voir le détail →</span></button>';
    const secteurTxt = !X.kpis.length ? 'Pas de données sectorielles pour ce référentiel.' : !REV.fige ? 'Données du secteur pas encore figées : la comparaison au marché reste à faire.'
      : hors.length + ' donnée(s) hors de la fourchette du marché, ' + L.filter((x) => x.position === 'nd').length + ' sans donnée de marché, ' + X.regles.filter((r) => r.etat === true).length + ' alerte(s) de cohérence.';
    return '<div class="rapport-tete"><div><span class="eyebrow">Synthèse de la revue</span><span class="note">Les deux réponses de la revue, puis l\'essentiel à corriger et à justifier. Cliquez un point pour l\'ouvrir.</span></div>' +
      '<div class="boutons"><button type="button" class="bouton is-plein" data-action="exportRegistre">Télécharger le rapport Excel</button><button type="button" class="bouton" data-action="exportMd">Résumé texte (.md)</button></div></div>' +
      '<div class="grid-2">' + carteV('modele', 'Le fichier Excel est-il fiable ?', S.modele, nbP('Élevée') + ' point(s) de priorité élevée, ' + nbP('Moyenne') + ' de priorité moyenne.') +
      carteV(REV.fige ? 'marche' : 'indicateurs', 'Le projet tient-il la route ?', S.projet, secteurTxt) + '</div>' +
      '<div class="grid-2 a-retenir">' +
      carte('À corriger dans le fichier', (meca.length ? '<ol class="liste-sev">' + meca.slice(0, 6).map(ligneC).join('') + '</ol>' +
        (meca.length > 6 ? '<button type="button" class="lien voir-tout" data-vue-aller="modele">Voir les ' + (meca.length - 6) + ' autres points de priorité élevée</button>' : '') : '<p class="note">Aucun point de priorité élevée à traiter.</p>')) +
      carte('À justifier sur le projet', (hors.length || alertes.length ? '<ol class="liste-sev">' + hors.slice(0, 5).map((x) => '<li><span class="chip is-amber">' + POS[x.position][0] + '</span><span>' + esc(x.libelle) + ' : ' + esc(Au.formater(x.v, x.unite)) +
        '<small>marché ' + esc((x.marche.bas != null ? Au.formater(x.marche.bas, x.unite) : '…') + ' – ' + (x.marche.haut != null ? Au.formater(x.marche.haut, x.unite) : '…')) + (x.marche.source ? ' · ' + esc(x.marche.source) : '') + '</small></span></li>').join('') +
        alertes.map((r) => '<li>' + prioChip(({ Critique: 'Élevée', Majeur: 'Moyenne' })[r.severite] || 'Faible') + '<span>' + esc(r.texte) + '</span></li>').join('') + '</ol>' : '<p class="note">' + (REV.fige ? 'Rien à signaler sur les données comparées.' : 'Figez les données du secteur pour les comparer au marché.') + '</p>')) + '</div>';
  };
  VR.risques = () => {
    const X = REV.audit, ref = X.ref;
    if (!ref.risques.length) return '<p class="note">Ce référentiel ne contient pas de matrice des risques. Importez votre référentiel pour l\'ajouter.</p>';
    const cats = [...new Set(ref.risques.map((r) => r.categorie))];
    return '<p class="note">Pour chaque risque : ce que dit le modèle (indicateurs liés), les mitigants attendus, puis votre évaluation. Un risque « non couvert » pèse sur le verdict du projet.</p>' +
      '<div class="risques">' + ref.risques.map((r) => {
        const e = REV.ev.risques[r.id] || {};
        const ks = r.indicateurs.map((id) => X.parId[id]).filter(Boolean);
        return '<article class="risque"><header><span class="chip">' + esc(r.categorie) + '</span><span class="chip ' + (r.importance === 'Haute' ? 'is-warn' : '') + '">importance ' + esc(r.importance.toLowerCase()) + '</span>' +
          '<span class="saisie risque-eval"><select data-risque="' + r.id + '" class="' + tonR(e.etat) + '">' + EVAL_R.map((x) => '<option' + ((e.etat || 'À évaluer') === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></span></header>' +
          '<p class="risque-txt">' + esc(r.risque) + '</p><div class="grid-2"><div><span class="field-label">Ce que dit le modèle</span>' +
          (ks.length ? '<ul class="bm-kpis-l">' + ks.map((k) => '<li>' + puce(k.statut) + esc(k.libelle) + ' : <b>' + esc(fK(k)) + '</b></li>').join('') + '</ul>' : '<p class="note">Aucun indicateur lié : à documenter.</p>') +
          '</div><div><span class="field-label">Mitigants attendus</span><ul class="bm-kpis-l">' + r.mitigants.map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul></div></div>' +
          '<textarea class="zone" rows="2" data-rnote="' + r.id + '" placeholder="Mitigants constatés, documents vus, réserve…">' + esc(e.note || '') + '</textarea></article>';
      }).join('') + '</div>' + (cats.length ? '' : '');
  };
  VR.sensibilites = () => {
    const X = REV.audit;
    if (!X.sensibilites.length) return '<p class="note">Ce référentiel ne liste pas de tests de sensibilité.</p>';
    return '<p class="note">Tests attendus par le référentiel. « Repéré » signifie qu\'un libellé correspondant existe dans le classeur : vérifiez que le test est réellement calculé, puis reportez son résultat (DSCR minimum, TRI…).</p>' +
      carte('Tests de sensibilité et points morts', '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Test</th><th class="g">Dans le modèle</th><th class="g">Résultat</th><th class="g">Commentaire</th></tr></thead><tbody>' +
        X.sensibilites.map((t) => {
          const e = REV.ev.sens[t.id] || {};
          return '<tr><td class="lib"><b>' + esc(t.test) + '</b><br><span class="note">' + esc(t.description) + '</span></td><td class="lib">' + (t.trouve.length ? '<span class="chip is-green">repéré</span><br><span class="note mono">' + esc(t.trouve.slice(0, 3).join(', ')) + '</span>' : '<span class="chip is-amber">non repéré</span>') + '</td>' +
            '<td><span class="saisie"><input data-sres="' + t.id + '" value="' + esc(e.resultat || '') + '" placeholder="ex. DSCR min 1,18"></span></td><td><span class="saisie"><input data-snote="' + t.id + '" value="' + esc(e.note || '') + '"></span></td></tr>';
        }).join('') + '</tbody></table></div>');
  };
  VR.registre = () => {
    const A = REV.A, F = UI.filtre;
    const q = F.q.toLowerCase();
    const liste = A.signaux.filter((s) => (F.axe === '' || s.axe === +F.axe) && (!F.sev || s.sev === F.sev) && (!F.statut || s.statut === F.statut) &&
      (!q || (s.constat + ' ' + s.feuille + ' ' + s.cellules + ' ' + s.regle + ' ' + s.id).toLowerCase().includes(q)));
    const sel = (id, opts, v) => '<span class="saisie"><select data-filtre="' + id + '">' + opts.map(([val, l]) => '<option value="' + val + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></span>';
    const filtres = '<div class="filtres">' + sel('axe', [['', 'Tous les axes'], ...Rv.AXES.map((a, i) => [i, 'Axe ' + (i + 1) + ' · ' + a])], F.axe) +
      sel('sev', [['', 'Toutes sévérités'], ...Rv.SEVERITES.map((s) => [s, s])], F.sev) + sel('statut', [['', 'Tous statuts'], ['actif', 'Actifs'], ['écarté', 'Écartés']], F.statut) +
      '<span class="saisie"><input type="search" data-filtre="q" placeholder="Rechercher…" value="' + esc(F.q) + '"></span><span class="chip">' + liste.length + ' / ' + A.signaux.length + '</span>' +
      '<button type="button" class="bouton is-petit" data-action="ajout">' + (REV.ajout ? 'Annuler' : '+ Ajouter un constat') + '</button></div>';
    const ajout = REV.ajout ? carte('Nouveau constat (analyste)', '<div class="grid-4">' +
      '<label class="field"><span class="field-label">Axe</span><span class="saisie"><select id="ajAxe">' + Rv.AXES.map((a, i) => '<option value="' + i + '">' + (i + 1) + ' · ' + esc(a) + '</option>').join('') + '</select></span></label>' +
      '<label class="field"><span class="field-label">Sévérité</span><span class="saisie"><select id="ajSev">' + Rv.SEVERITES.map((s) => '<option' + (s === 'Majeur' ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></span></label>' +
      '<label class="field"><span class="field-label">Feuille</span><span class="saisie"><select id="ajFeuille"><option>(classeur)</option>' + A.feuilles.map((f) => '<option>' + esc(f) + '</option>').join('') + '</select></span></label>' +
      '<label class="field"><span class="field-label">Cellule(s)</span><span class="saisie"><input id="ajCell" placeholder="ex. K12:T12"></span></label></div>' +
      '<div class="grid-2"><label class="field"><span class="field-label">Constat</span><textarea class="zone" id="ajConstat" rows="2"></textarea></label>' +
      '<label class="field"><span class="field-label">Recommandation</span><textarea class="zone" id="ajReco" rows="2"></textarea></label></div>' +
      '<div class="grid-2"><label class="field"><span class="field-label">Règle ou référence</span><span class="saisie"><input id="ajRegle" placeholder="FAST 3.02-01, SYSCOHADA…"></span></label></div>' +
      '<div class="boutons"><button type="button" class="bouton is-plein" data-action="ajoutOk">Ajouter au registre</button></div>') : '';
    const items = liste.map((s) => {
      const ouvert = UI.ouverts.has(s.id);
      return '<article class="constat' + (s.statut === 'écarté' ? ' is-ecarte' : '') + '"><div class="constat-tete" data-ouvrir="' + s.id + '"><span class="constat-id">' + s.id + '</span><span class="sev ' + s.sev + '">' + s.sev + '</span>' +
        '<span class="constat-txt">' + esc(s.constat) + '<small>' + esc(s.feuille) + (s.cellules ? ' · ' + esc(s.cellules) : '') + '</small></span><span class="constat-axe">Axe ' + (s.axe + 1) + '<br>' + esc(s.regle) + '</span></div>' +
        (ouvert ? '<div class="constat-corps"><dl><dt>Feuille</dt><dd>' + esc(s.feuille) + '</dd>' + (s.cellules ? '<dt>Cellule(s)</dt><dd class="mono">' + esc(s.cellules) + '</dd>' : '') +
          '<dt>Règle</dt><dd>' + esc(s.regle) + '</dd>' + (s.impact ? '<dt>Pourquoi</dt><dd>' + esc(s.impact) + '</dd>' : '') + '<dt>Recommandation</dt><dd>' + esc(s.reco) + '</dd>' +
          (s.formule ? '<dt>Formule</dt><dd><pre>' + esc(s.formule) + '</pre></dd>' : '') + (s.preuve ? '<dt>Détail</dt><dd><pre>' + esc(s.preuve) + '</pre></dd>' : '') +
          '<dt>Note analyste</dt><dd><textarea class="zone" data-note="' + s.id + '" rows="2" placeholder="Qualification, chiffrage, réponse du modélisateur…">' + esc(s.note) + '</textarea></dd>' +
          '<dt>Sévérité</dt><dd><span class="saisie" style="max-width:180px"><select data-sev="' + s.id + '">' + Rv.SEVERITES.map((x) => '<option' + (x === s.sev ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></span></dd></dl>' +
          '<div class="boutons"><button type="button" class="bouton is-petit" data-statut="' + s.id + '">' + (s.statut === 'écarté' ? 'Rétablir' : 'Écarter (faux positif)') + '</button></div></div>' : '') + '</article>';
    }).join('');
    return filtres + ajout + '<div class="registre">' + (items || '<p class="note">Aucun constat pour ces filtres.</p>') + '</div>' + plus('chaleur', 'Carte de chaleur par feuille', VR.chaleur());
  };
  VR.chaleur = () => {
    const S = Rv.synthese(REV.A);
    const max = Math.max(1, ...Object.values(S.carte).flatMap((v) => v.slice(0, 4)));
    const fond = (n) => (n ? 'background:rgba(166,58,46,' + (0.08 + 0.5 * n / max).toFixed(2) + ');color:' + (n / max > 0.55 ? '#fff' : 'var(--warn)') : 'color:var(--muted-2)');
    const lignes = Object.entries(S.carte).sort((a, b) => b[1][4] - a[1][4] || (b[1][0] + b[1][1] + b[1][2] + b[1][3]) - (a[1][0] + a[1][1] + a[1][2] + a[1][3]));
    return carte('Carte de chaleur · nombre de constats actifs par feuille et par axe',
      '<div class="tableau-cadre"><table class="etat chaleur"><thead><tr><th class="g">Feuille</th>' + Rv.AXES.map((a, i) => '<th style="text-align:center">Axe ' + (i + 1) + '<br><span style="text-transform:none;letter-spacing:0">' + esc(a) + '</span></th>').join('') + '<th style="text-align:center">Total</th><th style="text-align:center">Critiques + majeurs</th></tr></thead><tbody>' +
      lignes.map(([f, v]) => '<tr><td class="lib">' + esc(f) + '</td>' + v.slice(0, 4).map((n) => '<td class="n" style="' + fond(n) + '">' + (n || '·') + '</td>').join('') +
        '<td class="n">' + (v[0] + v[1] + v[2] + v[3]) + '</td><td class="n" style="' + (v[4] ? 'color:var(--warn)' : 'color:var(--muted-2)') + '">' + (v[4] || '·') + '</td></tr>').join('') +
      '</tbody></table></div>' + (lignes.length ? '<p class="note">Le risque se concentre sur <strong>' + esc(lignes[0][0]) + '</strong>.</p>' : ''));
  };
  // prochaine action conseillée, selon l'avancement de la revue
  function prochaine() {
    const L = pointsModele(), ouv = (p) => L.filter((x) => x.prio === p && x.suivi === 'Ouvert').length;
    if (ouv('Élevée')) return { txt: 'Traiter les ' + ouv('Élevée') + ' point(s) de priorité élevée', prio: 'Élevée' };
    const lus = REV.audit.kpis.filter((k) => k.statut !== 'manquant');
    if (lus.length && !REV.fige) { const nv = lus.filter((k) => !k.valide).length; return { txt: nv ? 'Vérifier les ' + nv + ' données du secteur' : 'Figer les données du secteur', vue: 'indicateurs' }; }
    if (REV.fige && !comparaison().some((x) => x.position !== 'nd')) return { txt: 'Saisir les données de marché', vue: 'marche' };
    if (ouv('Moyenne')) return { txt: 'Traiter les ' + ouv('Moyenne') + ' point(s) de priorité moyenne', prio: 'Moyenne' };
    return { txt: 'Télécharger le rapport Excel', action: 'exportRegistre' };
  }
  function pilote() {
    if (!REV.A) return '';
    const L = pointsModele(), nT = L.filter((x) => x.suivi !== 'Ouvert').length, V = Rv.synthese(REV.A).modele, P = prochaine();
    const lus = REV.audit.kpis.filter((k) => k.statut !== 'manquant'), nOk = lus.filter((k) => k.valide).length;
    const etape = (vue, l, v, pct) => '<button type="button" class="pil-etape' + (UI.vueR === vue ? ' is-ici' : '') + '" data-vue-aller="' + vue + '"><span class="pil-l">' + l + '</span><span class="pil-v">' + v + '</span>' +
      (pct != null ? '<span class="progres"><span style="width:' + pct + '%"></span></span>' : '') + '</button>';
    return '<div class="pilote"><div class="pil-fichier"><b>' + esc(REV.fichier) + '</b><span>' + esc(NOMS_COURTS[REV.refId] || refCourant().nom) + ' · ' + esc(REV.finalite) +
      ' · <button type="button" class="lien" data-vue-aller="depot">changer</button></span><span class="pil-verdict is-' + V.ton + '">' + esc(V.verdict) + '</span></div>' +
      '<div class="pil-etapes">' + etape('modele', 'Points de revue', nT + ' / ' + L.length + ' traités', L.length ? Math.round(100 * nT / L.length) : 0) +
      (lus.length ? etape('indicateurs', 'Données du secteur', REV.fige ? 'figées' : nOk + ' / ' + lus.length + ' vérifiées', REV.fige ? 100 : Math.round(100 * nOk / lus.length)) +
        etape('marche', 'Comparaison marché', REV.fige ? comparaison().filter((x) => x.position !== 'nd').length + ' / ' + comparaison().length + ' comparées' : 'après le figeage', REV.fige ? Math.round(100 * comparaison().filter((x) => x.position !== 'nd').length / Math.max(1, comparaison().length)) : null) : '') +
      '</div><button type="button" class="bouton is-plein pil-suite" data-prochaine>' + esc(P.txt) + ' →</button></div>';
  }
  function rendreRevoir() {
    const el = $('#outil-revoir');
    if ((!REV.A && UI.vueR !== 'depot') || !['depot', 'modele', 'indicateurs', 'marche', 'synthese'].includes(UI.vueR)) UI.vueR = REV.A ? 'synthese' : 'depot';
    const lst0 = el.querySelector('.tri-liste'), haut = lst0 ? lst0.scrollTop : 0;
    el.innerHTML = pilote() + VR[UI.vueR]();
    const lst = el.querySelector('.tri-liste');
    if (lst) {
      lst.scrollTop = haut;
      if (UI.voirSel) { const b = lst.querySelector('.is-sel'); if (b) b.scrollIntoView({ block: 'nearest' }); }
    }
    UI.voirSel = false;
  }
  async function analyserFichier(f) {
    if (!f) return;
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) return toast('Format non pris en charge : déposez un .xlsx ou un .xlsm (pas de .xls ancien format).');
    const el = $('#outil-revoir');
    el.insertAdjacentHTML('afterbegin', '<div class="bandeau is-accent" id="enCours">Analyse de « ' + esc(f.name) + ' »… (un grand classeur peut demander une minute)</div>');
    await new Promise((r) => setTimeout(r, 40));
    try {
      const C = await Rv.lireClasseur(new Uint8Array(await f.arrayBuffer()));
      REV.C = C; REV.fichier = f.name; REV.sur = {}; REV.ev = { kpis: {}, risques: {}, sens: {}, questions: {} };
      relancer();
      REV.fige = null; UI.vueR = 'synthese'; UI.ouverts.clear(); UI.qa = { prio: '', theme: '', feuille: '', q: '', fermes: false }; UI.sel = null;
      rendre();
    } catch (err) {
      const b = $('#enCours'); if (b) b.remove();
      toast('Lecture impossible : ' + err.message);
      console.error(err);
    }
  }
  function relancer() {
    REV.A = Rv.analyser(REV.C, { externe: REV.externe, profil: refCourant().profil });
    auditer();
  }
  // audit sectoriel : recalculé à chaque correction d'indicateur, sans relire le classeur
  function auditer() {
    if (!REV.C) return;
    const avant = Object.fromEntries(REV.A.signaux.filter((x) => x.id.startsWith('S-')).map((x) => [x.id, x]));
    REV.audit = Au.auditer(REV.C, refCourant(), REV.sur);
    for (const k of REV.audit.kpis) if (REV.ev.kpis[k.id] && REV.ev.kpis[k.id].valide) k.valide = true;
    REV.A.signaux = REV.A.signaux.filter((x) => !x.id.startsWith('S-')).concat(REV.audit.signaux.map((x) => Object.assign({ statut: 'actif', note: '' }, x,
      avant[x.id] ? { statut: avant[x.id].statut, note: avant[x.id].note, suivi: avant[x.id].suivi, reponse: avant[x.id].reponse, sev: avant[x.id].sevManuelle ? avant[x.id].sev : x.sev, sevManuelle: avant[x.id].sevManuelle, prio: avant[x.id].sevManuelle ? avant[x.id].prio : undefined } : {})).map(Rv.qualifier));
  }
  function rafraichirAudit() { auditer(); sousVues(); rendreRevoir(); }
  async function importerReferentiel(f) {
    if (!f) return;
    try {
      const r = await Au.lireReferentiel(new Uint8Array(await f.arrayBuffer()), f.name);
      const msgs = Au.valider(r);
      REFS['imp:' + r.id] = r; REV.refId = 'imp:' + r.id; sauverRefs();
      if (REV.C) relancer();
      sousVues(); rendreRevoir();
      toast('Référentiel « ' + r.nom + ' » importé : ' + (r.indicateurs.length + r.calculs.length) + ' indicateurs, ' + r.regles.length + ' règles, ' + r.questions.length + ' questions' + (msgs.length ? ' (' + msgs.length + ' point(s) à corriger)' : '') + '.');
    } catch (err) { toast('Import impossible : ' + err.message); console.error(err); }
  }
  const revEl = $('#outil-revoir');
  revEl.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.dataset || !d.dataset.d) return;
    d.open ? UI.det.add(d.dataset.d) : UI.det.delete(d.dataset.d);
    if (d.open && d.querySelector(':scope > .plus-corps > [data-lazy]')) rendreRevoir();   // contenu construit à l'ouverture
  }, true);
  const confirme = (id) => { (REV.ev.kpis[id] = REV.ev.kpis[id] || {}).valide = true; };   // une valeur corrigée est une valeur vérifiée
  function changerRef(id) {
    REV.refId = id; REV.fige = null; REV.sur = {}; REV.ev = { kpis: {}, risques: {}, sens: {}, questions: {} };
    if (REV.C) { relancer(); toast('Revue relancée pour le secteur « ' + (NOMS_COURTS[id] || refCourant().nom) + ' ».'); }
    sousVues(); rendreRevoir();
  }
  function changerFinalite(f) {
    REV.finalite = f; REV.externe = FINALITES.find(([x]) => x === f)[1];
    if (REV.C) { relancer(); toast('Revue relancée pour : ' + f + '.'); }
    sousVues(); rendreRevoir();
  }
  revEl.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'revFichier') analyserFichier(t.files[0]);
    else if (t.id === 'revFinalite') changerFinalite(t.value);
    else if (t.id === 'revRef') changerRef(t.value);
    else if (t.id === 'refFichier') importerReferentiel(t.files[0]);
    else if (t.dataset.cand !== undefined) { REV.sur[t.dataset.cand] = { candidat: +t.value }; confirme(t.dataset.cand); rafraichirAudit(); }
    else if (t.dataset.adr !== undefined) { if (t.value.trim()) { REV.sur[t.dataset.adr] = { adresse: t.value.trim() }; confirme(t.dataset.adr); rafraichirAudit(); if (REV.audit.parId[t.dataset.adr].mode !== 'analyste') toast('Cellule introuvable ou non numérique : ' + t.value); } }
    else if (t.dataset.val !== undefined) {
      const v = parseFloat(String(t.value).replace(/\s/g, '').replace(',', '.'));
      if (isFinite(v)) { REV.sur[t.dataset.val] = { valeur: v, source: 'Saisie de l\'analyste' }; confirme(t.dataset.val); rafraichirAudit(); } else if (!t.value.trim()) { delete REV.sur[t.dataset.val]; rafraichirAudit(); }
    } else if (t.dataset.valide !== undefined) { (REV.ev.kpis[t.dataset.valide] = REV.ev.kpis[t.dataset.valide] || {}).valide = t.checked; REV.audit.parId[t.dataset.valide].valide = t.checked; }
    else if (t.dataset.risque !== undefined) { (REV.ev.risques[t.dataset.risque] = REV.ev.risques[t.dataset.risque] || {}).etat = t.value; t.className = tonR(t.value); }
    else if (t.dataset.gq !== undefined) { const e = (REV.ev.questions[t.dataset.gq] = REV.ev.questions[t.dataset.gq] || {}); if (t.value === 'Auto') delete e.etat; else e.etat = t.value; rendreRevoir(); }
    else if (t.dataset.qetat !== undefined) { (REV.ev.questions[t.dataset.qetat] = REV.ev.questions[t.dataset.qetat] || {}).etat = t.value; t.className = tonQ(t.value); }
    else if (t.dataset.filtre && t.dataset.filtre !== 'q') { UI.filtre[t.dataset.filtre] = t.value; rendreRevoir(); }
    else if (t.dataset.sev) { const s = REV.A.signaux.find((x) => x.id === t.dataset.sev); s.sev = t.value; s.sevManuelle = true; s.prio = ({ Critique: 'Élevée', Majeur: 'Moyenne' })[t.value] || 'Faible'; sousVues(); rendreRevoir(); }
    else if (t.dataset.suivi) { const s = REV.A.signaux.find((x) => x.id === t.dataset.suivi); s.suivi = t.value; if (t.value === 'Fermé' && !s.dateReponse) s.dateReponse = new Date().toLocaleDateString('fr-FR'); sousVues(); rendreRevoir(); }
    else if (t.dataset.qaf && t.dataset.qaf !== 'q') { UI.qa[t.dataset.qaf] = t.type === 'checkbox' ? t.checked : t.value; UI.voirSel = true; rendreRevoir(); }
  });
  revEl.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.qaf === 'q') {
      UI.qa.q = t.value;
      const pos = t.selectionStart;
      rendreRevoir();
      const n = revEl.querySelector('[data-qaf="q"]'); n.focus(); n.setSelectionRange(pos, pos);
    } else if (t.dataset.filtre === 'q') {
      UI.filtre.q = t.value;
      const pos = t.selectionStart;
      rendreRevoir();
      const n = revEl.querySelector('[data-filtre="q"]'); n.focus(); n.setSelectionRange(pos, pos);
    } else if (t.dataset.note) { REV.A.signaux.find((x) => x.id === t.dataset.note).note = t.value; }
    else if (t.dataset.reponse) { const s = REV.A.signaux.find((x) => x.id === t.dataset.reponse); s.reponse = t.value; if (!s.dateReponse && t.value.trim()) s.dateReponse = new Date().toLocaleDateString('fr-FR'); }
    else if (t.dataset.knote !== undefined) (REV.ev.kpis[t.dataset.knote] = REV.ev.kpis[t.dataset.knote] || {}).note = t.value;
    else if (t.dataset.rnote !== undefined) (REV.ev.risques[t.dataset.rnote] = REV.ev.risques[t.dataset.rnote] || {}).note = t.value;
    else if (t.dataset.sres !== undefined) (REV.ev.sens[t.dataset.sres] = REV.ev.sens[t.dataset.sres] || {}).resultat = t.value;
    else if (t.dataset.snote !== undefined) (REV.ev.sens[t.dataset.snote] = REV.ev.sens[t.dataset.snote] || {}).note = t.value;
    else if (t.dataset.qnote !== undefined) (REV.ev.questions[t.dataset.qnote] = REV.ev.questions[t.dataset.qnote] || {}).note = t.value;
  });
  revEl.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-ouvrir],[data-statut],[data-action],[data-vue-aller],[data-kouvrir],[data-kreset],[data-ref],[data-finalite],[data-valide-btn],[data-section],[data-mouvrir],[data-gouvrir],[data-saut],[data-qaprio],[data-psel],[data-psuivi],[data-pnav],[data-prochaine],[data-paller]');
    if (!t) return;
    if (t.dataset.psel) { UI.sel = t.dataset.psel; rendreRevoir(); return; }
    if (t.dataset.pnav) { naviguerQA(+t.dataset.pnav); return; }
    if (t.dataset.psuivi) { suiviQA(t.dataset.psuivi); return; }
    if (t.dataset.paller) { UI.vueR = 'modele'; UI.sel = t.dataset.paller; UI.qa = { prio: '', theme: '', feuille: '', q: '', fermes: true }; UI.voirSel = true; rendre(); window.scrollTo({ top: 0 }); return; }
    if (t.dataset.prochaine !== undefined) {
      const P = prochaine();
      if (P.action === 'exportRegistre') return exporterRegistre();
      if (P.prio) { UI.qa = { prio: P.prio, theme: '', feuille: '', q: '', fermes: false }; UI.sel = null; UI.vueR = 'modele'; }
      else UI.vueR = P.vue;
      UI.voirSel = true; rendre(); window.scrollTo({ top: 0 }); return;
    }
    if (t.dataset.qaprio !== undefined) { UI.qa.prio = t.dataset.qaprio; UI.voirSel = true; rendreRevoir(); return; }
    if (t.dataset.saut) { const c = revEl.querySelector('#' + t.dataset.saut); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.dataset.ref) { if (t.dataset.ref !== REV.refId) changerRef(t.dataset.ref); return; }
    if (t.dataset.finalite) { if (t.dataset.finalite !== REV.finalite) changerFinalite(t.dataset.finalite); return; }
    if (t.dataset.valideBtn) {
      const id = t.dataset.valideBtn, e2 = (REV.ev.kpis[id] = REV.ev.kpis[id] || {});
      e2.valide = !e2.valide; REV.audit.parId[id].valide = e2.valide; UI.ouverts.delete('k:' + id);
      sousVues(); rendreRevoir(); return;
    }
    if (t.dataset.mouvrir) { const id = 'm:' + t.dataset.mouvrir; UI.ouverts.has(id) ? UI.ouverts.delete(id) : UI.ouverts.add(id); rendreRevoir(); return; }
    if (t.dataset.gouvrir) { const id = 'g:' + t.dataset.gouvrir; UI.ouverts.has(id) ? UI.ouverts.delete(id) : UI.ouverts.add(id); rendreRevoir(); return; }
    if (t.dataset.section) {
      UI.det.add(t.dataset.section); rendreRevoir();
      const d = revEl.querySelector('[data-d="' + t.dataset.section + '"]'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (t.dataset.vueAller) { UI.vueR = t.dataset.vueAller; rendre(); window.scrollTo({ top: 0 }); return; }
    if (t.dataset.kouvrir) { const id = 'k:' + t.dataset.kouvrir; UI.ouverts.has(id) ? UI.ouverts.delete(id) : UI.ouverts.add(id); rendreRevoir(); return; }
    if (t.dataset.kreset) { delete REV.sur[t.dataset.kreset]; rafraichirAudit(); return; }
    if (t.dataset.ouvrir) { const id = t.dataset.ouvrir; UI.ouverts.has(id) ? UI.ouverts.delete(id) : UI.ouverts.add(id); rendreRevoir(); return; }
    if (t.dataset.statut) { const s = REV.A.signaux.find((x) => x.id === t.dataset.statut); s.statut = s.statut === 'écarté' ? 'actif' : 'écarté'; sousVues(); rendreRevoir(); return; }
    const a = t.dataset.action;
    if (a === 'refTrame') { const r = refCourant(); telecharger(await Au.versClasseur(r, marcheRef()), 'Referentiel_' + r.id.replace(/[^\w-]+/g, '_') + '.xlsx', XLSX); return; }
    if (a === 'refRetirer') { delete REFS[REV.refId]; REV.refId = 'generique'; REV.fige = null; sauverRefs(); if (REV.C) relancer(); sousVues(); rendreRevoir(); return; }
    if (a === 'figer') {
      const nv = aVerifier();
      if (nv && !(await demander(nv + ' donnée(s) ne sont pas encore vérifiées. Les figer telles quelles ?', { ok: 'Figer quand même' }))) return;
      REV.fige = { date: new Date().toLocaleDateString('fr-FR'), kpis: REV.audit.kpis.filter((k) => k.statut !== 'manquant').map((k) => ({ id: k.id, bloc: k.bloc, libelle: k.libelle, unite: k.unite, v: k.v,
        repere: Au.seuilTexte(k) || '', ou: k.mode === 'analyste' ? 'correction de l\'analyste' : k.type === 'calcul' ? 'calculé' : k.source && k.source.ref ? k.source.ref : '' })) };
      UI.vueR = 'marche'; rendre(); window.scrollTo({ top: 0 }); return;
    }
    if (a === 'defiger') { REV.fige = null; sousVues(); rendreRevoir(); return; }
    if (a === 'qaRaz') { UI.qa = { prio: '', theme: '', feuille: '', q: '', fermes: false }; rendreRevoir(); return; }
    if (a === 'toutQ') { const k = 'tout-' + t.dataset.cle; UI.det.has(k) ? UI.det.delete(k) : UI.det.add(k); rendreRevoir(); return; }
    if (a === 'mEnregistrer' || a === 'mEffacer') {
      const id = t.dataset.id, k = REV.fige.kpis.find((x) => x.id === id), loc = (MARCHE_LOC[REV.refId] = MARCHE_LOC[REV.refId] || {});
      if (a === 'mEffacer') loc[id] = { bas: null, central: null, haut: null, source: '', date: '' };
      else {
        const tr = t.closest('tr'), val = (c) => tr.querySelector('[data-m="' + c + '"]').value;
        const o = { bas: lireMarche(val('bas'), k.unite), central: lireMarche(val('central'), k.unite), haut: lireMarche(val('haut'), k.unite), source: val('source').trim(), date: val('date').trim() };
        if ([o.bas, o.central, o.haut].includes(undefined)) return toast('Saisissez des nombres (ex. 0,8 ou 19 %).');
        if (o.bas != null && o.haut != null && o.bas > o.haut) return toast('Le bas de fourchette dépasse le haut.');
        loc[id] = o;
      }
      sauverMarche(); UI.ouverts.delete('m:' + id); rendreRevoir(); return;
    }
    if (a === 'toutValider') {
      for (const k of REV.audit.kpis) if (k.statut !== 'manquant') { (REV.ev.kpis[k.id] = REV.ev.kpis[k.id] || {}).valide = true; k.valide = true; }
      sousVues(); rendreRevoir(); return;
    }
    if (a === 'ajout') { REV.ajout = !REV.ajout; rendreRevoir(); }
    else if (a === 'ajoutOk') {
      const constat = $('#ajConstat').value.trim();
      if (!constat) return toast('Décrivez le constat.');
      const n = REV.A.signaux.filter((s) => s.id.startsWith('A-')).length + 1;
      REV.A.signaux.push({ id: 'A-' + String(n).padStart(2, '0'), axe: +$('#ajAxe').value, sev: $('#ajSev').value, feuille: $('#ajFeuille').value, cellules: $('#ajCell').value.trim(),
        constat, reco: $('#ajReco').value.trim(), regle: $('#ajRegle').value.trim() || 'Analyste', statut: 'actif', note: '' });
      Rv.qualifier(REV.A.signaux[REV.A.signaux.length - 1]);
      REV.ajout = false; sousVues(); rendreRevoir(); toast('Constat ajouté.');
    } else if (a === 'exportRegistre') exporterRegistre();
    else if (a === 'exportMd') {
      const md = Rv.markdown(REV.A, { fichier: REV.fichier, date: new Date().toLocaleDateString('fr-FR'), finalite: REV.finalite, referentiel: REV.audit.ref.nom, sections: mdMarche().concat(Au.markdownGrille(grilleCourante()), [''], Au.sectionsMarkdown(REV.audit, REV.ev)) });
      telecharger(new TextEncoder().encode(md), 'Synthese_revue_' + REV.fichier.replace(/\.[^.]+$/, '') + '.md', 'text/markdown');
    }
  });
  // revue point par point : passer d'un point à l'autre, changer le statut
  function naviguerQA(d) {
    const L = filtrerQA(pointsModele()), i = L.findIndex((s) => s.id === UI.sel), j = Math.max(0, Math.min(L.length - 1, i + d));
    if (L[j]) { UI.sel = L[j].id; UI.voirSel = true; rendreRevoir(); }
  }
  function suiviQA(v) {
    const s = REV.A.signaux.find((x) => x.id === UI.sel);
    if (!s) return;
    const L = filtrerQA(pointsModele()), i = L.findIndex((x) => x.id === s.id);
    s.suivi = v;
    if (v === 'Fermé' && !s.dateReponse) s.dateReponse = new Date().toLocaleDateString('fr-FR');
    if (v === 'Fermé') { const n = L[i + 1] || L[i - 1]; if (n && n.id !== s.id) UI.sel = n.id; }
    UI.voirSel = true; sousVues(); rendreRevoir();
  }
  document.addEventListener('keydown', (e) => {
    if (UI.outil !== 'revoir' || UI.vueR !== 'modele' || !REV.A || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable]') || !$('#aide').hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); naviguerQA(1); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); naviguerQA(-1); }
    else if (/^[1-4]$/.test(e.key)) { e.preventDefault(); suiviQA(Rv.SUIVIS[+e.key - 1]); }
  });
  const pctEcart = (e) => (e == null ? '' : Math.round(e * 1000) / 10);
  const feuilleMarche = () => ({ nom: 'Comparaison_marche', largeurs: [16, 26, 40, 12, 14, 22, 12, 12, 12, 40, 12, 22, 14],
    lignes: [['id', 'Bloc', 'Donnée', 'Unité', 'Valeur figée', 'Lue dans le fichier', 'Marché bas', 'Marché central', 'Marché haut', 'Source marché', 'Date', 'Position', 'Écart / central (%)'],
      ...(REV.fige ? comparaison() : []).map((x) => { const M = x.marche || {}, b = (REV.audit.ref.blocs || []).find((y) => y.id === x.bloc);
        return [x.id, b ? b.libelle : x.bloc, x.libelle, x.unite, x.v, x.ou, M.bas ?? '', M.central ?? '', M.haut ?? '', M.source || '', M.date || '', POS[x.position][0], pctEcart(x.ecart)]; })] });
  const mdMarche = () => {
    if (!REV.fige) return ['## Comparaison avec le marché', '', 'Données du secteur non figées : comparaison non faite.', ''];
    const l = ['## Comparaison avec le marché', '', 'Données figées le ' + REV.fige.date + '.', '', '| Donnée | Modèle | Marché (bas – haut) | Source | Position |', '|---|---|---|---|---|'];
    for (const x of comparaison()) { const M = x.marche || {}; l.push('| ' + x.libelle + ' | ' + Au.formater(x.v, x.unite) + ' | ' + (aMarche(M) ? (M.bas != null ? Au.formater(M.bas, x.unite) : '…') + ' – ' + (M.haut != null ? Au.formater(M.haut, x.unite) : '…') : '') + ' | ' + (M.source || '') + ' | ' + POS[x.position][0] + ' |'); }
    return l.concat(['']);
  };
  async function exporterRegistre() {
    if (!REV.A) return;
    const o = await Rv.exporterRegistre(REV.A, { fichier: REV.fichier, date: new Date().toLocaleDateString('fr-FR'), finalite: REV.finalite, referentiel: REV.audit.ref.nom,
      feuilles: Au.feuillesExport(REV.audit, REV.ev).filter((f) => f.nom !== 'Checklist').concat(Au.feuilleGrille(grilleCourante()), [feuilleMarche()]) });
    telecharger(o, 'Revue_' + REV.fichier.replace(/\.[^.]+$/, '') + '.xlsx', XLSX);
  }
  ['dragenter', 'dragover'].forEach((ev) => revEl.addEventListener(ev, (e) => { const d = e.target.closest('#depot'); if (d) { e.preventDefault(); d.classList.add('is-over'); } }));
  ['dragleave', 'drop'].forEach((ev) => revEl.addEventListener(ev, (e) => { const d = e.target.closest('#depot'); if (d) d.classList.remove('is-over'); }));
  revEl.addEventListener('drop', (e) => {
    if (!e.target.closest('#depot')) return;
    e.preventDefault();
    analyserFichier(e.dataTransfer.files[0]);
  });

  /* ------------------------------------------------------------------ */
  /* Navigation                                                           */
  /* ------------------------------------------------------------------ */
  $('#onglets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-outil]');
    if (!b) return;
    UI.outil = b.dataset.outil;
    try { history.replaceState(null, '', '#' + UI.outil); } catch (err) { /* cadre isolé */ }
    rendre();
  });
  $('#sousVues').addEventListener('click', (e) => {
    const b = e.target.closest('[data-vue]');
    if (!b || b.disabled) return;
    if (UI.outil === 'construire') UI.vueC = b.dataset.vue; else UI.vueR = b.dataset.vue;
    rendre();
    window.scrollTo({ top: 0 });
  });
  $('#telecharger').addEventListener('click', () => (UI.outil === 'construire' ? exporterModele() : exporterRegistre()));
  const aide = $('#aide');
  $('#boutonAide').addEventListener('click', () => { aide.hidden = false; $('#boutonAide').classList.add('is-on'); });
  const fermer = () => { aide.hidden = true; $('#boutonAide').classList.remove('is-on'); };
  $('#fermerAide').addEventListener('click', fermer);
  aide.addEventListener('click', (e) => { if (e.target === aide) fermer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !aide.hidden) fermer(); });

  if (location.hash === '#revoir') UI.outil = 'revoir';
  rendre();
})();
