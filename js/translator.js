// Traduction (très simplifiée) : texte français → suite de signes.
// Étape suivante possible : utiliser un modèle de langue pour produire une vraie "glose"
// respectant la grammaire de la langue des signes (ordre des mots, espace, expressions du visage).
import { SIGNS, PHRASES, spellFrames } from './signs.js';

// Mots souvent omis en langue des signes (articles, auxiliaires…)
const STOP = new Set(
  ('le la les l un une des du de d et ou a au aux ce c cet cette ces en y ne n s ' +
   'suis es est sommes etes sont ai as avons avez ont etre avoir que qu qui dont ' +
   'beaucoup tres vraiment aussi alors donc mais pour par avec dans sur sous m se')
    .split(' ')
);

const NUMBERS = { deux: '2', trois: '3', quatre: '4', cinq: '5', six: '6', sept: '7', huit: '8', neuf: '9', zero: '0' };
const WH = new Set(['quoi', 'qui', 'ou', 'comment', 'pourquoi', 'quand', 'combien', 'quel', 'quelle']);

let WORDS = {};
function rebuildIndex() {
  WORDS = {};
  for (const [id, sign] of Object.entries(SIGNS)) {
    for (const raw of sign.words || []) {
      const w = normalize(raw);
      if (!w) continue;
      if (w.includes(' ')) PHRASES[w] = [id];
      else WORDS[w] = id;
    }
  }
}

/** Ajoute (ou remplace) des signes dans le dictionnaire. */
export function registerSigns(signs) {
  Object.assign(SIGNS, signs);
  rebuildIndex();
}

export function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bbox\s?['’`]\s?a\b/g, 'boxa') // le nom de la mascotte reste un seul mot (épelé B-O-X-A)
    .replace(/[’'`-]/g, ' ')
    .replace(/[^a-z0-9?\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

rebuildIndex();

/**
 * Retourne une liste d'éléments : { gloss, kind: 'sign'|'spell', frames, face }
 */
export function translate(text) {
  const isQuestion = text.includes('?');
  const tokens = normalize(text).replace(/\?/g, ' ').split(' ').filter(Boolean);
  const items = [];
  const phraseKeys = Object.keys(PHRASES).sort((a, b) => b.split(' ').length - a.split(' ').length);
  let hasWh = false;

  for (let i = 0; i < tokens.length; ) {
    // expressions de plusieurs mots (la plus longue d'abord)
    let matched = false;
    for (const key of phraseKeys) {
      const parts = key.split(' ');
      if (tokens.slice(i, i + parts.length).join(' ') === key) {
        for (const id of PHRASES[key]) items.push(signItem(id));
        if (parts.some((p) => WH.has(p))) hasWh = true;
        i += parts.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const w = tokens[i++];
    if (WH.has(w)) hasWh = true;
    if (WORDS[w]) { items.push(signItem(WORDS[w])); continue; }
    if (STOP.has(w)) continue;
    if (NUMBERS[w]) { items.push(spellItem(NUMBERS[w])); continue; }
    items.push(spellItem(w)); // mot inconnu → épelé (dactylologie)
  }

  if (isQuestion) {
    const face = hasWh ? 'wh' : 'q';
    for (const it of items) it.face = face;
  }
  return items;
}

function signItem(id) {
  const s = SIGNS[id];
  return { gloss: id.replace(/_/g, ' '), id, kind: 'sign', frames: s.frames, face: s.face || null };
}

function spellItem(word) {
  const chars = [...word].filter((c) => /[a-z0-9]/.test(c));
  const frames = [];
  let prev = null;
  for (const c of chars) {
    const f = spellFrames(c).map((fr) => ({ ...fr }));
    if (c === prev) {
      // lettre doublée : petit glissement latéral
      f[0] = { ...f[0], R: { ...f[0].R, at: [f[0].R.at[0] + 0.035, f[0].R.at[1], f[0].R.at[2]] } };
    }
    frames.push(...f);
    prev = c;
  }
  return { gloss: chars.join('-').toUpperCase(), id: null, kind: 'spell', frames, face: null };
}
