/* modele43 — remplit le gabarit Excel SYSCOHADA × FAST avec les hypothèses saisies.
   Le gabarit (généré par modele_vierge/outils/generer_modele.py) est embarqué
   dans la page ; seules les cellules d'input sont écrites, les formules restent
   celles du modèle, recalculées par Excel à l'ouverture. */
(function (racine) {
  'use strict';
  const Z = (typeof module !== 'undefined' && module.exports) ? require('./zip.js') : racine.M43.zip;
  const COLS = ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];

  /** Liste des écritures [feuille, cellule, valeur] à partir des hypothèses et de la carte des inputs. */
  function ecritures(H, carte) {
    const out = [];
    const inp = carte.inputs;
    const ref = (sh, key) => {
      const e = inp[sh] && inp[sh][key];
      if (!e) throw new Error('Input inconnu dans la carte : ' + sh + '!' + key);
      return e.row;
    };
    const c = (sh, key, v) => out.push([sh, 'E' + ref(sh, key), v]);
    const s = (sh, key, arr) => { const r = ref(sh, key); COLS.forEach((col, i) => out.push([sh, col + r, arr ? arr[i] : null])); };

    c('Tableau_de_bord', 'sel', H.scen.sel);
    const T = H.temps;
    c('Temps', 'year0', T.year0); c('Temps', 'horizon', T.horizon); c('Temps', 'cod', T.cod); c('Temps', 'days', T.days);
    s('Temps', 'infl', T.infl); s('Temps', 'infls', T.infls);
    const G = H.gen;
    for (const k of ['name', 'country', 'cur', 'unit', 'factor', 'system', 'is', 'imf_rate', 'imf_min', 'loss_years', 'part', 'irvm', 'taxpay',
      'rl_rate', 'rl_cap', 'cp_alert', 'cash_rate', 'od_rate', 'min_cash', 'wacc', 'g']) c('Inp_Général', k, G[k]);
    s('Inp_Général', 'reint', G.reint);
    const S = H.sect;
    S.act.forEach((A, i) => {
      const p = 'a' + (i + 1) + '_';
      for (const k of ['on', 'name', 'rev', 'buy', 'vunit', 'price', 'pidx', 'cost', 'cidx', 'dso', 'dio', 'dpo']) c('Inp_Secteur', p + k, A[k]);
      s('Inp_Secteur', p + 'vol', A.vol);
    });
    for (const [code, v] of Object.entries(S.ch)) { c('Inp_Secteur', 'c_' + code + '_fix', v.fix); c('Inp_Secteur', 'c_' + code + '_var', v.var); }
    s('Inp_Secteur', 'c_hc', S.hc); c('Inp_Secteur', 'c_wage', S.wage);
    for (const k of ['tg', 'th', 'to', 'rp']) s('Inp_Secteur', 'c_' + k, S[k]);
    c('Inp_Secteur', 'c_dpo_ext', S.dpo_ext); c('Inp_Secteur', 'c_dso_soc', S.dso_soc);
    S.comp.forEach((K, i) => {
      const p = 'k' + (i + 1) + '_';
      c('Inp_Secteur', p + 'name', K.name); c('Inp_Secteur', p + 'post', K.post); c('Inp_Secteur', p + 'life', K.life);
      s('Inp_Secteur', p + 'capex', K.capex);
    });
    const F = H.fin;
    s('Inp_Financement', 'eq', F.eq);
    F.dette.forEach((D, i) => {
      const p = 'd' + (i + 1) + '_';
      c('Inp_Financement', p + 'name', D.name); s('Inp_Financement', p + 'draw', D.draw);
      c('Inp_Financement', p + 'rate', D.rate); c('Inp_Financement', p + 'start', D.start); c('Inp_Financement', p + 'n', D.n);
    });
    s('Inp_Financement', 'l_new', F.l_new);
    for (const k of ['l_post', 'l_life', 'l_rate', 'l_res']) c('Inp_Financement', k, F[k]);
    s('Inp_Financement', 'sub_in', F.sub_in);
    for (const k of ['sub_k', 'sub_res', 'div', 'cov_dscr']) c('Inp_Financement', k, F[k]);
    const nb = Object.keys(inp.Inp_Historique).filter((k) => /^b\d+$/.test(k)).length;
    const bal = H.hist.bal || [];
    if (bal.length > nb) throw new Error('La balance compte ' + bal.length + ' lignes ; le gabarit en accepte ' + nb + '.');
    for (let i = 0; i < nb; i++) {
      const r = ref('Inp_Historique', 'b' + (i + 1));
      const b = bal[i] || {};
      out.push(['Inp_Historique', 'E' + r, b.acc === undefined || b.acc === '' ? null : String(b.acc)]);
      out.push(['Inp_Historique', 'D' + r, b.lab || null]);
      out.push(['Inp_Historique', 'H' + r, b.post || null]);
      out.push(['Inp_Historique', 'J' + r, b.solde === undefined ? null : b.solde]);
    }
    for (const [k, v] of Object.entries(H.hist.life)) c('Inp_Historique', 'life_' + k, v);
    c('Inp_Historique', 'loss0', H.hist.loss0);
    for (const k of ['vol', 'price', 'vcost', 'fix', 'capex', 'rate']) {
      const r = ref('Scénarios', 'sc_' + k);
      ['K', 'L', 'M'].forEach((col, i) => out.push(['Scénarios', col + r, H.scen.sc[k][i]]));
    }
    // Journal, section 6 : réponses au cadrage (texte libre, une ligne par question)
    const J = inp.Journal || {};
    for (const [k, e] of Object.entries(J)) {
      if (!/^cad_/.test(k)) continue;
      const rep = String((H.cadrage && H.cadrage[k.slice(4)]) || '').trim().replace(/\s*\n\s*/g, ' · ');
      out.push(['Journal', 'D' + e.row, e.label + ' : ' + (rep || 'à renseigner')]);
    }
    return out;
  }

  /* ---- édition du XML d'une feuille ---- */
  function celluleXml(refC, style, v) {
    const s = style ? ' s="' + style + '"' : '';
    if (v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v))) return '<c r="' + refC + '"' + s + '/>';
    if (typeof v === 'number') return '<c r="' + refC + '"' + s + ' t="n"><v>' + v + '</v></c>';
    return '<c r="' + refC + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + Z.echapperXml(v) + '</t></is></c>';
  }

  function decouper(refC) {
    const m = /^([A-Z]+)(\d+)$/.exec(refC);
    return { col: m[1], row: +m[2], n: Z.colVersNum(m[1]) };
  }

  function ecrireCellules(xml, liste) {
    // index des lignes
    const parRow = new Map();
    for (const [refC, v] of liste) {
      const d = decouper(refC);
      if (!parRow.has(d.row)) parRow.set(d.row, []);
      parRow.get(d.row).push([refC, d, v]);
    }
    for (const [row, cells] of parRow) {
      const reRow = new RegExp('<row r="' + row + '"([^>]*?)(/>|>([\\s\\S]*?)</row>)');
      let m = reRow.exec(xml);
      if (!m) {
        // insérer une ligne vide au bon endroit
        const reAll = /<row r="(\d+)"/g;
        let pos = -1, mm;
        while ((mm = reAll.exec(xml))) { if (+mm[1] > row) { pos = mm.index; break; } }
        const nouvelle = '<row r="' + row + '"></row>';
        if (pos < 0) {
          xml = xml.replace('</sheetData>', nouvelle + '</sheetData>').replace('<sheetData/>', '<sheetData>' + nouvelle + '</sheetData>');
        } else xml = xml.slice(0, pos) + nouvelle + xml.slice(pos);
        m = reRow.exec(xml);
      }
      let interieur = m[2] === '/>' ? '' : m[3];
      for (const [refC, d, v] of cells) {
        const reC = new RegExp('<c r="' + refC + '"([^>]*?)(/>|>[\\s\\S]*?</c>)');
        const mc = reC.exec(interieur);
        if (mc) {
          const st = /\bs="(\d+)"/.exec(mc[1]);
          interieur = interieur.slice(0, mc.index) + celluleXml(refC, st && st[1], v) + interieur.slice(mc.index + mc[0].length);
        } else {
          // insérer à la bonne colonne
          const reCells = /<c r="([A-Z]+)\d+"/g;
          let pos = -1, mx;
          while ((mx = reCells.exec(interieur))) { if (Z.colVersNum(mx[1]) > d.n) { pos = mx.index; break; } }
          const x = celluleXml(refC, null, v);
          interieur = pos < 0 ? interieur + x : interieur.slice(0, pos) + x + interieur.slice(pos);
        }
      }
      const attrs = m[1].replace(/\s*spans="[^"]*"/, '');
      xml = xml.slice(0, m.index) + '<row r="' + row + '"' + attrs + '>' + interieur + '</row>' + xml.slice(m.index + m[0].length);
    }
    return xml;
  }

  /** Construit le classeur rempli. gabarit : Uint8Array du xlsx vierge. Renvoie Uint8Array. */
  async function remplir(gabarit, carte, H) {
    const fichiers = await Z.lireZip(gabarit);
    const dec = new TextDecoder();
    const wbXml = dec.decode(fichiers.get('xl/workbook.xml'));
    const relsXml = dec.decode(fichiers.get('xl/_rels/workbook.xml.rels'));
    const rels = {};
    for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /Id="([^"]+)"/.exec(m[0]), tg = /Target="([^"]+)"/.exec(m[0]);
      if (id && tg) rels[id[1]] = tg[1];
    }
    const chemins = {};
    for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
      const nom = Z.desechapperXml(/name="([^"]+)"/.exec(m[0])[1]);
      const rid = /r:id="([^"]+)"/.exec(m[0])[1];
      let t = rels[rid].replace(/^\/xl\//, '').replace(/^\//, '');
      chemins[nom] = 'xl/' + t.replace(/^xl\//, '');
    }
    const parFeuille = {};
    for (const [sh, refC, v] of ecritures(H, carte)) (parFeuille[sh] = parFeuille[sh] || []).push([refC, v]);
    for (const [sh, liste] of Object.entries(parFeuille)) {
      const p = chemins[sh];
      if (!p) throw new Error('Feuille absente du gabarit : ' + sh);
      fichiers.set(p, ecrireCellules(dec.decode(fichiers.get(p)), liste));
    }
    // version et date sur la couverture : simples textes
    return Z.ecrireZip(fichiers);
  }

  const api = { ecritures, ecrireCellules, remplir };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.M43 = racine.M43 || {};
  racine.M43.gabarit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
