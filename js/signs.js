// Dictionnaire de signes.
//
// ⚠️ Prototype : ces signes sont des approximations (surtout inspirées de l'ASL et de gestes
// courants). Ils doivent être vérifiés et corrigés avec des personnes sourdes qui pratiquent
// la langue des signes visée (LSF, langue des signes de Côte d'Ivoire, etc.).
//
// Repère (en mètres), vu depuis l'avatar :
//   u = latéral, positif vers le côté de la main qui signe (la main gauche est en miroir)
//   y = hauteur depuis le sol, z = vers l'avant (vers la caméra)
// Une main = { at: centre de la paume, f: direction des doigts, p: direction de la paume, s: configuration }
// Une étape = { d: durée du mouvement (s), h: tenue (s), R: main droite, L: main gauche, face }
// R/L absent → reprend l'étape précédente du même signe ; null → main au repos.

const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const sub = (a, b) => a.map((x, i) => x - b[i]);
const mul = (a, k) => a.map((x) => x * k);

/** Centre de la paume pour que le bout des doigts touche `point`. */
const tipTo = (point, f, reach = 0.135) => sub(point, mul(norm(f), reach));

// Repères sur le corps (u, y, z)
export const P = {
  temple: [0.075, 1.705, 0.075],
  mouth: [0, 1.605, 0.11],
  chin: [0.01, 1.57, 0.095],
  cheek: [0.088, 1.64, 0.06],
  mouthSide: [0.035, 1.595, 0.095],
  chest: [0, 1.31, 0.115],
  chestSide: [0.075, 1.34, 0.105],
  spell: [0.17, 1.36, 0.27],
};

const UP = [0, 1, 0], FWD = [0, 0, 1], BACK = [0, 0, -1], DOWN = [0, -1, 0], IN = [-1, 0, 0];

function circle(c, r, n, base) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push({ d: 0.11, R: { ...base, at: [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2]] } });
  }
  return out;
}

const merciStart = { at: tipTo(P.chin, [0, 1, -0.05]), f: [0, 1, -0.05], p: BACK, s: 'B' };
const svpBase = { f: [-0.25, 1, 0], p: BACK, s: 'B' };

export const SIGNS = {
  BONJOUR: {
    words: ['bonjour', 'salut', 'bonsoir', 'coucou', 'hello'],
    face: 'smile',
    frames: [
      { d: 0.38, h: 0.08, R: { at: tipTo(P.temple, [-1, 0.3, 0.15]), f: [-1, 0.3, 0.15], p: [0, -0.4, 1], s: 'B' } },
      { d: 0.42, R: { at: [0.24, 1.6, 0.3], f: [-0.5, 0.45, 0.7], p: [0.35, -0.3, 1] } },
    ],
  },
  AU_REVOIR: {
    words: [],
    face: 'smile',
    frames: [
      { d: 0.3, R: { at: [0.2, 1.5, 0.25], f: [0, 1, 0.05], p: FWD, s: 'B' } },
      { d: 0.15, R: { s: 'bent' } },
      { d: 0.15, R: { s: 'B' } },
      { d: 0.15, R: { s: 'bent' } },
      { d: 0.15, R: { s: 'B' } },
    ],
  },
  MERCI: {
    words: ['merci'],
    face: 'smile',
    frames: [
      { d: 0.35, h: 0.1, R: merciStart },
      { d: 0.45, R: { at: [0.07, 1.36, 0.36], f: [0.05, 0.25, 1], p: [0, 1, -0.25] } },
    ],
  },
  OUI: {
    words: ['oui', 'ouais', 'ok'],
    face: 'yes',
    frames: [
      { d: 0.3, R: { at: [0.14, 1.3, 0.3], f: [0, 1, 0.1], p: FWD, s: 'S' } },
      { d: 0.16, R: { f: [0, 0.15, 1], p: [0, -1, 0.15] } },
      { d: 0.16, R: { f: [0, 1, 0.1], p: FWD } },
      { d: 0.16, R: { f: [0, 0.15, 1], p: [0, -1, 0.15] } },
      { d: 0.16, R: { f: [0, 1, 0.1], p: FWD } },
    ],
  },
  NON: {
    words: ['non', 'pas', 'jamais'],
    face: 'neg',
    frames: [
      { d: 0.3, R: { at: [0.14, 1.38, 0.3], f: [0, 1, 0.35], p: [0, -0.35, 1], s: 'NOo' } },
      { d: 0.14, R: { s: 'NOc' } },
      { d: 0.14, R: { s: 'NOo' } },
      { d: 0.14, R: { s: 'NOc' } },
    ],
  },
  MOI: {
    words: ['je', 'moi', 'me', 'j', 'mon', 'ma', 'mes'],
    frames: [
      { d: 0.35, h: 0.2, R: { at: tipTo(P.chest, [-0.15, -0.05, -1], 0.13), f: [-0.15, -0.05, -1], p: [-0.4, -1, 0], s: 'index' } },
    ],
  },
  TOI: {
    words: ['tu', 'toi', 'te', 't', 'vous', 'ton', 'ta', 'tes', 'votre', 'vos'],
    frames: [
      { d: 0.35, R: { at: [0.12, 1.3, 0.3], f: [-0.15, 0, 1], p: DOWN, s: 'index' } },
      { d: 0.18, h: 0.12, R: { at: [0.1, 1.3, 0.37] } },
    ],
  },
  IL: {
    words: ['il', 'elle', 'lui', 'ils', 'elles', 'son', 'sa', 'ses', 'leur'],
    frames: [
      { d: 0.35, R: { at: [0.25, 1.3, 0.26], f: [1, 0, 0.6], p: DOWN, s: 'index' } },
      { d: 0.18, h: 0.12, R: { at: [0.28, 1.3, 0.29] } },
    ],
  },
  NOUS: {
    words: ['nous', 'notre', 'nos', 'on'],
    frames: [
      { d: 0.35, R: { at: tipTo(P.chestSide, [-0.2, -0.1, -1], 0.13), f: [-0.2, -0.1, -1], p: [-1, 0, 0.2], s: 'index' } },
      { d: 0.25, R: { at: [0.0, 1.38, 0.26], f: [-0.5, 0, -1] } },
      { d: 0.25, h: 0.1, R: { at: tipTo([-0.075, 1.34, 0.105], [0.3, -0.1, -1], 0.13), f: [0.3, -0.1, -1] } },
    ],
  },
  AIMER: {
    words: ['aimer', 'aime', 'aimes', 'aiment', 'adore', 'adorer', 'amour'],
    face: 'smile',
    frames: [
      {
        d: 0.45, h: 0.45,
        R: { at: [-0.03, 1.32, 0.2], f: [-0.7, 0.7, 0], p: BACK, s: 'S' },
        L: { at: [-0.03, 1.32, 0.16], f: [-0.7, 0.7, 0], p: BACK, s: 'S' },
      },
    ],
  },
  JE_T_AIME: {
    words: [],
    face: 'smile',
    frames: [
      { d: 0.35, h: 0.15, R: { at: [0.15, 1.38, 0.28], f: [0, 1, 0.05], p: FWD, s: 'ILY' } },
      { d: 0.25, h: 0.25, R: { at: [0.15, 1.39, 0.33] } },
    ],
  },
  AIDER: {
    words: ['aider', 'aide', 'aides', 'aidez', 'aidons', 'secours'],
    frames: [
      {
        d: 0.4, h: 0.05,
        L: { at: [0.0, 1.17, 0.3], f: [-0.5, 0, 1], p: UP, s: 'B' },
        R: { at: [0.025, 1.235, 0.3], f: UP, p: IN, s: 'A' },
      },
      { d: 0.35, h: 0.1, L: { at: [0.0, 1.27, 0.3] }, R: { at: [0.025, 1.335, 0.3] } },
    ],
  },
  BIEN: {
    words: ['bien', 'bon', 'bonne', 'super', 'genial'],
    face: 'smile',
    frames: [
      { d: 0.35, h: 0.08, R: merciStart, L: { at: [0.03, 1.2, 0.29], f: [-0.5, 0, 1], p: UP, s: 'B' } },
      { d: 0.4, h: 0.15, R: { at: [0.02, 1.245, 0.3], f: [-0.2, 0.1, 1], p: UP } },
    ],
  },
  SVP: {
    words: ['s il vous plait', 's il te plait', 'svp', 'stp'],
    face: 'smile',
    frames: [
      { d: 0.35, R: { ...svpBase, at: [0.08, 1.32, 0.15] } },
      ...circle([0.03, 1.32, 0.15], 0.05, 6, svpBase),
    ],
  },
  NOM: {
    words: ['nom', 'appelle', 'appelles', 'appelez', 'prenom', 'appeler'],
    frames: [
      {
        d: 0.4,
        L: { at: [0.03, 1.25, 0.28], f: [-1, 0, 0.25], p: [0, -0.3, -1], s: 'H' },
        R: { at: [0.0, 1.29, 0.31], f: [-1, 0.1, 0.45], p: [0, -0.6, -1], s: 'H' },
      },
      { d: 0.12, R: { at: [0.0, 1.275, 0.31] } },
      { d: 0.12, R: { at: [0.0, 1.29, 0.31] } },
      { d: 0.12, h: 0.1, R: { at: [0.0, 1.275, 0.31] } },
    ],
  },
  SOURD: {
    words: ['sourd', 'sourde', 'sourds', 'sourdes', 'malentendant', 'malentendante', 'malentendants'],
    frames: [
      { d: 0.35, h: 0.08, R: { at: tipTo(P.cheek, [-0.35, 0.15, -1], 0.13), f: [-0.35, 0.15, -1], p: DOWN, s: 'index' } },
      { d: 0.25, h: 0.15, R: { at: tipTo(P.mouthSide, [-0.25, 0.1, -1], 0.13), f: [-0.25, 0.1, -1] } },
    ],
  },
  MANGER: {
    words: ['manger', 'mange', 'manges', 'mangez', 'mangeons', 'faim', 'nourriture', 'repas'],
    frames: [
      { d: 0.35, R: { at: tipTo(P.mouth, [-0.6, 0.1, -0.8], 0.1), f: [-0.6, 0.1, -0.8], p: DOWN, s: 'flatO' } },
      { d: 0.14, R: { at: tipTo([0, 1.605, 0.155], [-0.6, 0.1, -0.8], 0.1) } },
      { d: 0.14, R: { at: tipTo(P.mouth, [-0.6, 0.1, -0.8], 0.1) } },
      { d: 0.14, R: { at: tipTo([0, 1.605, 0.155], [-0.6, 0.1, -0.8], 0.1) } },
    ],
  },
  BOIRE: {
    words: ['boire', 'bois', 'boit', 'buvez', 'soif', 'eau'],
    frames: [
      { d: 0.35, R: { at: [0.05, 1.5, 0.18], f: UP, p: IN, s: 'C' } },
      { d: 0.4, h: 0.15, R: { at: [0.04, 1.55, 0.15], f: [0, 0.75, -0.65] } },
    ],
  },
  QUOI: {
    words: ['quoi', 'pourquoi', 'comment', 'quel', 'quelle'],
    face: 'wh',
    frames: [
      {
        d: 0.35,
        R: { at: [0.2, 1.2, 0.3], f: [0.2, 0, 1], p: UP, s: 'open5' },
        L: { at: [0.2, 1.2, 0.3], f: [0.2, 0, 1], p: UP, s: 'open5' },
      },
      { d: 0.18, R: { at: [0.24, 1.2, 0.3] }, L: { at: [0.17, 1.2, 0.3] } },
      { d: 0.18, R: { at: [0.17, 1.2, 0.3] }, L: { at: [0.24, 1.2, 0.3] } },
      { d: 0.18, h: 0.1, R: { at: [0.21, 1.2, 0.3] }, L: { at: [0.21, 1.2, 0.3] } },
    ],
  },
  MAISON: {
    words: ['maison', 'chez', 'domicile', 'logement'],
    frames: [
      {
        d: 0.4, h: 0.05,
        R: { at: [0.1, 1.42, 0.3], f: [-1, 1, 0], p: [-1, -1, 0], s: 'B' },
        L: { at: [0.1, 1.42, 0.3], f: [-1, 1, 0], p: [-1, -1, 0], s: 'B' },
      },
      { d: 0.35, R: { at: [0.19, 1.33, 0.3] }, L: { at: [0.19, 1.33, 0.3] } },
      { d: 0.3, h: 0.1, R: { at: [0.19, 1.18, 0.3], f: UP, p: IN }, L: { at: [0.19, 1.18, 0.3], f: UP, p: IN } },
    ],
  },
  BRAVO: {
    words: ['bravo', 'felicitations', 'applaudir'],
    face: 'smile',
    frames: [
      {
        d: 0.35,
        R: { at: [0.22, 1.56, 0.2], f: [0.1, 1, 0.1], p: FWD, s: 'open5' },
        L: { at: [0.22, 1.56, 0.2], f: [0.1, 1, 0.1], p: FWD, s: 'open5' },
      },
      { d: 0.13, R: { p: [-0.8, 0, 0.6] }, L: { p: [-0.8, 0, 0.6] } },
      { d: 0.13, R: { p: [0.8, 0, 0.6] }, L: { p: [0.8, 0, 0.6] } },
      { d: 0.13, R: { p: [-0.8, 0, 0.6] }, L: { p: [-0.8, 0, 0.6] } },
      { d: 0.13, R: { p: [0.8, 0, 0.6] }, L: { p: [0.8, 0, 0.6] } },
    ],
  },
};

// Expressions de plusieurs mots → signe(s)
export const PHRASES = {
  'au revoir': ['AU_REVOIR'],
  'a bientot': ['AU_REVOIR'],
  'je t aime': ['JE_T_AIME'],
  'je vous aime': ['JE_T_AIME'],
  's il vous plait': ['SVP'],
  's il te plait': ['SVP'],
  'comment ca va': ['BIEN', 'TOI'],
  'ca va': ['BIEN'],
  'd accord': ['OUI'],
  'je m appelle': ['MOI', 'NOM'],
};

// Orientation spéciale de certaines lettres de l'alphabet manuel
const LETTER_ORI = {
  C: { p: [-1, 0, 0.4] },
  O: { p: [-1, 0, 0.4] },
  G: { f: [-1, 0, 0.1], p: BACK },
  H: { f: [-1, 0, 0.1], p: BACK },
  P: { f: [0, -0.6, 0.8], p: [0, -0.8, -0.6] },
  Q: { f: [-0.1, -1, 0.2], p: BACK },
  X: { p: [-1, 0, 0.3] },
};

/** Étapes pour épeler un caractère (lettre a-z ou chiffre 0-9). */
export function spellFrames(ch) {
  const isDigit = /[0-9]/.test(ch);
  const L = ch.toUpperCase();
  const s = isDigit ? `N_${ch}` : `L_${L}`;
  const base = { at: P.spell, f: [0, 1, 0.05], p: FWD, s, ...(LETTER_ORI[L] || {}) };
  const [u, y, z] = P.spell;
  if (L === 'J') {
    return [
      { d: 0.2, R: base },
      { d: 0.22, h: 0.12, R: { at: [u - 0.03, y - 0.05, z], f: [-0.3, 0.8, 0.2], p: BACK } },
    ];
  }
  if (L === 'Z') {
    return [
      { d: 0.2, R: { ...base, at: [u + 0.03, y + 0.04, z] } },
      { d: 0.12, R: { at: [u - 0.04, y + 0.04, z] } },
      { d: 0.12, R: { at: [u + 0.03, y - 0.03, z] } },
      { d: 0.12, h: 0.1, R: { at: [u - 0.04, y - 0.03, z] } },
    ];
  }
  return [{ d: 0.2, h: 0.24, R: base }];
}
