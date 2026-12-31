// Fluidité de la marche : principes d'animation appliqués à un cycle (en boucle).
//  - Contre-rotation : les épaules tournent contre le bassin (le buste compense la
//    rotation des hanches), la tête reste dans l'axe de la marche.
//  - Chaîne cinétique : le mouvement part du pied et remonte ; chaque segment du
//    haut du corps suit celui d'en dessous avec un léger retard (bassin → buste →
//    cou → tête ; épaule → coude → poignet), ce qui donne de l'élan et du « fouet ».
//  - Inertialisation : les poses coulent l'une dans l'autre, sans à-coup (lissage
//    temporel du haut du corps).
// Les jambes et les pieds ne sont pas touchés : leurs appuis au sol restent exacts.
import * as THREE from 'three';

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

// retards (images à 30 i/s) le long de la chaîne, du bassin vers les extrémités
const DELAY = {
  Spine: 1, Neck: 2, Head: 2.6,
  LeftArm: 1.4, RightArm: 1.4, LeftForeArm: 2.4, RightForeArm: 2.4, LeftHand: 3.4, RightHand: 3.4,
};
const SMOOTH = [0.06, 0.24, 0.4, 0.24, 0.06]; // noyau du lissage (inertialisation)

/** Échantillon cyclique (fractionnaire) de la rotation locale d'un os. */
function sample(src, n, t) {
  const N = src.length;
  const f = ((t % N) + N) % N, i0 = Math.floor(f), i1 = (i0 + 1) % N;
  return new THREE.Quaternion().slerpQuaternions(src[i0][n], src[i1][n], f - i0);
}

/**
 * Modifie sur place les images d'un cycle de marche ({ L: rotations locales }).
 * @param {object} opt  counter : force de la contre-rotation ajoutée ;
 *                      chain : facteur des retards (0 = aucun).
 */
export function fluidify(frames, body, { counter = 0.35, chain = 1 } = {}) {
  const N = frames.length;
  if (N < 6) return;
  const src = frames.map((fr) => Object.fromEntries(Object.entries(fr.L).map(([n, q]) => [n, q.clone()])));
  // 1) chaîne cinétique : retard progressif du haut du corps
  if (chain > 0) {
    for (const [n, d] of Object.entries(DELAY)) {
      if (!src[0][n]) continue;
      for (let i = 0; i < N; i++) frames[i].L[n].copy(sample(src, n, i - d * chain));
    }
  }
  // 2) contre-rotation : le buste tourne contre le bassin, le cou ramène la tête
  if (counter > 0 && frames[0].L.Hips && frames[0].L.Spine) {
    const yaw = frames.map((fr) => { _v.set(0, 0, 1).applyQuaternion(fr.L.Hips); return Math.atan2(_v.x, _v.z); });
    const mean = Math.atan2(yaw.reduce((a, y) => a + Math.sin(y), 0), yaw.reduce((a, y) => a + Math.cos(y), 0));
    frames.forEach((fr, i) => {
      let d = yaw[i] - mean;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      fr.L.Spine.multiply(_q.setFromAxisAngle(Y, -counter * d));
      if (fr.L.Neck) fr.L.Neck.multiply(_q.setFromAxisAngle(Y, counter * d * 0.7));
      if (fr.L.Head) fr.L.Head.multiply(_q.setFromAxisAngle(Y, counter * d * 0.3));
    });
  }
  // 3) inertialisation : lissage temporel cyclique des rotations du haut du corps
  const upper = ['Spine', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand'];
  const cur = frames.map((fr) => Object.fromEntries(upper.filter((n) => fr.L[n]).map((n) => [n, fr.L[n].clone()])));
  for (const n of upper) {
    if (!cur[0][n]) continue;
    for (let i = 0; i < N; i++) {
      const ref = cur[i][n];
      let x = 0, y = 0, z = 0, w = 0;
      SMOOTH.forEach((k, j) => {
        const q = cur[(i + j - 2 + N) % N][n];
        const s = q.x * ref.x + q.y * ref.y + q.z * ref.z + q.w * ref.w < 0 ? -k : k; // même hémisphère
        x += q.x * s; y += q.y * s; z += q.z * s; w += q.w * s;
      });
      frames[i].L[n].set(x, y, z, w).normalize();
    }
  }
}
