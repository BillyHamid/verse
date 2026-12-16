// Conversion des points détectés par MediaPipe (corps + mains) en poses de l'avatar,
// puis construction d'un signe (suite d'étapes) à partir d'un enregistrement.
import * as THREE from 'three';

const V = THREE.Vector3;
const SHOULDER_MID = new V(0, 1.425, 0);  // milieu des épaules de l'avatar
const AVATAR_SHOULDERS = 0.35;            // largeur d'épaules de l'avatar (m)
const PALM_HALF = 0.045;
const WRIST = { L: 15, R: 16 };           // index MediaPipe Pose (côté anatomique de la personne)
const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

// MediaPipe : x vers la droite de l'image, y vers le bas, z vers l'arrière.
// Avatar : x vers sa gauche, y vers le haut, z vers la caméra.
const toV = (l) => new V(l.x, -l.y, -l.z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const angle = (a, b, c) => {
  const u = new V().subVectors(b, a).normalize();
  const w = new V().subVectors(c, b).normalize();
  return Math.acos(clamp(u.dot(w), -1, 1));
};
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/**
 * Convertit un résultat de détection en { R, L } (mains dans le repère "u" des signes, ou null).
 * pose : résultat de PoseLandmarker, hands : résultat de HandLandmarker,
 * aspect : largeur / hauteur de l'image.
 */
export function extractFrame(pose, hands, aspect = 4 / 3) {
  const pw = pose?.worldLandmarks?.[0];
  const pi = pose?.landmarks?.[0];
  if (!pw || !pi) return null;

  const lS = toV(pw[11]), rS = toV(pw[12]);
  const mid = lS.clone().add(rS).multiplyScalar(0.5);
  const k = AVATAR_SHOULDERS / Math.max(0.12, lS.distanceTo(rS));
  const toAvatar = (p) => p.clone().sub(mid).multiplyScalar(k).add(SHOULDER_MID);

  // repère 2D de l'image (en largeurs d'épaules), utilisé quand le poignet du corps est mal détecté
  const img = (l) => ({ x: l.x * aspect, y: l.y });
  const sL = img(pi[11]), sR = img(pi[12]);
  const sW = Math.max(0.05, Math.hypot(sL.x - sR.x, sL.y - sR.y));
  const sMid = { x: (sL.x + sR.x) / 2, y: (sL.y + sR.y) / 2 };
  const fromImage = (l) => {
    const q = img(l);
    return new V(
      ((q.x - sMid.x) / sW) * AVATAR_SHOULDERS,
      SHOULDER_MID.y - ((q.y - sMid.y) / sW) * AVATAR_SHOULDERS,
      0.28
    );
  };

  // associer chaque main détectée à un côté : poignet du corps le plus proche
  // (un poignet peu visible, par exemple hors cadre, compte moins)
  let list = (hands?.landmarks || []).map((lm, i) => ({ lm, wl: hands.worldLandmarks[i] }));
  // une même main parfois détectée deux fois : on garde une seule détection
  if (list.length >= 2 && dist2(img(list[0].lm[9]), img(list[1].lm[9])) < 0.004) list = [list[0]];
  const cost = (h, key) => {
    const w = pi[WRIST[key]];
    const d = dist2(img(h.lm[0]), img(w));
    return (w.visibility ?? 1) < 0.5 ? d + 0.08 : d;
  };
  const assigned = {};
  if (list.length === 1) {
    assigned[cost(list[0], 'R') <= cost(list[0], 'L') ? 'R' : 'L'] = list[0];
  } else if (list.length >= 2) {
    const [a, b] = list;
    if (cost(a, 'R') + cost(b, 'L') <= cost(a, 'L') + cost(b, 'R')) { assigned.R = a; assigned.L = b; }
    else { assigned.R = b; assigned.L = a; }
  }

  const out = { R: null, L: null };
  for (const key of ['R', 'L']) {
    const h = assigned[key];
    if (!h) continue;
    const w = pi[WRIST[key]];
    const agrees = (w.visibility ?? 1) >= 0.5 && dist2(img(h.lm[0]), img(w)) < 0.01;
    const wrist = agrees ? toAvatar(toV(pw[WRIST[key]])) : fromImage(h.lm[0]);
    out[key] = handSpec(key, h.wl, wrist);
  }
  return out;
}

function handSpec(key, worldLm, wristPos) {
  const side = key === 'R' ? -1 : 1;
  const t = -side; // côté du pouce dans le repère de la main
  const P = worldLm.map(toV);

  // repère de la main : Y = vers les doigts, Z = sortie de la paume, X = Y × Z
  const Y = new V().subVectors(P[9], P[0]).normalize();
  const X = new V().subVectors(P[5], P[17]).multiplyScalar(t);
  X.addScaledVector(Y, -X.dot(Y)).normalize();
  const Z = new V().crossVectors(X, Y);

  const center = wristPos.clone().addScaledVector(Y, PALM_HALF);

  // flexion des doigts
  const f = FINGERS.map(([m, p, d, tip]) => [
    clamp(angle(P[0], P[m], P[p]) / 1.55, 0, 1),
    clamp(angle(P[m], P[p], P[d]) / 1.75, 0, 1),
    clamp(angle(P[p], P[d], P[tip]) / 1.25, 0, 1),
  ]);
  const spreadAngle = new V().subVectors(P[6], P[5]).normalize()
    .angleTo(new V().subVectors(P[18], P[17]).normalize());
  const spread = clamp((spreadAngle - 0.12) / 0.55, -0.6, 1);

  // pouce : direction dans le repère de la main + flexion
  const td = new V().subVectors(P[2], P[1]).normalize();
  const tdir = [td.dot(X) * t, td.dot(Y), td.dot(Z)];
  const tb = clamp((angle(P[1], P[2], P[3]) + angle(P[2], P[3], P[4])) / 2 / 1.0, 0, 1);

  const U = (w) => [w.x * side, w.y, w.z];
  return { at: U(center), f: U(Y), p: U(Z), s: { f, spread, t: { d: tdir, b: tb } } };
}

// ---------- Construction d'un signe à partir d'un enregistrement ----------

const flatten = (h) => [
  ...h.at, ...h.f, ...h.p, ...h.s.f.flat(), h.s.spread, ...h.s.t.d, h.s.t.b,
];
const r = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;
function unflatten(a) {
  const n = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => r(x / l)); };
  return {
    at: a.slice(0, 3).map((x) => r(x)),
    f: n(a.slice(3, 6)),
    p: n(a.slice(6, 9)),
    s: {
      f: [0, 1, 2, 3].map((i) => a.slice(9 + i * 3, 12 + i * 3).map((x) => r(x, 2))),
      spread: r(a[21], 2),
      t: { d: a.slice(22, 25).map((x) => r(x, 2)), b: r(a[25], 2) },
    },
  };
}

const isActive = (h) => h && h.at[1] > 1.05; // main levée au-dessus de la taille

/**
 * samples : [{ t (s), R, L }] → signe { frames } ou null si aucune main n'est levée.
 */
export function buildSign(samples, { fps = 10 } = {}) {
  if (!samples.length) return null;
  let a = samples.findIndex((s) => isActive(s.R) || isActive(s.L));
  if (a < 0) return null;
  let b = samples.length - 1;
  while (b > a && !isActive(samples[b].R) && !isActive(samples[b].L)) b--;
  a = Math.max(0, a - 2);
  b = Math.min(samples.length - 1, b + 2);
  const clip = samples.slice(a, b + 1);

  // séries par main : vecteurs numériques, trous comblés par la dernière valeur connue
  const series = {};
  for (const key of ['R', 'L']) {
    const seen = clip.some((s) => s[key]);
    if (!seen) { series[key] = null; continue; }
    let last = null;
    const raw = clip.map((s) => (s[key] ? (last = flatten(s[key])) : last));
    const firstIdx = raw.findIndex(Boolean);
    for (let i = 0; i < firstIdx; i++) raw[i] = null; // pas encore visible → main au repos
    // lissage (moyenne glissante sur 5 échantillons)
    series[key] = raw.map((v, i) => {
      if (!v) return null;
      const win = raw.slice(Math.max(0, i - 2), i + 3).filter(Boolean);
      return v.map((_, j) => win.reduce((acc, w) => acc + w[j], 0) / win.length);
    });
  }

  // ré-échantillonnage à `fps` images par seconde
  const t0 = clip[0].t, t1 = clip[clip.length - 1].t;
  const frames = [];
  const step = 1 / fps;
  let j = 0;
  for (let t = t0; t <= t1 + 1e-6; t += step) {
    while (j < clip.length - 1 && Math.abs(clip[j + 1].t - t) <= Math.abs(clip[j].t - t)) j++;
    const fr = { d: frames.length ? r(step) : 0.35 };
    for (const key of ['R', 'L']) {
      const v = series[key]?.[j];
      fr[key] = v ? unflatten(v) : null;
    }
    frames.push(fr);
  }
  if (frames.length) frames[frames.length - 1].h = 0.2;
  return { frames, duration: r(t1 - t0, 2) };
}
