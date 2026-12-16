// Scène 3D partagée : rendu, caméra, lumières et avatar.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Avatar } from './avatar.js';
import { loadGLBAvatar } from './glbAvatar.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { applyBoxaLook, isBoxA } from './boxaLook.js';

// Box'A est réaliste par défaut. ?style=mascotte : tête et rendu de dessin animé ;
// ?casque=1 ou ?casque=0 : avec ou sans le casque-micro.
const params = new URLSearchParams(location.search);
const CARTOON = params.get('style') === 'mascotte';
const HEADSET = params.has('casque') ? params.get('casque') !== '0' : CARTOON;

// Personnage 3D utilisé : models/avatar.glb s'il existe (votre propre avatar), sinon un
// personnage de démonstration. ?avatar=simple garde l'avatar en formes simples ;
// ?avatar=URL charge un autre fichier .glb.
const DEMO_AVATAR = 'https://raw.githubusercontent.com/mrdoob/three.js/r169/examples/models/gltf/Michelle.glb';
async function avatarURL() {
  const q = new URLSearchParams(location.search).get('avatar');
  if (q) return q === 'simple' ? null : q;
  try {
    const r = await fetch('models/avatar.glb', { method: 'HEAD' });
    if (r.ok) return 'models/avatar.glb';
  } catch {}
  return DEMO_AVATAR;
}

export function createStage(stage) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  camera.position.set(0, 1.44, 1.85);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.4, 0);
  controls.enablePan = false;
  controls.minDistance = 0.8;
  controls.maxDistance = 3;
  controls.minPolarAngle = Math.PI * 0.3;
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.minAzimuthAngle = -Math.PI * 0.45;
  controls.maxAzimuthAngle = Math.PI * 0.45;
  controls.enableDamping = true;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3040, 0.9));
  const key = new THREE.DirectionalLight(0xfff3e6, 1.8);
  key.position.set(1.5, 2.6, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc1ff, 1.1);
  rim.position.set(-2, 2.2, -2.5);
  scene.add(rim);

  // L'avatar simple sert de secours ; le personnage .glb le remplace dès qu'il est chargé.
  const simple = new Avatar();
  simple.root.visible = false;
  scene.add(simple.root);
  let body = simple, face = 'neutral';
  // contour noir du rendu cartoon (activé quand Box'A est chargée)
  const effect = new OutlineEffect(renderer, { defaultThickness: 0.0028, defaultColor: [0.07, 0.05, 0.1] });
  let outline = false;
  const avatar = {
    get body() { return body; },
    setHand: (...a) => body.setHand(...a),
    setExpression: (n) => { face = n; body.setExpression(n); },
    update: (dt) => body.update(dt),
  };
  const loading = document.createElement('div');
  loading.className = 'stage-loading';
  loading.textContent = 'Chargement de l’avatar…';
  stage.append(loading);
  const useSimple = () => { simple.root.visible = true; loading.remove(); };
  avatarURL().then((url) => {
    if (!url) return useSimple();
    return loadGLBAvatar(url).then((glb) => {
      if (isBoxA(glb.model)) {
        applyBoxaLook(glb, { cartoon: CARTOON, headset: HEADSET });
        outline = CARTOON;
      }
      scene.remove(simple.root);
      scene.add(glb.root);
      glb.setExpression(face);
      body = glb;
      loading.remove();
    });
  }).catch((err) => {
    console.warn('Avatar 3D non chargé, avatar simple utilisé :', err);
    useSimple();
  });

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // recule la caméra sur les écrans étroits pour garder les mains visibles
    const dist = camera.aspect < 0.9 ? 2.5 : 1.85;
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  const tickers = [];
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    for (const f of tickers) f(dt);
    avatar.update(dt);
    controls.update();
    (outline ? effect : renderer).render(scene, camera);
  });

  return { renderer, scene, camera, controls, avatar, onTick: (f) => tickers.push(f) };
}
