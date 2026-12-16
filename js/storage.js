// Stockage des signes enregistrés.
// - dans ce navigateur (localStorage)
// - dans le projet : data/signes.json (exporté depuis la page d'enregistrement)

const KEY = 'signe.customSigns';

export function loadCustom() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function saveCustom(signs) {
  localStorage.setItem(KEY, JSON.stringify(signs));
}

export async function loadProjectSigns() {
  try {
    const r = await fetch('data/signes.json', { cache: 'no-store' });
    if (!r.ok) return {};
    const data = await r.json();
    for (const s of Object.values(data)) s.custom = true;
    return data;
  } catch {
    return {};
  }
}

export function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
