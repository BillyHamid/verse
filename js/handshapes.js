// Configurations de la main (handshapes).
// Chaque doigt [index, majeur, annulaire, auriculaire] = [flexion base, milieu, bout], de 0 (tendu) à 1 (plié).
// spread : écartement des doigts (négatif = doigts croisés).
// t : pouce. d = direction [vers l'extérieur, vers le haut, vers la paume], b = flexion du pouce (0..1).
// Dernier paramètre (facultatif) : doigts dont le bout touche la pulpe du pouce (0 = index … 3 = auriculaire).

const E = [0, 0, 0];               // doigt tendu
const F = [1, 1, 1];               // doigt replié (poing)
const CV = [0.3, 0.45, 0.35];      // doigt arrondi (forme C)
const HK = [0.15, 1, 0.8];         // doigt crochet
const BT = [1, 0.05, 0.05];        // plié à la base, droit ensuite
const TOUCH = [0.6, 0.7, 0.5];     // le bout touche le pouce

const T = {
  out:       { d: [1, 0.6, 0.35],     b: 0 },     // pouce écarté (L, 5, Y)
  side:      { d: [0.35, 1, 0.25],    b: 0.05 },  // pouce le long de l'index
  across:    { d: [-0.55, 0.55, 0.7], b: 0.45 },  // pouce replié dans la paume
  fistSide:  { d: [0.15, 1, 0.45],    b: 0.05 },  // poing, pouce contre l'index (A)
  fistFront: { d: [-0.45, 0.55, 0.95], b: 0.65 }, // poing, pouce devant les doigts (S)
  under:     { d: [-0.55, 0.6, 0.85], b: 0.9 },   // pouce sous les doigts (E, M, N)
  o:         { d: [-0.05, 0.65, 1],   b: 0.55 },  // pouce rejoint les doigts (O)
  c:         { d: [0.35, 0.65, 1],    b: 0.25 },  // forme C
  hold:      { d: [-0.45, 0.6, 0.95], b: 0.75 },  // pouce tient annulaire/auriculaire
};

const S = (f, t, spread = 0, touch = null) => ({ f, t: touch ? { ...t, to: touch, w: 1 } : t, spread });

export const HANDSHAPES = {
  relaxed: S([[0.12, 0.2, 0.12], [0.18, 0.3, 0.18], [0.24, 0.38, 0.22], [0.3, 0.45, 0.26]], { d: [0.45, 0.95, 0.4], b: 0.15 }, 0.2),
  B: S([E, E, E, E], T.across),
  flat: S([E, E, E, E], T.side),
  bent: S([BT, BT, BT, BT], T.side),
  open5: S([E, E, E, E], T.out, 1),
  S: S([F, F, F, F], T.fistFront),
  A: S([F, F, F, F], T.fistSide),
  index: S([E, F, F, F], T.hold),
  V: S([E, E, F, F], T.hold, 0.7),
  H: S([E, E, F, F], T.hold),
  ILY: S([E, F, F, E], T.out, 0.3),
  C: S([CV, CV, CV, CV], T.c),
  O: S([[0.5, 0.6, 0.45], [0.55, 0.6, 0.45], [0.6, 0.6, 0.45], [0.65, 0.6, 0.45]], T.o, 0, [0, 1]),
  flatO: S([[0.78, 0.4, 0.25], [0.78, 0.4, 0.25], [0.78, 0.4, 0.25], [0.82, 0.4, 0.25]], { d: [-0.1, 0.85, 0.85], b: 0.15 }, 0, [0, 1]),
  claw: S([HK, HK, HK, HK], T.c, 0.8),
  NOo: S([E, E, F, F], T.out),
  NOc: S([[0.6, 0.6, 0.4], [0.6, 0.6, 0.4], F, F], T.o, 0, [0, 1]),
};

const H = HANDSHAPES;
Object.assign(H, {
  // Alphabet manuel (inspiré de l'alphabet ASL ; la plupart des lettres sont proches en LSF)
  L_A: H.A,
  L_B: H.B,
  L_C: H.C,
  L_D: S([E, TOUCH, TOUCH, TOUCH], T.o, 0, [1, 2]),
  L_E: S([[0.55, 1, 0.9], [0.55, 1, 0.9], [0.55, 1, 0.9], [0.6, 1, 0.9]], T.under),
  L_F: S([[0.55, 0.65, 0.45], E, E, E], T.o, 0.45, [0]),
  L_G: S([E, F, F, F], { d: [0.6, 1, 0.45], b: 0 }),
  L_H: H.H,
  L_I: S([F, F, F, E], T.fistFront),
  L_J: S([F, F, F, E], T.fistFront),
  L_K: S([E, [0.4, 0, 0], F, F], { d: [-0.05, 1, 0.7], b: 0 }, 0.5),
  L_L: S([E, F, F, F], T.out),
  L_M: S([[0.85, 0.9, 0.6], [0.85, 0.9, 0.6], [0.85, 0.9, 0.6], F], T.under),
  L_N: S([[0.85, 0.9, 0.6], [0.85, 0.9, 0.6], F, F], T.under),
  L_O: H.O,
  L_P: S([E, [0.4, 0, 0], F, F], { d: [-0.05, 1, 0.7], b: 0 }, 0.5),
  L_Q: S([E, F, F, F], { d: [0.6, 1, 0.45], b: 0 }),
  L_R: S([E, E, F, F], T.hold, -0.55),
  L_S: H.S,
  L_T: S([[0.75, 0.85, 0.5], F, F, F], { d: [-0.15, 0.85, 0.8], b: 0.25 }),
  L_U: H.H,
  L_V: H.V,
  L_W: S([E, E, E, F], T.hold, 0.6),
  L_X: S([HK, F, F, F], T.fistFront),
  L_Y: S([F, F, F, E], T.out),
  L_Z: H.index,
  // Chiffres
  N_0: H.O,
  N_1: H.index,
  N_2: H.V,
  N_3: S([E, E, F, F], T.out, 0.6),
  N_4: S([E, E, E, E], T.across, 0.7),
  N_5: H.open5,
  N_6: S([E, E, E, TOUCH], { d: [-0.8, 0.6, 0.9], b: 0.45 }, 0.5, [3]),
  N_7: S([E, E, TOUCH, E], { d: [-0.6, 0.6, 0.9], b: 0.4 }, 0.5, [2]),
  N_8: S([E, TOUCH, E, E], { d: [-0.35, 0.6, 0.95], b: 0.4 }, 0.5, [1]),
  N_9: S([[0.55, 0.65, 0.45], E, E, E], T.o, 0.5, [0]),
});

export function getShape(name) {
  if (name && typeof name === 'object') return name; // configuration capturée (inline)
  return HANDSHAPES[name] || HANDSHAPES.relaxed;
}

export function cloneShape(s) {
  return { f: s.f.map((a) => [...a]), spread: s.spread, t: { d: [...s.t.d], b: s.t.b, to: s.t.to || null, w: s.t.w || 0 } };
}

const lerp = (a, b, k) => a + (b - a) * k;

/**
 * Interpole deux configurations. `stagger` (0..0.3) décale un peu les doigts dans le temps :
 * l'index part le premier, l'auriculaire suit, comme une vraie main (et non un bloc).
 */
export function lerpShape(a, b, k, out, stagger = 0) {
  const kf = (i) => (stagger ? Math.min(1, Math.max(0, (k - i * stagger / 3) / (1 - stagger))) : k);
  for (let i = 0; i < 4; i++) {
    const ki = kf(i);
    for (let j = 0; j < 3; j++) out.f[i][j] = lerp(a.f[i][j], b.f[i][j], ki);
  }
  out.spread = lerp(a.spread, b.spread, k);
  for (let j = 0; j < 3; j++) out.t.d[j] = lerp(a.t.d[j], b.t.d[j], k);
  out.t.b = lerp(a.t.b, b.t.b, k);
  // contact pouce–doigts : il s'établit (ou se défait) progressivement
  out.t.w = lerp(a.t.w || 0, b.t.w || 0, k);
  out.t.to = k < 0.5 ? a.t.to || b.t.to : b.t.to || a.t.to;
  return out;
}
