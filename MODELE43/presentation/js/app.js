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
  const UI = { outil: 'construire', vueC: 'cadrage', vueR: 'depot', etat: 'CR', filtre: { axe: '', sev: '', statut: '', q: '' }, ouverts: new Set() };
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
        '<div class="boutons"><button type="button" class="bouton" data-r="non">Annuler</button><button type="button" class="bouton is-plein" data-r="oui">' + esc(o.ok || 'Confirmer') + '</button></div></div>';
      document.body.appendChild(fond);
      const champ = fond.querySelector('.dialogue-champ');
      const fin = (r) => { fond.remove(); document.removeEventListener('keydown', clavier, true); ok(r ? (champ ? champ.value : true) : (champ ? null : false)); };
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
      '<button type="button" class="mini" data-action="effacer" data-p="' + p + '" title="Vider la série">effacer</button></span></div>' +
      '<div class="serie-grille">' + g + '</div>' + (o.hint ? '<span class="field-hint">' + o.hint + '</span>' : '') + '</div>';
  }
  const carte = (titre, corps, o = {}) => '<section class="card-block' + (o.off ? ' bloc-off' : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '><div class="block-head"><h2>' + titre + '</h2>' + (o.tete || '') + '</div>' + corps + '</section>';
  const OUI_NON = [[1, 'Oui'], [0, 'Non']];
  const POSTES_IMMO = ['AE', 'AF', 'AG', 'AH', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AP', 'AR', 'AS'].map((c) => [c, c + ' · ' + Mo.LIB_BILAN[c]]);
  const POSTES_BILAN = [...Mo.ACTIF, ...Mo.PASSIF].map((c) => [c, c + ' · ' + Mo.LIB_BILAN[c]]);

  /* ------------------------------------------------------------------ */
  /* Outil 01 : vues                                                      */
  /* ------------------------------------------------------------------ */
  const VUES_C = [['cadrage', 'Cadrage'], ['activite', 'Activité'], ['invest', 'Investissements'], ['financement', 'Financement'], ['fiscalite', 'Fiscalité'],
    ['historique', 'Historique'], ['scenarios', 'Scénarios'], ['etats', 'États'], ['controles', 'Contrôles']];

  const V = {};
  V.cadrage = () => {
    const c = 'cadrage.';
    return (H._demo ? '<div class="bandeau">Jeu de démonstration chargé : <b>toutes les données sont fictives</b>. Videz le modèle avant de saisir un cas réel.</div>' : '') +
      carte('Cadrage · questions du prompt maître (§3.1)',
        '<p class="note">Une réponse par question. Elles orientent le modèle, n\'entrent pas dans le calcul et sont écrites dans l\'onglet Journal (section 6) de l\'Excel exporté.</p><div class="grid-2">' +
        champ(c + 'finalite', '1. Finalité du modèle', { k: 'zone', ph: 'Budget interne, dossier bancaire, levée de fonds, évaluation…' }) +
        champ(c + 'secteur', '2. Secteur et inducteurs d\'activité', { k: 'zone', ph: 'Volumes × prix, capacité, abonnés…' }) +
        champ(c + 'pays', '3. Pays (fiscalité, TVA)', { k: 'zone', ph: 'Pays de l\'espace OHADA' }) +
        champ(c + 'devise', '4. Devise et flux en devises', { k: 'zone', ph: 'FCFA ; écarts de conversion ?' }) +
        champ(c + 'horizon_txt', '5. Horizon et périodicité', { k: 'zone', ph: '10 ans en annuel ? mensuel en construction ?' }) +
        champ(c + 'historique', '6. Historique disponible', { k: 'zone', ph: 'Balance, états financiers, nombre d\'exercices' }) +
        champ(c + 'financement', '7. Structure de financement', { k: 'zone', ph: 'Capital, dettes, crédit-bail, subventions' }) +
        champ(c + 'scenarios', '8. Scénarios et sensibilités', { k: 'zone', ph: 'Paramètres et amplitude des cas bas et haut' }) +
        champ(c + 'indicateurs', '9. Indicateurs attendus', { k: 'zone', ph: 'TRI, VAN, DSCR, délai de récupération' }) +
        champ(c + 'contraintes', '10. Usage et contraintes', { k: 'zone', ph: 'Utilisateurs, version d\'Excel, confidentialité' }) + '</div>') +
      carte('Identification et conventions',
        '<div class="grid-3">' + champ('gen.name', 'Projet ou entité', { k: 'txt' }) + champ('gen.country', 'Pays', { k: 'txt' }) + champ('gen.cur', 'Devise', { k: 'txt' }) +
        champ('gen.unit', 'Unité monétaire du modèle', { k: 'txt' }) + champ('gen.factor', 'Unités monétaires par unité du modèle', { unit: 'FCFA', hint: '1 000 000 pour des montants en millions.' }) +
        champ('gen.system', 'Système comptable', { k: 'sel', options: [['Système normal', 'Système normal'], ['Système minimal de trésorerie', 'SMT (sous les seuils AUDCIF art. 13)']] }) + '</div>' +
        '<p class="note">Le gabarit présente les états du <strong>Système normal</strong>. Le SMT n\'est admis que sous les seuils de l\'AUDCIF (art. 13).</p>') +
      carte('Temps',
        '<div class="grid-4">' + champ('temps.year0', 'Premier exercice prévisionnel', { k: 'int', hint: 'L\'ouverture est le bilan au 31/12 précédent.' }) +
        champ('temps.horizon', 'Exercices actifs (10 au plus)', { k: 'int' }) + champ('temps.cod', 'Premier exercice d\'exploitation', { k: 'int', hint: 'Mise en service.' }) +
        champ('temps.days', 'Jours par exercice', { k: 'int' }) + '</div>' +
        serie('temps.infl', 'Inflation générale', { k: 'pct', unit: '%' }) + serie('temps.infls', 'Indexation des salaires', { k: 'pct', unit: '%' }));
  };

  V.activite = () => {
    let s = '';
    H.sect.act.forEach((A, i) => {
      const p = 'sect.act.' + i + '.';
      s += carte('Activité ' + (i + 1) + (A.name ? ' · ' + esc(A.name) : ''),
        '<div class="grid-3">' + champ(p + 'name', 'Libellé', { k: 'txt' }) + champ(p + 'vunit', 'Unité de volume', { k: 'txt', ph: 'unités, tonnes, abonnés…' }) +
        champ(p + 'rev', 'Poste de produit', { k: 'sel', options: [['TA', 'TA · Ventes de marchandises'], ['TB', 'TB · Ventes de produits fabriqués'], ['TC', 'TC · Travaux, services vendus'], ['TD', 'TD · Produits accessoires']] }) +
        champ(p + 'price', 'Prix de vente unitaire HT (année de base)', { unit: 'FCFA' }) + champ(p + 'pidx', 'Prix indexé sur l\'inflation', { k: 'sel', options: OUI_NON }) +
        champ(p + 'buy', 'Poste d\'achat consommé', { k: 'sel', options: [['RC', 'RC · Matières premières'], ['RA', 'RA · Marchandises']] }) +
        champ(p + 'cost', 'Coût d\'achat unitaire HT (année de base)', { unit: 'FCFA' }) + champ(p + 'cidx', 'Coût indexé sur l\'inflation', { k: 'sel', options: OUI_NON }) +
        '<span></span>' + champ(p + 'dso', 'Délai clients', { k: 'int', unit: 'jours' }) + champ(p + 'dio', 'Stock', { k: 'int', unit: 'jours' }) +
        champ(p + 'dpo', 'Délai fournisseurs', { k: 'int', unit: 'jours' }) + '</div>' + serie(p + 'vol', 'Volumes vendus', { unit: A.vunit || 'unités' }),
        { off: !+A.on, tete: '<label class="interrupteur"><input type="checkbox" data-p="' + p + 'on" data-k="bool"' + (+A.on ? ' checked' : '') + '> active</label>' });
    });
    const CHL = { RE: 'Autres achats', RG: 'Transports', RH: 'Services extérieurs', RI: 'Impôts et taxes', RJ: 'Autres charges' };
    s += carte('Charges de structure (RE à RJ)', '<div class="grid-2">' + Mo.CH.map((c) =>
      champ('sect.ch.' + c + '.fix', c + ' · ' + CHL[c] + ' : montant fixe (année de base)', { unit: H.gen.unit || 'M FCFA' }) +
      champ('sect.ch.' + c + '.var', c + ' · part variable', { k: 'pct', unit: '% CA' })).join('') + '</div>');
    s += carte('Personnel (RK)', serie('sect.hc', 'Effectif moyen', { unit: 'personnes' }) +
      '<div class="grid-3">' + champ('sect.wage', 'Coût annuel chargé par personne (année de base)', { unit: H.gen.unit || 'M FCFA' }) + '</div>');
    s += carte('Autres produits et hors activités ordinaires', serie('sect.tg', 'TG · Subventions d\'exploitation', { unit: H.gen.unit }) + serie('sect.th', 'TH · Autres produits', { unit: H.gen.unit }) +
      serie('sect.to', 'TO · Autres produits HAO encaissables', { unit: H.gen.unit, hint: 'Hors cessions d\'immobilisations.' }) + serie('sect.rp', 'RP · Autres charges HAO décaissables', { unit: H.gen.unit }));
    s += carte('BFR hors activités', '<div class="grid-3">' + champ('sect.dpo_ext', 'Délai fournisseurs sur charges externes', { k: 'int', unit: 'jours' }) +
      champ('sect.dso_soc', 'Délai de paiement des charges de personnel', { k: 'int', unit: 'jours' }) + '</div>');
    return s;
  };

  V.invest = () => {
    let s = '<div class="bandeau is-accent">Approche par composants (SYSCOHADA révisé) : un composant par durée d\'utilité. Les investissements se saisissent en montants courants ; l\'amortissement est linéaire, en année pleine l\'année d\'entrée.</div>';
    H.sect.comp.forEach((K, i) => {
      const p = 'sect.comp.' + i + '.';
      s += carte('Composant ' + (i + 1) + (K.name ? ' · ' + esc(K.name) : ''),
        '<div class="grid-3">' + champ(p + 'name', 'Libellé', { k: 'txt' }) + champ(p + 'post', 'Poste du bilan', { k: 'sel', options: POSTES_IMMO }) +
        champ(p + 'life', 'Durée d\'amortissement', { k: 'int', unit: 'ans', hint: '0 = non amortissable (terrain, immobilisation financière).' }) + '</div>' +
        serie(p + 'capex', 'Investissements HT', { unit: H.gen.unit }));
    });
    return s;
  };

  V.financement = () => {
    let s = carte('Capital', serie('fin.eq', 'Apports en capital en numéraire (FK)', { unit: H.gen.unit }));
    H.fin.dette.forEach((D, i) => {
      const p = 'fin.dette.' + i + '.';
      s += carte('Dette · tranche ' + (i + 1) + (D.name ? ' · ' + esc(D.name) : ''),
        (i === 0 ? '<p class="note">La tranche 1 reprend l\'encours DA du bilan d\'ouverture.</p>' : '') +
        '<div class="grid-4">' + champ(p + 'name', 'Libellé', { k: 'txt' }) + champ(p + 'rate', 'Taux d\'intérêt', { k: 'pct', unit: '%' }) +
        champ(p + 'start', '1er exercice de remboursement', { k: 'int' }) + champ(p + 'n', 'Échéances annuelles', { k: 'int', hint: 'Amortissement constant.' }) + '</div>' +
        serie(p + 'draw', 'Tirages (FO)', { unit: H.gen.unit }));
    });
    s += carte('Location-acquisition (preneur)', '<p class="note">Crédit-bail, location-vente : bien à l\'actif, dette en DB, entrée sans effet de trésorerie, remboursements en FQ.</p>' +
      serie('fin.l_new', 'Nouveaux contrats : valeur d\'entrée', { unit: H.gen.unit }) +
      '<div class="grid-4">' + champ('fin.l_post', 'Poste du bilan', { k: 'sel', options: POSTES_IMMO.filter(([c]) => ['AJ', 'AK', 'AL', 'AM', 'AN'].includes(c)) }) +
      champ('fin.l_life', 'Durée des contrats', { k: 'int', unit: 'ans' }) + champ('fin.l_rate', 'Taux implicite', { k: 'pct', unit: '%' }) +
      champ('fin.l_res', 'Durée résiduelle de la DB d\'ouverture', { k: 'int', unit: 'ans' }) + '</div>');
    s += carte('Subventions d\'investissement', serie('fin.sub_in', 'Subventions reçues (FL)', { unit: H.gen.unit }) +
      '<div class="grid-3">' + champ('fin.sub_k', 'Composant financé', { k: 'sel', options: H.sect.comp.map((K, i) => [i + 1, (i + 1) + ' · ' + (K.name || K.post)]) }) +
      champ('fin.sub_res', 'Reprise de la subvention d\'ouverture (CL) sur', { k: 'int', unit: 'ans' }) + '</div>' +
      '<p class="note">Reprise en compte 799 (ligne TJ) au rythme des amortissements du composant financé.</p>');
    s += carte('Dividendes, trésorerie, covenant', '<div class="grid-3">' + champ('fin.div', 'Taux de distribution du bénéfice distribuable', { k: 'pct', unit: '%' }) +
      champ('fin.cov_dscr', 'Covenant : DSCR minimum', { k: 'x', unit: 'x' }) + champ('gen.min_cash', 'Trésorerie minimale avant dividendes', { unit: H.gen.unit }) +
      champ('gen.cash_rate', 'Rémunération de la trésorerie', { k: 'pct', unit: '%' }) + champ('gen.od_rate', 'Taux du découvert', { k: 'pct', unit: '%' }) + '</div>' +
      '<p class="note">Intérêts de trésorerie calculés sur les soldes d\'ouverture : aucune circularité.</p>');
    s += carte('Valorisation', '<div class="grid-3">' + champ('gen.wacc', 'CMPC (nominal, en FCFA)', { k: 'pct', unit: '%', hint: 'Calculable dans <b>wacc43</b> (méthode indirecte, Damodaran).', hintAccent: true }) +
      champ('gen.g', 'Croissance à l\'infini', { k: 'pct', unit: '%' }) + champ('gen.irvm', 'Retenue sur dividendes (IRVM)', { k: 'pct', unit: '%', hint: 'Sert au TRI actionnaire.' }) + '</div>');
    return s;
  };

  V.fiscalite = () => {
    const vides = ['is', 'imf_rate', 'loss_years', 'taxpay'].filter((k) => H.gen[k] === null || H.gen[k] === '').length;
    return '<div class="bandeau' + (vides ? '' : ' is-green') + '">' + (vides ? 'Inputs pays : <b>aucun taux n\'est proposé par défaut</b>. Saisissez-les et sourcez-les (Code général des impôts, loi de finances en vigueur). ' + vides + ' champ(s) clé(s) vide(s).' : 'Paramètres fiscaux renseignés. Vérifiez leur source avant toute diffusion.') + '</div>' +
      carte('Impôt sur le résultat', '<div class="grid-3">' +
        champ('gen.is', 'Taux de l\'impôt sur les sociétés', { k: 'pct', unit: '%', requis: true }) +
        champ('gen.imf_rate', 'Impôt minimum : taux sur le CA', { k: 'pct', unit: '%', requis: true, hint: '0 si le pays n\'en prévoit pas.' }) +
        champ('gen.imf_min', 'Impôt minimum : plancher', { unit: H.gen.unit }) +
        champ('gen.loss_years', 'Report des déficits', { k: 'int', unit: 'ans', requis: true, hint: '0 = illimité.' }) +
        champ('gen.part', 'Participation des travailleurs', { k: 'pct', unit: '%' }) +
        champ('gen.taxpay', 'Part de l\'impôt payée l\'exercice suivant', { k: 'pct', unit: '%', requis: true }) + '</div>' +
        serie('gen.reint', 'Réintégrations (+) ou déductions (−) fiscales nettes', { unit: H.gen.unit }) +
        '<p class="note">Impôt dû = MAX(IS calculé ; impôt minimum) ; déficits imputés en FIFO avec péremption. Pas d\'impôt différé en comptes individuels.</p>') +
      carte('Droit des sociétés (AUSCGIE)', '<div class="grid-3">' + champ('gen.rl_rate', 'Dotation à la réserve légale', { k: 'pct', unit: '%' }) +
        champ('gen.rl_cap', 'Plafond de la réserve légale', { k: 'pct', unit: '% cap.' }) + champ('gen.cp_alert', 'Alerte capitaux propres / capital', { k: 'pct', unit: '%' }) + '</div>');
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

  V.historique = () => {
    const bal = H.hist.bal;
    const lignes = bal.map((b, i) => '<tr><td><input data-p="hist.bal.' + i + '.acc" data-k="txt" value="' + esc(b.acc) + '" placeholder="N°"></td>' +
      '<td><input data-p="hist.bal.' + i + '.lab" data-k="txt" value="' + esc(b.lab) + '"></td>' +
      '<td><select data-p="hist.bal.' + i + '.post" data-k="sel"><option value="">—</option>' + POSTES_BILAN.map(([c, l]) => '<option value="' + c + '"' + (b.post === c ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></td>' +
      '<td><input class="num" data-p="hist.bal.' + i + '.solde" data-k="num" value="' + esc(enSaisie(b.solde, 'num')) + '"></td>' +
      '<td><button type="button" class="mini" data-action="supprLigne" data-i="' + i + '" title="Supprimer">×</button></td></tr>').join('');
    const r = R.R;
    const ecart = r.hBZ - r.hDZ;
    const tiles = '<div class="tiles"><div class="tile"><span class="tile-label">Total actif</span><span class="tile-value">' + fNum(r.hBZ) + '</span></div>' +
      '<div class="tile"><span class="tile-label">Total passif</span><span class="tile-value">' + fNum(r.hDZ) + '</span></div>' +
      '<div class="tile"><span class="tile-label">Écart</span><span class="tile-value ' + (Math.abs(ecart) > 0.001 ? 'is-warn' : 'is-green') + '">' + fNum(ecart) + '</span></div>' +
      '<div class="tile"><span class="tile-label">Lignes sans poste</span><span class="tile-value ' + (r.unmapped ? 'is-warn' : 'is-green') + '">' + r.unmapped + '</span></div></div>';
    return carte('Balance au 31/12 du dernier exercice clos', '<p class="note">Comptes de bilan (classes 1 à 5), résultat en compte 13. Solde : <strong>débiteur +, créditeur −</strong>, dans l\'unité du modèle. Amortissements (28) et dépréciations (29, 39, 49, 59) : même poste que l\'actif concerné. Le poste est proposé d\'après le numéro de compte ; vérifiez-le.</p>' +
      tiles + '<div class="tableau-cadre"><table class="etat saisie-tab"><thead><tr><th class="g" style="width:110px">Compte</th><th class="g">Libellé</th><th class="g" style="width:260px">Poste SYSCOHADA</th><th style="width:130px">Solde</th><th style="width:36px"></th></tr></thead><tbody>' +
      (lignes || '<tr><td colspan="5" class="lib" style="padding:16px;color:var(--muted)">Aucune ligne. Ajoutez-en ou collez la balance ci-dessous.</td></tr>') + '</tbody></table></div>' +
      '<div class="boutons"><button type="button" class="bouton" data-action="ajoutLigne">+ Ajouter une ligne</button><button type="button" class="bouton is-danger" data-action="viderBalance">Vider la balance</button></div>' +
      champ('_coller', 'Coller depuis Excel : 4 colonnes (compte, libellé, poste facultatif, solde) ou 3 colonnes (compte, libellé, solde)', { k: 'zone', rows: 4, ph: '101\tCapital social\t\t-500' }) +
      '<div class="boutons"><button type="button" class="bouton is-plein" data-action="coller">Importer les lignes collées</button></div>', { id: 'carteBalance' }) +
      carte('Bilan d\'ouverture par masse', tableauMasses()) +
      carte('Paramètres de l\'ouverture', '<div class="grid-4">' + Mo.LIFEP.map((c) => champ('hist.life.' + c, 'Durée résiduelle · ' + c + ' ' + Mo.LIB_BILAN[c], { k: 'int', unit: 'ans' })).join('') +
        champ('hist.loss0', 'Déficits fiscaux reportables', { unit: H.gen.unit }) + '</div>');
  };
  function tableauMasses() {
    const r = R.R, B = R.BI;
    const L = [['AZ', 'Actif immobilisé'], ['BA', 'Actif circulant HAO'], ['BB', 'Stocks'], ['BG', 'Créances'], ['BT', 'Trésorerie-actif'], ['BU', 'Écart de conversion-Actif'],
      ['CP', 'Capitaux propres'], ['DD', 'Dettes financières'], ['DP', 'Passif circulant'], ['DT', 'Trésorerie-passif'], ['DV', 'Écart de conversion-Passif']];
    return '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Code</th><th class="g">Masse</th><th>Balance</th><th>Modèle (ouverture)</th><th>Écart</th></tr></thead><tbody>' +
      L.map(([c, l]) => { const e = B[c][0] - r.histG[c]; return '<tr><td class="code">' + c + '</td><td class="lib">' + l + '</td><td class="v">' + fNum(r.histG[c]) + '</td><td class="v">' + fNum(B[c][0]) + '</td><td class="' + (Math.abs(e) > 0.001 ? 'ko' : 'ok') + '">' + (Math.abs(e) > 0.001 ? fNum(e) : 'OK') + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
  }

  V.scenarios = () => {
    const P = [['vol', 'Ajustement des volumes'], ['price', 'Ajustement des prix de vente'], ['vcost', 'Ajustement des coûts d\'achat unitaires'], ['fix', 'Ajustement des charges de structure et de personnel'],
      ['capex', 'Ajustement des investissements'], ['rate', 'Écart de taux d\'intérêt des dettes (points)']];
    return carte('Jeux d\'hypothèses', '<p class="note">Variations relatives appliquées aux hypothèses de base, en %. Vide = 0. Le scénario actif se choisit dans le panneau de droite ; l\'export Excel conserve les trois jeux et le sélecteur.</p>' +
      '<div class="tableau-cadre"><table class="etat saisie-tab"><thead><tr><th class="g">Paramètre</th><th>1 · Base</th><th>2 · Bas</th><th>3 · Haut</th></tr></thead><tbody>' +
      P.map(([k, l]) => '<tr><td class="lib">' + l + '</td>' + [0, 1, 2].map((j) => '<td style="width:120px"><input class="num" data-p="scen.sc.' + k + '.' + j + '" data-k="pct" value="' + esc(enSaisie(H.scen.sc[k][j], 'pct')) + '" placeholder="0"></td>').join('') + '</tr>').join('') +
      '</tbody></table></div>');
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
  V.etats = () => {
    const vues = ['CR', 'Bilan', 'TFT', 'Ratios', 'Valorisation'];
    const lib = { CR: 'Compte de résultat', Bilan: 'Bilan', TFT: 'Flux de trésorerie', Ratios: 'Ratios', Valorisation: 'Valorisation' };
    return '<div class="block-head"><div class="vues" id="vuesEtats">' + vues.map((v) => '<button type="button" data-etat="' + v + '" class="' + (UI.etat === v ? 'is-active' : '') + '">' + lib[v] + '</button>').join('') + '</div>' +
      '<span class="chips"><span class="chip">' + esc(H.gen.unit || 'M FCFA') + '</span><span class="chip is-accent">Scénario ' + ['base', 'bas', 'haut'][R.sel - 1] + '</span></span></div>' +
      '<div id="etatCorps">' + ETATS[UI.etat]() + '</div>';
  };
  V.controles = () => {
    const grp = {};
    for (const c of R.checks) (grp[c.groupe] = grp[c.groupe] || []).push(c);
    const ok = R.master === 0;
    return '<div class="bandeau ' + (ok ? 'is-green' : 'is-warn') + '">' + (ok ? 'Contrôle maître à zéro : les ' + R.checks.length + ' contrôles bloquants sont satisfaits.' : 'Contrôle maître ≠ 0 : ' + R.checks.filter((c) => c.ecart).length + ' contrôle(s) en écart. Ne pas diffuser en l\'état.') + '</div>' +
      carte('Contrôles bloquants', '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Groupe</th><th class="g">Contrôle</th><th>Écart absolu</th><th>Statut</th></tr></thead><tbody>' +
        Object.entries(grp).map(([g, cs]) => cs.map((c, i) => '<tr><td class="lib" style="min-width:90px;color:var(--muted)">' + (i ? '' : esc(g)) + '</td><td class="lib">' + esc(c.libelle) + '</td><td class="v">' + fNum(c.brut) + '</td><td class="' + (c.ecart ? 'ko' : 'ok') + '">' + (c.ecart ? 'ÉCART' : 'OK') + '</td></tr>').join('')).join('') +
        '</tbody></table></div><p class="note">Le classeur exporté contient aussi les 56 contrôles d\'ouverture des corkscrews (solde d\'ouverture = clôture précédente), vrais par construction ici.</p>') +
      carte('Alertes métier (non bloquantes)', '<div class="tableau-cadre"><table class="etat"><thead><tr><th class="g">Alerte</th><th>Périodes</th></tr></thead><tbody>' +
        R.alertes.map((a) => '<tr><td class="lib">' + esc(a.libelle) + '</td><td class="' + (a.n ? 'ko' : 'ok') + '" style="text-align:right">' + (a.n ? a.n : '–') + '</td></tr>').join('') + '</tbody></table></div>');
  };

  /* ---- Panneau de droite ---- */
  function aside() {
    const ok = R.master === 0;
    const K = R.KPI;
    const u = esc(H.gen.unit || 'M FCFA');
    const lig = (l, v, cls = '') => '<div class="result-row ' + cls + '"><span>' + l + '</span><span>' + v + '</span></div>';
    return '<h2>Modèle · ' + esc(H.gen.name || 'sans nom') + '</h2>' +
      (H._demo ? '<span class="chip is-amber" style="justify-self:start">Jeu fictif de démonstration</span>' : '') +
      '<div class="vues" id="vuesScen">' + ['Base', 'Bas', 'Haut'].map((s, i) => '<button type="button" data-scen="' + (i + 1) + '" class="' + (R.sel === i + 1 ? 'is-active' : '') + '">' + s + '</button>').join('') + '</div>' +
      '<div class="result-hero"><span class="result-hero-sub">Contrôle maître (0 = OK)</span><div class="result-hero-row"><span class="result-hero-value' + (ok ? '' : ' is-warn') + '">' + (ok ? '0' : fNum(R.master)) + '</span>' +
      '<span class="chip ' + (ok ? 'is-green' : 'is-warn') + '">' + (ok ? 'OK' : 'ÉCART') + '</span>' + (R.nAlertes ? '<span class="chip is-amber">' + R.nAlertes + ' alerte' + (R.nAlertes > 1 ? 's' : '') + '</span>' : '') + '</div></div>' +
      '<div class="result-rows">' + lig('CA cumulé', fNum(K.ca)) + lig('EBE cumulé', fNum(K.ebe)) + lig('Marge d\'EBE moyenne', fPct(K.marge_ebe)) + lig('Résultat net cumulé', fNum(K.rn), K.rn < 0 ? 'is-warn' : '') +
      lig('Trésorerie nette minimale', fNum(K.tn_min), K.tn_min < 0 ? 'is-warn' : '') + lig('DSCR minimum', fX(K.dscr_min), K.dscr_min && H.fin.cov_dscr && K.dscr_min < H.fin.cov_dscr ? 'is-amber' : '') +
      lig('Valeur d\'entreprise', fNum(K.ev)) + lig('TRI projet', K.irr_p === null ? 'n.d.' : fPct(K.irr_p)) + lig('TRI actionnaire', K.irr_e === null ? 'n.d.' : fPct(K.irr_e)) + '</div>' +
      '<span class="result-hero-sub">Montants en ' + u + '.</span>' +
      '<button type="button" class="cta" data-action="exporter">Exporter le modèle Excel</button>' +
      '<div class="boutons"><button type="button" class="bouton is-petit" data-action="demo">Jeu de démonstration</button><button type="button" class="bouton is-petit is-danger" data-action="vider">Vider</button>' +
      '<button type="button" class="bouton is-petit" data-action="sauverJson">Sauver .json</button><label class="bouton is-petit" style="position:relative;overflow:hidden">Charger .json<input type="file" accept=".json,application/json" data-action="chargerJson" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div>' +
      '<p class="note">Les hypothèses restent dans ce navigateur (stockage local). L\'export Excel est le gabarit FAST complet : 24 onglets, formules vivantes, 90 contrôles.</p>';
  }

  /* ------------------------------------------------------------------ */
  /* Rendu                                                                */
  /* ------------------------------------------------------------------ */
  function sousVues() {
    const el = $('#sousVues');
    if (UI.outil === 'construire') {
      el.innerHTML = VUES_C.map(([k, l]) => '<button type="button" role="tab" data-vue="' + k + '" class="' + (UI.vueC === k ? 'is-active' : '') + '">' + l +
        (k === 'controles' ? '<span class="pastille' + (R.master === 0 ? '' : ' is-warn') + '"></span>' : '') + '</button>').join('');
    } else {
      const n = REV.A ? Rv.synthese(REV.A).actifs.length : 0;
      el.innerHTML = [['depot', 'Dépôt'], ['synthese', 'Synthèse'], ['registre', 'Registre' + (REV.A ? ' · ' + n : '')], ['chaleur', 'Carte de chaleur']]
        .map(([k, l]) => '<button type="button" role="tab" data-vue="' + k + '" class="' + (UI.vueR === k ? 'is-active' : '') + '"' + (!REV.A && k !== 'depot' ? ' disabled style="opacity:.45;cursor:default"' : '') + '>' + l + '</button>').join('');
    }
  }
  function rendreConstruire() {
    $('#construireMain').innerHTML = V[UI.vueC]();
    $('#construireAside').innerHTML = aside();
  }
  function rafraichirSorties() {
    // après une saisie : on ne reconstruit pas les champs (le focus reste), seulement les sorties
    $('#construireAside').innerHTML = aside();
    if (UI.vueC === 'etats') { const c = $('#etatCorps'); if (c) c.innerHTML = ETATS[UI.etat](); }
    if (UI.vueC === 'controles') $('#construireMain').innerHTML = V.controles();
    if (UI.vueC === 'historique') {
      const t = $('#carteBalance .tiles');
      if (t) {
        const r = R.R, e = r.hBZ - r.hDZ;
        t.innerHTML = '<div class="tile"><span class="tile-label">Total actif</span><span class="tile-value">' + fNum(r.hBZ) + '</span></div><div class="tile"><span class="tile-label">Total passif</span><span class="tile-value">' + fNum(r.hDZ) + '</span></div>' +
          '<div class="tile"><span class="tile-label">Écart</span><span class="tile-value ' + (Math.abs(e) > 0.001 ? 'is-warn' : 'is-green') + '">' + fNum(e) + '</span></div><div class="tile"><span class="tile-label">Lignes sans poste</span><span class="tile-value ' + (r.unmapped ? 'is-warn' : 'is-green') + '">' + r.unmapped + '</span></div>';
      }
      const m = $('#construireMain').querySelectorAll('.card-block')[1];
      if (m) m.querySelector('.tableau-cadre').outerHTML = tableauMasses();
    }
    const p = $('#sousVues .pastille');
    if (p) p.classList.toggle('is-warn', R.master !== 0);
  }
  let minuteur = null;
  function recalculer(complet) {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      R = Mo.calculer(H);
      persister();
      if (complet) rendreConstruire(); else rafraichirSorties();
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
    recalculer(/^temps\.(year0|horizon)$/.test(p) && false);
  });
  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.k === 'bool') { ecrirePath(t.dataset.p, t.checked ? 1 : 0); recalculer(true); return; }
    if (/^temps\.(year0|horizon)$/.test(t.dataset.p || '') || /\.(name|vunit)$/.test(t.dataset.p || '') || t.dataset.p === 'gen.unit') recalculer(true);
  });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action],[data-etat]');
    if (!b) return;
    if (b.dataset.etat) { UI.etat = b.dataset.etat; rendreConstruire(); return; }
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
    else if (a === 'demo') {
      if (!(await demander('Charger le jeu de démonstration ? Les hypothèses actuelles seront remplacées par des données fictives.', { ok: 'Charger' }))) return;
      H = Mo.hypothesesDemo(); H._demo = true; recalculer(true); toast('Jeu de démonstration chargé (données fictives).');
    } else if (a === 'vider') {
      if (!(await demander('Vider toutes les hypothèses ?', { ok: 'Vider' }))) return;
      H = Mo.hypothesesVierges(); recalculer(true);
    } else if (a === 'sauverJson') {
      telecharger(new TextEncoder().encode(JSON.stringify(H, null, 1)), 'hypotheses_' + nomFichier() + '.json', 'application/json');
    }
  });
  asideEl.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.action !== 'chargerJson' || !t.files[0]) return;
    try {
      const x = JSON.parse(await t.files[0].text());
      H = fusion(Mo.hypothesesVierges(), x);
      H.hist.bal = x.hist && Array.isArray(x.hist.bal) ? x.hist.bal : [];
      recalculer(true);
      toast('Hypothèses chargées.');
    } catch (err) { toast('Fichier illisible : ' + err.message); }
  });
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
  const REV = { fichier: '', C: null, A: null, finalite: 'Pilotage interne', externe: false, ajout: false };
  const FINALITES = [['Pilotage interne', false], ['Dossier bancaire (prêteur)', true], ['Levée de fonds (investisseur)', true], ['Évaluation', true], ['Étude de faisabilité', false]];
  const VR = {};
  VR.depot = () => {
    const ctx = carte('Contexte de la revue', '<div class="grid-2"><label class="field"><span class="field-label">Finalité du modèle revu</span><span class="saisie"><select id="revFinalite">' +
      FINALITES.map(([f]) => '<option' + (REV.finalite === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select></span><span class="field-hint">Un usage externe durcit les constats SYSCOHADA (majeur → critique).</span></label>' +
      '<div class="field"><span class="field-label">Confidentialité</span><p class="note">Le classeur est lu dans ce navigateur, sans envoi ni copie. Il n\'est jamais modifié.</p></div></div>');
    const depot = '<label class="depot" id="depot"><input type="file" id="revFichier" accept=".xlsx,.xlsm"><strong>' + (REV.A ? 'Déposer un autre classeur' : 'Déposer un classeur à revoir') + '</strong>' +
      '<span>Glissez un fichier .xlsx ou .xlsm ici, ou cliquez pour le choisir.</span></label>';
    if (!REV.A) return depot + ctx;
    const A = REV.A, s = A.stats;
    const t = (l, v, c = '') => '<div class="tile"><span class="tile-label">' + l + '</span><span class="tile-value ' + c + '">' + v + '</span></div>';
    const rep = A.reperes;
    return carte('Classeur analysé · ' + esc(REV.fichier), '<div class="tiles">' + t('Feuilles', s.feuilles) + t('Formules', fInt(s.formules)) + t('Valeurs saisies', fInt(s.constantes)) +
      t('Cellules en erreur', s.erreurs, s.erreurs ? 'is-warn' : 'is-green') + t('Feuilles masquées', s.masquees, s.masquees ? 'is-amber' : '') + t('Cellules fusionnées', s.fusions, s.fusions ? 'is-amber' : '') +
      t('CR SYSCOHADA', rep.CR ? esc(rep.CR) : 'absent', rep.CR ? 'is-green' : 'is-warn') + t('Bilan / TFT', (rep.BI ? 'bilan' : '—') + ' · ' + (rep.TFT ? 'TFT' : '—'), rep.BI && rep.TFT ? 'is-green' : 'is-warn') + '</div>' +
      '<div class="boutons"><button type="button" class="bouton is-plein" data-vue-aller="synthese">Voir la synthèse</button><button type="button" class="bouton" data-vue-aller="registre">Ouvrir le registre</button></div>') + depot + ctx;
  };
  VR.synthese = () => {
    const S = Rv.synthese(REV.A);
    const t = (l, v, c = '') => '<div class="tile"><span class="tile-label">' + l + '</span><span class="tile-value ' + c + '">' + v + '</span></div>';
    const notes = Rv.AXES.map((a, i) => '<div class="tile"><span class="tile-label">Axe ' + (i + 1) + ' · ' + a + '</span><span class="tile-value ' + (S.notes[i] >= 4 ? 'is-green' : S.notes[i] >= 2.5 ? 'is-amber' : 'is-warn') + '">' + nf1.format(S.notes[i]) + ' / 5</span>' +
      '<div class="barre"><span class="' + (S.notes[i] >= 4 ? '' : S.notes[i] >= 2.5 ? 'is-amber' : 'is-warn') + '" style="width:' + (S.notes[i] / 5 * 100) + '%"></span></div></div>').join('');
    const prio = S.actifs.filter((s) => s.sev === 'Critique' || s.sev === 'Majeur').slice(0, 5);
    const QUESTIONS = ['La croissance du chiffre d\'affaires est-elle justifiée par un inducteur (marché, capacité, prix) ?', 'Les marges sont-elles cohérentes avec des comparables du secteur ?',
      'Les investissements couvrent-ils au moins le renouvellement (investissements / dotations ≥ 1 à maturité) ?', 'Les délais de BFR (clients, stocks, fournisseurs) sont-ils réalistes pour le secteur et le pays ?',
      'Les taux fiscaux sont-ils sourcés (CGI, loi de finances) et l\'impôt minimum pris en compte ?', 'Le CMPC est-il cohérent avec le pays et le secteur (voir wacc43) ? Le poids de la valeur terminale est-il raisonnable ?',
      'Les hypothèses de financement (taux, différés, covenants) correspondent-elles aux term sheets ?'];
    REV.cases = REV.cases || {};
    return '<div class="verdict is-' + S.ton + '"><span class="eyebrow">Verdict · ' + esc(REV.finalite) + '</span><span class="titre">' + esc(S.verdict) + '</span>' +
      '<p class="note">' + S.nb.Critique + ' critique(s), ' + S.nb.Majeur + ' majeur(s), ' + S.nb.Mineur + ' mineur(s), ' + S.nb.Observation + ' observation(s)' +
      (REV.A.signaux.length - S.actifs.length ? ' · ' + (REV.A.signaux.length - S.actifs.length) + ' écarté(s) par l\'analyste' : '') + '. Signaux automatiques à confirmer par l\'analyste.</p></div>' +
      '<div class="tiles">' + notes + '</div>' +
      '<div class="tiles">' + t('Critiques', S.nb.Critique, S.nb.Critique ? 'is-warn' : 'is-green') + t('Majeurs', S.nb.Majeur, S.nb.Majeur ? 'is-warn' : 'is-green') + t('Mineurs', S.nb.Mineur, S.nb.Mineur ? 'is-amber' : '') + t('Observations', S.nb.Observation) + '</div>' +
      carte('Corrections prioritaires', prio.length ? '<ol class="liste-num">' + prio.map((s) => '<li><b>' + s.id + ' · ' + esc(s.feuille) + (s.cellules ? ' · ' + esc(s.cellules.slice(0, 60)) : '') + '</b> — ' + esc(s.constat) + ' <span style="color:var(--muted)">' + esc(s.reco) + '</span></li>').join('') + '</ol>' : '<p class="note">Aucun constat critique ou majeur actif.</p>') +
      carte('Axe 4 · points à confirmer par l\'analyste', '<div class="cases">' + QUESTIONS.map((q, i) => '<label><input type="checkbox" data-case="' + i + '"' + (REV.cases[i] ? ' checked' : '') + '> ' + esc(q) + '</label>').join('') + '</div>' +
        '<p class="note">Un point non confirmé se consigne comme constat dans le registre (bouton « Ajouter un constat »).</p>') +
      '<div class="boutons"><button type="button" class="bouton is-plein" data-action="exportRegistre">Exporter le registre (.xlsx)</button><button type="button" class="bouton" data-action="exportMd">Exporter la synthèse (.md)</button></div>';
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
          '<dt>Règle</dt><dd>' + esc(s.regle) + '</dd><dt>Recommandation</dt><dd>' + esc(s.reco) + '</dd>' + (s.preuve ? '<dt>Preuve</dt><dd><pre>' + esc(s.preuve) + '</pre></dd>' : '') +
          '<dt>Note analyste</dt><dd><textarea class="zone" data-note="' + s.id + '" rows="2" placeholder="Qualification, chiffrage, réponse du modélisateur…">' + esc(s.note) + '</textarea></dd>' +
          '<dt>Sévérité</dt><dd><span class="saisie" style="max-width:180px"><select data-sev="' + s.id + '">' + Rv.SEVERITES.map((x) => '<option' + (x === s.sev ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></span></dd></dl>' +
          '<div class="boutons"><button type="button" class="bouton is-petit" data-statut="' + s.id + '">' + (s.statut === 'écarté' ? 'Rétablir' : 'Écarter (faux positif)') + '</button></div></div>' : '') + '</article>';
    }).join('');
    return filtres + ajout + '<div class="registre">' + (items || '<p class="note">Aucun constat pour ces filtres.</p>') + '</div>';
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
  function rendreRevoir() {
    const el = $('#outil-revoir');
    if (!REV.A && UI.vueR !== 'depot') UI.vueR = 'depot';
    el.innerHTML = VR[UI.vueR]();
  }
  async function analyserFichier(f) {
    if (!f) return;
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) return toast('Format non pris en charge : déposez un .xlsx ou un .xlsm (pas de .xls ancien format).');
    const el = $('#outil-revoir');
    el.insertAdjacentHTML('afterbegin', '<div class="bandeau is-accent" id="enCours">Analyse de « ' + esc(f.name) + ' »…</div>');
    try {
      const C = await Rv.lireClasseur(new Uint8Array(await f.arrayBuffer()));
      REV.C = C; REV.fichier = f.name;
      relancer();
      UI.vueR = 'synthese'; UI.ouverts.clear();
      rendre();
    } catch (err) {
      const b = $('#enCours'); if (b) b.remove();
      toast('Lecture impossible : ' + err.message);
      console.error(err);
    }
  }
  function relancer() {
    REV.A = Rv.analyser(REV.C, { externe: REV.externe });
  }
  const revEl = $('#outil-revoir');
  revEl.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'revFichier') analyserFichier(t.files[0]);
    else if (t.id === 'revFinalite') {
      REV.finalite = t.value; REV.externe = FINALITES.find(([f]) => f === t.value)[1];
      if (REV.C) { relancer(); toast('Revue relancée pour : ' + t.value + '.'); sousVues(); rendreRevoir(); }
    } else if (t.dataset.filtre && t.dataset.filtre !== 'q') { UI.filtre[t.dataset.filtre] = t.value; rendreRevoir(); }
    else if (t.dataset.sev) { const s = REV.A.signaux.find((x) => x.id === t.dataset.sev); s.sev = t.value; sousVues(); rendreRevoir(); }
    else if (t.dataset.case !== undefined) { REV.cases[t.dataset.case] = t.checked; }
  });
  revEl.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.filtre === 'q') {
      UI.filtre.q = t.value;
      const pos = t.selectionStart;
      rendreRevoir();
      const n = revEl.querySelector('[data-filtre="q"]'); n.focus(); n.setSelectionRange(pos, pos);
    } else if (t.dataset.note) { REV.A.signaux.find((x) => x.id === t.dataset.note).note = t.value; }
  });
  revEl.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-ouvrir],[data-statut],[data-action],[data-vue-aller]');
    if (!t) return;
    if (t.dataset.vueAller) { UI.vueR = t.dataset.vueAller; rendre(); return; }
    if (t.dataset.ouvrir) { const id = t.dataset.ouvrir; UI.ouverts.has(id) ? UI.ouverts.delete(id) : UI.ouverts.add(id); rendreRevoir(); return; }
    if (t.dataset.statut) { const s = REV.A.signaux.find((x) => x.id === t.dataset.statut); s.statut = s.statut === 'écarté' ? 'actif' : 'écarté'; sousVues(); rendreRevoir(); return; }
    const a = t.dataset.action;
    if (a === 'ajout') { REV.ajout = !REV.ajout; rendreRevoir(); }
    else if (a === 'ajoutOk') {
      const constat = $('#ajConstat').value.trim();
      if (!constat) return toast('Décrivez le constat.');
      const n = REV.A.signaux.filter((s) => s.id.startsWith('A-')).length + 1;
      REV.A.signaux.push({ id: 'A-' + String(n).padStart(2, '0'), axe: +$('#ajAxe').value, sev: $('#ajSev').value, feuille: $('#ajFeuille').value, cellules: $('#ajCell').value.trim(),
        constat, reco: $('#ajReco').value.trim(), regle: $('#ajRegle').value.trim() || 'Analyste', statut: 'actif', note: '' });
      REV.ajout = false; sousVues(); rendreRevoir(); toast('Constat ajouté.');
    } else if (a === 'exportRegistre') exporterRegistre();
    else if (a === 'exportMd') {
      const md = Rv.markdown(REV.A, { fichier: REV.fichier, date: new Date().toLocaleDateString('fr-FR'), finalite: REV.finalite });
      telecharger(new TextEncoder().encode(md), 'Synthese_revue_' + REV.fichier.replace(/\.[^.]+$/, '') + '.md', 'text/markdown');
    }
  });
  async function exporterRegistre() {
    if (!REV.A) return;
    const o = await Rv.exporterRegistre(REV.A, { fichier: REV.fichier, date: new Date().toLocaleDateString('fr-FR'), finalite: REV.finalite });
    telecharger(o, 'Registre_constats_' + REV.fichier.replace(/\.[^.]+$/, '') + '.xlsx', XLSX);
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
