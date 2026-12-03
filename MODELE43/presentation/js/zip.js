/* modele43 — lecture et écriture de fichiers zip (xlsx) dans le navigateur.
   Aucune bibliothèque : DecompressionStream / CompressionStream ('deflate-raw')
   sont natifs dans les navigateurs récents et dans Node 22. */
(function (racine) {
  'use strict';

  const TABLE_CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(octets) {
    let c = 0xffffffff;
    for (let i = 0; i < octets.length; i++) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  async function fluxVersOctets(flux) {
    const morceaux = [];
    const lecteur = flux.getReader();
    let total = 0;
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(value);
      total += value.length;
    }
    const sortie = new Uint8Array(total);
    let p = 0;
    for (const m of morceaux) { sortie.set(m, p); p += m.length; }
    return sortie;
  }

  async function transformer(octets, flux) {
    const ecrivain = flux.writable.getWriter();
    ecrivain.write(octets);
    ecrivain.close();
    return fluxVersOctets(flux.readable);
  }

  const inflate = (o) => transformer(o, new DecompressionStream('deflate-raw'));
  const deflate = (o) => transformer(o, new CompressionStream('deflate-raw'));

  /** Lit une archive zip. Renvoie une Map nom -> Uint8Array (décompressé). */
  async function lireZip(octets) {
    const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    let fin = -1;
    for (let i = octets.length - 22; i >= Math.max(0, octets.length - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) throw new Error("Ce fichier n'est pas un classeur xlsx (archive zip illisible).");
    const nb = v.getUint16(fin + 10, true);
    let p = v.getUint32(fin + 16, true);
    const fichiers = new Map();
    const dec = new TextDecoder();
    for (let i = 0; i < nb; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Répertoire zip corrompu.');
      const methode = v.getUint16(p + 10, true);
      const taille = v.getUint32(p + 20, true);
      const lNom = v.getUint16(p + 28, true);
      const lExtra = v.getUint16(p + 30, true);
      const lComm = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      const nom = dec.decode(octets.subarray(p + 46, p + 46 + lNom));
      const lNomL = v.getUint16(local + 26, true);
      const lExtraL = v.getUint16(local + 28, true);
      const debut = local + 30 + lNomL + lExtraL;
      const brut = octets.subarray(debut, debut + taille);
      let contenu;
      if (methode === 0) contenu = brut.slice();
      else if (methode === 8) contenu = await inflate(brut);
      else throw new Error('Méthode de compression zip non prise en charge : ' + methode);
      fichiers.set(nom, contenu);
      p += 46 + lNom + lExtra + lComm;
    }
    return fichiers;
  }

  /** Écrit une archive zip (deflate) à partir d'une Map nom -> Uint8Array | string. */
  async function ecrireZip(fichiers) {
    const enc = new TextEncoder();
    const locaux = [];
    const centraux = [];
    let decalage = 0;
    for (const [nom, contenu] of fichiers) {
      const donnees = typeof contenu === 'string' ? enc.encode(contenu) : contenu;
      const nomO = enc.encode(nom);
      const comp = await deflate(donnees);
      const crc = crc32(donnees);
      const tete = new Uint8Array(30 + nomO.length);
      const vt = new DataView(tete.buffer);
      vt.setUint32(0, 0x04034b50, true);
      vt.setUint16(4, 20, true);
      vt.setUint16(6, 0x0800, true);          // noms en UTF-8
      vt.setUint16(8, 8, true);
      vt.setUint16(10, 0, true);
      vt.setUint16(12, 0x21, true);
      vt.setUint32(14, crc, true);
      vt.setUint32(18, comp.length, true);
      vt.setUint32(22, donnees.length, true);
      vt.setUint16(26, nomO.length, true);
      tete.set(nomO, 30);
      const c = new Uint8Array(46 + nomO.length);
      const vc = new DataView(c.buffer);
      vc.setUint32(0, 0x02014b50, true);
      vc.setUint16(4, 20, true);
      vc.setUint16(6, 20, true);
      vc.setUint16(8, 0x0800, true);
      vc.setUint16(10, 8, true);
      vc.setUint16(14, 0x21, true);
      vc.setUint32(16, crc, true);
      vc.setUint32(20, comp.length, true);
      vc.setUint32(24, donnees.length, true);
      vc.setUint16(28, nomO.length, true);
      vc.setUint32(42, decalage, true);
      c.set(nomO, 46);
      locaux.push(tete, comp);
      centraux.push(c);
      decalage += tete.length + comp.length;
    }
    const tailleCentrale = centraux.reduce((s, c) => s + c.length, 0);
    const fin = new Uint8Array(22);
    const vf = new DataView(fin.buffer);
    vf.setUint32(0, 0x06054b50, true);
    vf.setUint16(8, centraux.length, true);
    vf.setUint16(10, centraux.length, true);
    vf.setUint32(12, tailleCentrale, true);
    vf.setUint32(16, decalage, true);
    const parts = [...locaux, ...centraux, fin];
    const total = parts.reduce((s, x) => s + x.length, 0);
    const sortie = new Uint8Array(total);
    let p = 0;
    for (const x of parts) { sortie.set(x, p); p += x.length; }
    return sortie;
  }

  function base64VersOctets(b64) {
    if (typeof atob === 'function') {
      const s = atob(b64);
      const o = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
      return o;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  const echapperXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const desechapperXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');

  /* Colonnes Excel */
  function colVersNum(col) {
    let n = 0;
    for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
  }
  function numVersCol(n) {
    let s = '';
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  const api = { crc32, lireZip, ecrireZip, base64VersOctets, echapperXml, desechapperXml, colVersNum, numVersCol };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.M43 = racine.M43 || {};
  racine.M43.zip = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
