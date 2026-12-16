// Page d'enregistrement : webcam ou vidéo → MediaPipe (corps + mains) → signe pour l'avatar.
import { createStage } from './stage.js';
import { Animator, resolve } from './animator.js';
import { cloneShape, lerpShape } from './handshapes.js';
import { extractFrame, buildSign } from './capture.js';
import { normalize } from './translator.js';
import { loadCustom, saveCustom, downloadJSON } from './storage.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const POSE_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const MAX_SECONDS = 10;

const $ = (id) => document.getElementById(id);
const video = $('video');
const overlay = $('overlay');
const ctx = overlay.getContext('2d');
const statusEl = $('status');

// ---------- Avatar ----------
const { avatar, onTick } = createStage($('stage'));
const animator = new Animator(avatar);
let mode = 'live'; // 'live' : l'avatar imite la personne ; 'play' : il rejoue un signe
let current = null; // dernière détection { R, L }
const live = { R: resolve(null, 'R'), L: resolve(null, 'L') };

onTick((dt) => {
  if (mode === 'play') {
    animator.update(dt);
    if (!animator.busy && animator.atRest) setMode('live');
    return;
  }
  const k = 1 - Math.exp(-dt * 14);
  for (const key of ['R', 'L']) {
    const target = resolve(current?.[key] || null, key);
    const s = live[key];
    s.pos.lerp(target.pos, k);
    s.quat.slerp(target.quat, k);
    lerpShape(s.shape, target.shape, k, s.shape);
    avatar.setHand(key, s.pos, s.quat, s.shape);
  }
});

function setMode(m) {
  mode = m;
  $('stageTag').textContent = m === 'play' ? 'Lecture du signe' : 'Miroir';
  if (m === 'play') {
    // partir de la pose actuelle pour éviter un saut
    for (const key of ['R', 'L']) {
      const s = live[key];
      animator.state[key] = { pos: s.pos.clone(), quat: s.quat.clone(), shape: cloneShape(s.shape) };
    }
    animator.atRest = false;
  } else {
    for (const key of ['R', 'L']) {
      const s = animator.state[key];
      live[key] = { pos: s.pos.clone(), quat: s.quat.clone(), shape: cloneShape(s.shape) };
    }
  }
}

function playSign(sign, face) {
  animator.stop();
  setMode('play');
  animator.enqueue([{ gloss: '', kind: 'sign', frames: sign.frames, face: face || null }]);
}

// ---------- MediaPipe ----------
let models = null;
async function loadModels() {
  const vision = await import(`${MP}/vision_bundle.mjs`);
  const { FilesetResolver, HandLandmarker, PoseLandmarker, DrawingUtils } = vision;
  const fileset = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
  const make = async (Cls, opts, delegate) =>
    Cls.createFromOptions(fileset, { ...opts, baseOptions: { ...opts.baseOptions, delegate } });
  const create = async (Cls, opts) => {
    try { return await make(Cls, opts, 'GPU'); } catch { return make(Cls, opts, 'CPU'); }
  };
  const hand = await create(HandLandmarker, {
    baseOptions: { modelAssetPath: HAND_MODEL }, runningMode: 'VIDEO', numHands: 2,
  });
  const pose = await create(PoseLandmarker, {
    baseOptions: { modelAssetPath: POSE_MODEL }, runningMode: 'VIDEO', numPoses: 1,
  });
  return { hand, pose, draw: new DrawingUtils(ctx), HandLandmarker, PoseLandmarker };
}

loadModels()
  .then((m) => {
    models = m;
    statusEl.textContent = 'Prêt. Démarrez la caméra ou importez une vidéo.';
    const url = new URLSearchParams(location.search).get('video');
    if (url) openVideo(url);
  })
  .catch((e) => {
    console.error(e);
    statusEl.textContent = `Impossible de charger la détection (connexion internet nécessaire) : ${e.message || e}`;
  });

// ---------- Boucle de détection ----------
let lastTime = -1;
let fpsCount = 0, fpsTime = performance.now(), fps = 0;

function loop() {
  requestAnimationFrame(loop);
  if (!models || source !== 'camera' || video.readyState < 2 || video.paused || video.ended) return;
  if (video.currentTime === lastTime) return;
  lastTime = video.currentTime;
  const ts = performance.now();
  const pose = models.pose.detectForVideo(video, ts);
  const hands = models.hand.detectForVideo(video, ts);
  draw(pose, hands);
  current = extractFrame(pose, hands, video.videoWidth / video.videoHeight);
  if (recording) {
    const t = ts / 1000;
    samples.push({ t, R: current?.R || null, L: current?.L || null });
    if (t - samples[0].t > MAX_SECONDS) stopRecording();
  }
  fpsCount++;
  if (ts - fpsTime > 1000) { fps = fpsCount; fpsCount = 0; fpsTime = ts; }
  const n = hands.landmarks?.length || 0;
  if (!recording) {
    statusEl.textContent = pose.landmarks?.length
      ? `Corps détecté · ${n} main${n > 1 ? 's' : ''} · ${fps} img/s`
      : 'Personne détectée : aucune. Placez-vous face à la caméra.';
  }
}
requestAnimationFrame(loop);

function draw(pose, hands) {
  if (overlay.width !== video.videoWidth) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  const { draw: d, PoseLandmarker, HandLandmarker } = models;
  for (const lm of pose.landmarks || []) {
    d.drawConnectors(lm.slice(0, 25), PoseLandmarker.POSE_CONNECTIONS.filter((c) => c.start < 25 && c.end < 25),
      { color: 'rgba(160,190,255,0.7)', lineWidth: 2 });
  }
  for (const lm of hands.landmarks || []) {
    d.drawConnectors(lm, HandLandmarker.HAND_CONNECTIONS, { color: '#f2b544', lineWidth: 3 });
    d.drawLandmarks(lm, { color: '#ffffff', radius: 2.5 });
  }
}

// ---------- Sources : caméra / vidéo ----------
let source = null; // 'camera' | 'file'
let stream = null;

function showVideo() {
  $('camEmpty').hidden = true;
  $('camBox').classList.toggle('mirror', source === 'camera');
}

async function startCamera() {
  try {
    stopSource();
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 960, height: 720 }, audio: false });
    source = 'camera';
    video.srcObject = stream;
    video.loop = false;
    await video.play();
    showVideo();
    $('camBtn').textContent = 'Arrêter la caméra';
    $('recBtn').disabled = false;
  } catch (e) {
    statusEl.textContent =
      e.name === 'NotAllowedError'
        ? "Accès à la caméra refusé. Autorisez la caméra dans le navigateur."
        : `Caméra indisponible : ${e.message}`;
  }
}

function stopSource() {
  if (recording) stopRecording();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.pause();
  video.removeAttribute('src');
  video.srcObject = null;
  source = null;
  current = null;
  $('camBtn').textContent = 'Démarrer la caméra';
  $('recBtn').disabled = true;
  $('camEmpty').hidden = false;
  ctx.clearRect(0, 0, overlay.width, overlay.height);
}

function openVideo(url) {
  stopSource();
  source = 'file';
  video.src = url;
  video.loop = false;
  video.onloadeddata = () => {
    video.onloadeddata = null;
    showVideo();
    analyzeFile();
  };
  statusEl.textContent = 'Chargement de la vidéo…';
}

// Analyse image par image (indépendante de la vitesse de l'ordinateur)
const FILE_FPS = 15;
const seek = (t) => new Promise((res) => { video.onseeked = () => res(); video.currentTime = t; });

async function analyzeFile() {
  if (!models) { statusEl.textContent = 'La détection n’est pas encore prête, réessayez dans un instant.'; return; }
  video.pause();
  samples = [];
  recording = false;
  $('recBadge').hidden = false;
  const dur = video.duration;
  for (let t = 0; t <= dur && source === 'file'; t += 1 / FILE_FPS) {
    await seek(t);
    const ts = performance.now();
    const pose = models.pose.detectForVideo(video, ts);
    const hands = models.hand.detectForVideo(video, ts);
    draw(pose, hands);
    current = extractFrame(pose, hands, video.videoWidth / video.videoHeight);
    samples.push({ t, R: current?.R || null, L: current?.L || null });
    statusEl.textContent = `Analyse de la vidéo… ${Math.min(100, Math.round((t / dur) * 100))} %`;
  }
  if (source !== 'file') return;
  stopRecording();
}

$('camBtn').addEventListener('click', () => (source === 'camera' ? stopSource() : startCamera()));
$('videoFile').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (f) openVideo(URL.createObjectURL(f));
  e.target.value = '';
});

// ---------- Enregistrement ----------
let recording = false;
let samples = [];
let draft = null;

async function startRecording() {
  {
    $('recBtn').disabled = true;
    const cd = $('countdown');
    cd.hidden = false;
    for (const n of [3, 2, 1]) {
      cd.textContent = n;
      await new Promise((r) => setTimeout(r, 700));
    }
    cd.hidden = true;
    $('recBtn').disabled = false;
  }
  samples = [];
  recording = true;
  $('recBadge').hidden = false;
  $('recBtn').textContent = '■ Arrêter';
  statusEl.textContent = `Enregistrement… faites le signe (max ${MAX_SECONDS} s), puis baissez les mains et arrêtez.`;
}

function stopRecording() {
  recording = false;
  $('recBadge').hidden = true;
  $('recBtn').textContent = '● Enregistrer';
  const sign = buildSign(samples);
  if (!sign) {
    statusEl.textContent = "Aucune main levée n'a été détectée. Réessayez avec les mains bien visibles.";
    return;
  }
  draft = sign;
  $('draftInfo').textContent = `Signe capturé : ${sign.duration} s, ${sign.frames.length} étapes. Donnez-lui un nom puis ajoutez-le.`;
  $('replayBtn').disabled = false;
  $('saveBtn').disabled = false;
  statusEl.textContent = 'Signe capturé. Il est rejoué par l’avatar à droite.';
  playSign(draft, $('face').value);
  $('gloss').focus();
}

$('recBtn').addEventListener('click', () => (recording ? stopRecording() : startRecording()));
$('replayBtn').addEventListener('click', () => draft && playSign(draft, $('face').value));

// ---------- Dictionnaire perso ----------
function toId(text) {
  return normalize(text).replace(/\?/g, '').trim().toUpperCase().replace(/\s+/g, '_');
}

$('saveBtn').addEventListener('click', () => {
  const id = toId($('gloss').value);
  if (!id) { $('gloss').focus(); statusEl.textContent = 'Donnez un nom au signe.'; return; }
  const words = $('words').value.split(',').map((w) => normalize(w)).filter(Boolean);
  if (!words.length) words.push(normalize($('gloss').value));
  const signs = loadCustom();
  if (signs[id] && !confirm(`Le signe « ${id} » existe déjà. Le remplacer ?`)) return;
  signs[id] = { words, face: $('face').value || null, frames: draft.frames, custom: true, created: new Date().toISOString() };
  saveCustom(signs);
  renderLib();
  statusEl.textContent = `« ${id} » ajouté au dictionnaire. Il est utilisable dans la page Traduire.`;
  $('gloss').value = '';
  $('words').value = '';
});

function renderLib() {
  const signs = loadCustom();
  const lib = $('lib');
  lib.innerHTML = '';
  const ids = Object.keys(signs).sort();
  if (!ids.length) {
    lib.innerHTML = '<li class="muted">Aucun signe pour l’instant.</li>';
    return;
  }
  for (const id of ids) {
    const s = signs[id];
    const li = document.createElement('li');
    const name = document.createElement('div');
    name.innerHTML = `<strong></strong><span class="muted"></span>`;
    name.querySelector('strong').textContent = id.replace(/_/g, ' ');
    name.querySelector('span').textContent = s.words.join(', ');
    const play = document.createElement('button');
    play.type = 'button';
    play.textContent = '▶';
    play.title = 'Rejouer';
    play.addEventListener('click', () => playSign(s, s.face));
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '✕';
    del.title = 'Supprimer';
    del.addEventListener('click', () => {
      if (!confirm(`Supprimer le signe « ${id} » de ce navigateur ?`)) return;
      const all = loadCustom();
      delete all[id];
      saveCustom(all);
      renderLib();
    });
    li.append(name, play, del);
    lib.append(li);
  }
}
renderLib();

$('exportBtn').addEventListener('click', () => downloadJSON(loadCustom(), 'signes.json'));
$('importFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const all = { ...loadCustom(), ...data };
    for (const s of Object.values(all)) s.custom = true;
    saveCustom(all);
    renderLib();
    statusEl.textContent = `${Object.keys(data).length} signe(s) importé(s).`;
  } catch {
    statusEl.textContent = 'Fichier JSON invalide.';
  }
});

// accès pour le débogage : signeRec.show(i) affiche l'image i de la vidéo analysée et la pose correspondante
window.signeRec = {
  avatar, animator, buildSign,
  get samples() { return samples; },
  get current() { return current; },
  async show(i) {
    const s = samples[i];
    if (!s) return;
    animator.stop();
    setMode('live');
    if (source === 'file') {
      await seek(s.t);
      const ts = performance.now();
      draw(models.pose.detectForVideo(video, ts), models.hand.detectForVideo(video, ts));
    }
    current = { R: s.R, L: s.L };
  },
};
