import { Animator } from './animator.js';
import { translate, registerSigns } from './translator.js';
import { SIGNS } from './signs.js';
import { createRecognizer, speechSupported } from './speech.js';
import { createStage } from './stage.js';
import { loadCustom, loadProjectSigns } from './storage.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');

// ---------- Scène 3D ----------
const { avatar, renderer, scene, camera, controls, onTick } = createStage(stage);
const animator = new Animator(avatar);
onTick((dt) => animator.update(dt));
$('loading').remove();

// ---------- Carte de Box'A : état en direct ----------
const persona = { dot: $('personaDot'), state: $('personaState'), listening: false, signing: false };
function showState() {
  const { dot, state, listening, signing } = persona;
  if (!dot) return;
  dot.className = 'persona-dot' + (signing ? ' busy' : listening ? ' listen' : '');
  state.textContent = signing ? 'je signe…' : listening ? 'j’écoute…' : 'en ligne';
}

// ---------- Glose ----------
const glossEl = $('gloss');
const nowEl = $('now');
const captionEl = $('caption');
const chips = new Map(); // gi → élément

function showGloss(items, ids, replace) {
  if (replace) { glossEl.innerHTML = ''; chips.clear(); }
  if (!items.length && !chips.size) {
    glossEl.innerHTML = '<span class="muted">Aucun signe trouvé</span>';
    return;
  }
  glossEl.querySelector('.muted')?.remove();
  items.forEach((it, i) => {
    const el = document.createElement('span');
    el.className = `g ${it.kind}`;
    el.textContent = it.gloss;
    el.dataset.label = it.kind === 'spell' ? it.gloss : it.gloss;
    glossEl.append(el);
    chips.set(ids[i], el);
  });
}

animator.onGloss = (gi) => {
  for (const [id, el] of chips) {
    el.classList.toggle('active', id === gi);
    if (id < gi) el.classList.add('done');
  }
  const el = chips.get(gi);
  nowEl.textContent = el ? el.dataset.label : '';
  persona.signing = true;
  showState();
};
animator.onIdle = () => {
  for (const el of chips.values()) { el.classList.remove('active'); el.classList.add('done'); }
  nowEl.textContent = '';
  persona.signing = false;
  showState();
};

function sign(text, { replace = true } = {}) {
  if (!text.trim()) return;
  if (replace) animator.stop();
  captionEl.classList.remove('interim');
  captionEl.textContent = text;
  const items = translate(text);
  const ids = animator.enqueue(items);
  showGloss(items, ids, replace);
}

// ---------- Saisie texte ----------
const input = $('text');
$('go').addEventListener('click', () => sign(input.value));
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') sign(input.value); });

const EXAMPLES = [
  "Bonjour, je m'appelle Box'A",
  'Merci beaucoup',
  'Tu es sourd ?',
  "Je t'aime",
  'Comment ça va ?',
  'Nous voulons manger',
  'Bravo !',
];
for (const ex of EXAMPLES) {
  const b = document.createElement('button');
  b.className = 'chip';
  b.type = 'button';
  b.textContent = ex;
  b.addEventListener('click', () => { input.value = ex; sign(ex); });
  $('examples').append(b);
}

function renderDict() {
  const dict = $('dict');
  dict.innerHTML = '';
  for (const [id, s] of Object.entries(SIGNS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = id.replace(/_/g, ' ').toLowerCase();
    if (s.custom) { b.classList.add('custom'); b.title = 'Signe enregistré'; }
    b.addEventListener('click', () => {
      animator.stop();
      const item = { gloss: id.replace(/_/g, ' '), kind: 'sign', frames: s.frames, face: s.face || null };
      captionEl.textContent = '';
      showGloss([item], animator.enqueue([item]), true);
    });
    dict.append(b);
  }
}
renderDict();

// signes enregistrés : fichier du projet (data/signes.json) puis ceux de ce navigateur
loadProjectSigns().then((proj) => {
  registerSigns(proj);
  registerSigns(loadCustom());
  renderDict();
});

// ---------- Vitesse ----------
const speed = $('speed');
speed.addEventListener('input', () => {
  animator.speed = Number(speed.value);
  $('speedVal').textContent = `${Number(speed.value).toFixed(1)}×`;
});

// ---------- Micro ----------
const micBtn = $('mic');
const micLabel = $('micLabel');
const micHint = $('micHint');

if (!speechSupported()) {
  micBtn.disabled = true;
  micHint.textContent = "La reconnaissance vocale n'est pas disponible dans ce navigateur. Utilisez Chrome ou Edge, ou écrivez une phrase.";
} else {
  const rec = createRecognizer({
    onInterim: (t) => { captionEl.classList.add('interim'); captionEl.textContent = t; },
    onFinal: (t) => sign(t, { replace: !animator.busy }),
    onState: (on) => {
      micBtn.setAttribute('aria-pressed', String(on));
      micLabel.textContent = on ? 'J’écoute… (arrêter)' : 'Parler';
      persona.listening = on;
      showState();
    },
    onError: (err) => {
      micBtn.setAttribute('aria-pressed', 'false');
      micLabel.textContent = 'Parler';
      persona.listening = false;
      showState();
      micHint.textContent =
        err === 'not-allowed'
          ? "Accès au micro refusé. Autorisez le micro dans le navigateur puis réessayez."
          : `Erreur de reconnaissance vocale : ${err}`;
    },
  });
  micBtn.addEventListener('click', () => (rec.listening ? rec.stop() : rec.start()));
}

// accès pour le débogage dans la console
window.signe = { avatar, animator, translate, camera, controls, renderer, scene };
if (new URLSearchParams(location.search).has('debug')) {
  import('./debug.js').then((m) => m.installDebug(window.signe));
}
