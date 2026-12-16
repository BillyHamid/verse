// Look de Box'A, la mascotte de Signe :
//  - accessoires accrochés à la tête : lunettes rondes, et casque-micro rouge en option ;
//  - en option, style « mascotte » : tête de dessin animé et ombrage en aplats (le contour noir
//    est dessiné par OutlineEffect dans stage.js).
// Les positions (yeux, oreilles, haut des cheveux, bouche) sont mesurées sur le modèle chargé,
// la pose de repos devant être encore intacte (appeler juste après loadGLBAvatar).
import * as THREE from 'three';

const RED = 0xd42a30;
const FRAME = 0x23202b;
const HAIR = /hair|afro|braid|long0|bob0|ponytail|short0/i;
const EYES = /high-poly|cornea/i;
const NO_OUTLINE = /brow|lash|high-poly|cornea|hair|afro|braid|long0|bob0|ponytail|short0/i;

/** Vrai si le modèle est le personnage Box'A (meshes nommés « BoxA… » par tools/make_avatar.py). */
export function isBoxA(model) {
  let found = false;
  model.traverse((o) => { if (o.isMesh && /^boxa/i.test(o.name)) found = true; });
  return found;
}

function gradientMap() {
  // 3 niveaux de lumière : ombre, demi-teinte, lumière
  const t = new THREE.DataTexture(new Uint8Array([150, 212, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** Plastique brillant, pour les accessoires du rendu réaliste. */
const glossy = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.6 });

const toon = (grad, color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });

/** Remplace les matériaux réalistes par des matériaux « toon » (les yeux restent brillants). */
export function toonify(model, grad = gradientMap()) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const name = m.name || '';
    if (!EYES.test(name)) {
      // peau un peu plus claire et chaude, comme le brun de la mascotte
      const color = /body/i.test(name) ? m.color.clone().multiply(new THREE.Color(1.3, 1.18, 1.1)) : m.color;
      const t = toon(grad, color, {
        name, map: m.map, alphaTest: m.alphaTest, alphaToCoverage: m.alphaToCoverage,
        transparent: m.transparent, side: m.side, depthWrite: m.depthWrite,
      });
      o.material = t;
      m.dispose();
    }
    o.material.userData.outlineParameters = NO_OUTLINE.test(name)
      ? { visible: false }
      : { thickness: 0.0028, color: [0.07, 0.05, 0.1], alpha: 1, visible: true };
  });
}

/** Repères du visage, en coordonnées monde (pose de repos). */
function measure(model) {
  model.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const eyes = [], body = [], hair = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material.name || o.name;
    const arr = EYES.test(name) ? eyes : HAIR.test(name) ? hair : /body/i.test(name) ? body : null;
    if (!arr) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, v);
      arr.push(v.clone().applyMatrix4(o.matrixWorld));
    }
  });
  const avg = (pts) => pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length));
  const eyeR = avg(eyes.filter((p) => p.x < 0)), eyeL = avg(eyes.filter((p) => p.x > 0));
  const eyeFront = Math.max(...eyes.map((p) => p.z));
  const eyeY = (eyeR.y + eyeL.y) / 2, eyeZ = (eyeR.z + eyeL.z) / 2;

  // oreilles : points les plus écartés de la tête, un peu sous les yeux
  let ear = null;
  for (const p of body) {
    if (p.y > eyeY - 0.035 && p.y < eyeY + 0.005 && p.z < eyeZ && (!ear || Math.abs(p.x) > Math.abs(ear.x))) ear = p;
  }
  const earY = ear ? ear.y : eyeY - 0.015;
  const earZ = ear ? ear.z : eyeZ - 0.08;
  const headHalf = ear ? Math.abs(ear.x) : 0.075;
  // cheveux sur les côtés, à hauteur d'oreille
  let hairHalf = headHalf;
  for (const p of hair) {
    if (Math.abs(p.y - earY) < 0.02 && Math.abs(p.z - earZ) < 0.035) hairHalf = Math.max(hairHalf, Math.abs(p.x));
  }
  // haut du crâne (cheveux compris), au-dessus de l'oreille
  let top = Math.max(...body.map((p) => p.y));
  for (const p of hair) if (Math.abs(p.x) < 0.02 && Math.abs(p.z - earZ) < 0.03) top = Math.max(top, p.y);
  // bouche : avant du visage sur la ligne médiane
  let mouth = null;
  for (const p of body) {
    if (Math.abs(p.x) < 0.008 && p.y > eyeY - 0.09 && p.y < eyeY - 0.06 && (!mouth || p.z > mouth.z)) mouth = p;
  }
  mouth = mouth ? mouth.clone() : new THREE.Vector3(0, eyeY - 0.075, eyeFront + 0.005);
  return { eyeR, eyeL, eyeFront, eyeY, earY, earZ, headHalf, hairHalf, top, mouth };
}

function glasses(m, make) {
  const g = new THREE.Group();
  g.name = 'BoxA-lunettes';
  const frame = make(FRAME);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xdcecff, transparent: true, opacity: 0.12, depthWrite: false });
  const half = Math.abs(m.eyeL.x - m.eyeR.x) / 2;
  const r = Math.min(0.022, half * 0.72);
  const z = m.eyeFront + 0.013;
  const y = m.eyeY + 0.002;
  for (const s of [-1, 1]) {
    const cx = s * half;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0021, 8, 48), frame);
    rim.position.set(cx, y, z);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 40), lensMat);
    lens.position.set(cx, y, z - 0.0005);
    // branche : du bord extérieur du cercle jusqu'à l'oreille
    const a = new THREE.Vector3(cx + s * r, y + 0.002, z - 0.002);
    const b = new THREE.Vector3(s * (m.headHalf + 0.001), m.earY + 0.012, m.earZ + 0.005);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0017, a.distanceTo(b), 6), frame);
    arm.position.copy(a).add(b).multiplyScalar(0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    g.add(rim, lens, arm);
  }
  // pont sur le nez
  const gap = half - r;
  const bridge = new THREE.Mesh(new THREE.TorusGeometry(gap, 0.0018, 6, 16, Math.PI), frame);
  bridge.position.set(0, y + 0.002, z + 0.001);
  g.add(bridge);
  return g;
}

function headset(m, make) {
  const g = new THREE.Group();
  g.name = 'BoxA-casque';
  const red = make(RED);
  const dark = make(0x2a2630);
  const cupX = Math.max(m.hairHalf, m.headHalf + 0.012) + 0.008;
  const cy = m.earY, cz = m.earZ + 0.004;
  for (const s of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.016, 28), red);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(s * cupX, cy, cz);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.008, 24), dark);
    pad.rotation.z = Math.PI / 2;
    pad.position.set(s * (cupX - 0.011), cy, cz);
    g.add(cup, pad);
  }
  // arceau : demi-ellipse au-dessus des cheveux
  const a = cupX - 0.003, b = m.top - cy + 0.007;
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const th = (i / 32) * Math.PI;
    pts.push(new THREE.Vector3(a * Math.cos(th), cy + 0.012 + (b - 0.012) * Math.sin(th), cz));
  }
  const band = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0055, 8), red);
  band.scale.set(1, 1, 1.6);
  band.position.z = cz * (1 - 1.6); // garde l'arceau centré en z malgré l'aplatissement
  g.add(band);
  // micro : tige souple depuis l'écouteur gauche jusqu'au coin de la bouche (sans la cacher)
  const mx = Math.abs(m.mouth.x) + 0.04;
  const boom = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cupX + 0.006, cy - 0.006, cz + 0.006),
    new THREE.Vector3(m.headHalf + 0.012, cy - 0.03, cz + 0.045),
    new THREE.Vector3(mx + 0.02, m.mouth.y - 0.004, m.mouth.z - 0.025),
    new THREE.Vector3(mx, m.mouth.y - 0.002, m.mouth.z - 0.006),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(boom, 40, 0.0022, 6), dark));
  const capsule = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 16, 12), dark);
  capsule.scale.set(1.5, 1, 1);
  capsule.position.copy(boom.getPoint(1));
  g.add(capsule);
  return g;
}

/** Couleur moyenne d'une texture (sRGB), pour accorder la tête cartoon à la peau du corps. */
function averageColor(tex) {
  const img = tex && tex.image;
  if (!img || !img.width) return new THREE.Color(0x7a4428);
  const w = 64, h = 64;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200 || d[i] + d[i + 1] + d[i + 2] < 40) continue;
    r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
  }
  if (!n) return new THREE.Color(0x7a4428);
  return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
}

const SKIN_TINT = new THREE.Color(1.3, 1.18, 1.1);
const OUTLINE = { thickness: 0.003, color: [0.07, 0.05, 0.1], alpha: 1, visible: true };
const noOutline = (mat) => { mat.userData.outlineParameters = { visible: false }; return mat; };

/**
 * Tête « cartoon » de Box'A (visage rond, grands yeux, sourire), posée sur le corps MakeHuman :
 * la tête réaliste est réduite à presque rien et cachée dedans. La nouvelle tête suit l'os de
 * la tête et l'expression (sourcils, clignements, sourire) via glb.faceHook.
 */
function cartoonHead(glb, real, grad) {
  const bone = glb.head.bone;
  glb.root.updateMatrixWorld(true);
  const root = new THREE.Group();
  root.name = 'BoxA-tete';
  bone.getWorldPosition(root.position);
  bone.getWorldQuaternion(root.quaternion);
  glb.root.add(root);
  root.updateMatrixWorld(true);

  // couleur de peau : celle de la texture du corps (cou, mains), avec la même teinte chaude
  let bodyMat = null;
  glb.model.traverse((o) => { if (o.isMesh && /body/i.test(o.material.name || '')) bodyMat = o.material; });
  const skin = averageColor(bodyMat && bodyMat.map).multiply(SKIN_TINT);
  if (bodyMat) skin.multiply(bodyMat.color).multiply(new THREE.Color(1 / SKIN_TINT.r, 1 / SKIN_TINT.g, 1 / SKIN_TINT.b));
  skin.multiply(new THREE.Color(1.12, 1.06, 1.0)); // un peu plus clair et chaud, comme la mascotte

  // ---- forme de la tête (repère monde au repos : y en haut, z vers l'avant) ----
  const cy = real.eyeY + 0.006, cz = 0.012;
  const rx = 0.086, ry = 0.11, rz = 0.105;
  const lower = (y) => { const t = Math.max(0, -y / ry); return [1 - 0.13 * t * t, 1 - 0.05 * t * t]; };
  /** z de la surface du visage au point (x, y) relatif au centre */
  const surf = (x, y) => {
    const [kx, kz] = lower(y);
    const q = 1 - (x / (rx * kx)) ** 2 - (y / ry) ** 2;
    return cz + rz * kz * Math.sqrt(Math.max(0, q));
  };
  const W = new THREE.Group(); // construit en coordonnées monde, puis rattaché à `root`
  const skinMat = toon(grad, skin);
  skinMat.userData.outlineParameters = OUTLINE;
  const headGeo = new THREE.SphereGeometry(1, 64, 48);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) * ry;
    const [kx, kz] = lower(y);
    pos.setXYZ(i, pos.getX(i) * rx * kx, y, pos.getZ(i) * rz * kz);
  }
  headGeo.computeVertexNormals();
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.set(0, cy, cz);
  W.add(headMesh);
  const at = (x, y, dz = 0) => new THREE.Vector3(x, cy + y, surf(x, y) + dz);

  // oreilles (sous les cheveux et le casque)
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), skinMat);
    ear.scale.set(0.6, 1, 0.8);
    ear.position.set(s * rx * 0.98, cy - 0.012, cz - 0.004);
    W.add(ear);
  }

  // ---- yeux : grands, iris brun, reflet ----
  const white = noOutline(toon(grad, 0xffffff));
  const irisMat = noOutline(toon(grad, 0x4a2a17));
  const pupilMat = noOutline(new THREE.MeshBasicMaterial({ color: 0x120d10 }));
  const shine = noOutline(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const eyes = [];
  const EX = 0.033, EY = -0.004;
  for (const s of [-1, 1]) {
    const c = at(s * EX, EY, -0.003);
    const eye = new THREE.Group();
    eye.position.copy(c);
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), white);
    sclera.scale.set(0.0155, 0.0185, 0.008);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), irisMat);
    iris.scale.set(0.0108, 0.0112, 0.004);
    iris.position.z = 0.0062;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), pupilMat);
    pupil.scale.set(0.0058, 0.006, 0.002);
    pupil.position.z = 0.0092;
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 12, 8), shine);
    hl.position.set(0.0038, 0.0048, 0.0108);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.0013, 8, 6), shine);
    hl2.position.set(-0.0035, -0.004, 0.0105);
    eye.add(sclera, iris, pupil, hl, hl2);
    W.add(eye);
    eyes.push(eye);
  }

  // ---- sourcils ----
  const browMat = noOutline(toon(grad, 0x1d1520));
  const brows = [];
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10 - 0.5; // -0.5 (intérieur) … 0.5 (extérieur)
      const x = s * (EX + u * 0.026);
      const y = 0.036 + 0.004 * (1 - 4 * u * u) - 0.002 * u;
      pts.push(at(x, y, 0.0035).sub(new THREE.Vector3(s * EX, cy + 0.036, 0)));
    }
    const b = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0022, 6), browMat);
    const g = new THREE.Group();
    g.position.set(s * EX, cy + 0.036, 0);
    g.add(b);
    g.userData.y0 = g.position.y;
    W.add(g);
    brows.push([s, g]);
  }

  // ---- nez, joues, bouche ----
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 20, 14), toon(grad, skin.clone().multiplyScalar(0.88)));
  nose.material.userData.outlineParameters = { visible: false };
  nose.scale.set(1.15, 0.8, 0.85);
  nose.position.copy(at(0, -0.03, 0.0005));
  W.add(nose);
  const blushMat = noOutline(new THREE.MeshBasicMaterial({ color: 0xe0607a, transparent: true, opacity: 0.32, depthWrite: false }));
  for (const s of [-1, 1]) {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), blushMat);
    blush.scale.set(0.012, 0.0075, 0.003);
    blush.position.copy(at(s * 0.053, -0.036, -0.0006));
    W.add(blush);
  }
  const MY = -0.058, MW = 0.02;
  const mouthPts = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16 * 2 - 1;
    const x = u * MW;
    mouthPts.push(new THREE.Vector3(x, -0.011 * (1 - u * u), surf(x, MY) + 0.0012));
  }
  const mouth = new THREE.Group();
  mouth.position.set(0, cy + MY, 0);
  mouth.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouthPts), 32, 0.0021, 6),
    noOutline(toon(grad, 0x4a1d14))));
  W.add(mouth);

  // ---- cheveux : dessus sombre, longueurs magenta qui encadrent le visage ----
  const capMat = toon(grad, 0x2b2140, { side: THREE.DoubleSide });
  capMat.userData.outlineParameters = OUTLINE;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, 1.38), capMat);
  cap.scale.set(rx * 1.08, ry * 1.06, rz * 1.08);
  cap.rotation.x = -0.48;
  cap.position.set(0, cy + 0.004, cz - 0.004);
  W.add(cap);
  const longMat = toon(grad, 0xa02a68);
  longMat.userData.outlineParameters = OUTLINE;
  const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.13, 8, 24), longMat);
  back.scale.set(1.22, 1, 0.78);
  back.position.set(0, cy - 0.075, cz - 0.04);
  W.add(back);
  const lockX = rx * 0.97;
  for (const s of [-1, 1]) {
    const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.027, 0.11, 8, 16), longMat);
    lock.position.set(s * lockX, cy - 0.055, cz + 0.006);
    lock.rotation.z = s * 0.08;
    lock.scale.set(1, 1, 1.15);
    W.add(lock);
  }

  root.attach(W);
  W.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

  // cache la tête réaliste (réduite dans le cou) et ce qui y est accroché
  bone.scale.setScalar(0.03);
  glb.model.traverse((o) => {
    if (o.isMesh && /hair|afro|braid|long0|bob0|ponytail|short0|brow|lash|high-poly|cornea/i.test(o.material.name || o.name)) o.visible = false;
  });

  const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  glb.faceHook = (e, lid) => {
    bone.updateWorldMatrix(true, false);
    bone.matrixWorld.decompose(p, q, sc);
    root.position.copy(p);
    root.quaternion.copy(q);
    const up = Math.max(0, e.brow), down = e.furrow + Math.max(0, -e.brow) * 0.5;
    for (const eye of eyes) eye.scale.y = lid ? 0.1 : 1 + 0.12 * up - 0.28 * down;
    for (const [s, g] of brows) {
      g.position.y = g.userData.y0 + 0.008 * up - 0.004 * down;
      g.rotation.z = s * (0.32 * down - 0.12 * up);
    }
    mouth.scale.y = 0.35 + 1.1 * e.smile;
    mouth.scale.x = 1 + 0.15 * e.smile;
  };

  // repères pour les lunettes et le casque (mêmes champs que measure())
  const eyeFront = surf(EX, EY) - 0.001; // les lunettes se posent ~1,2 cm devant la surface
  const measures = {
    eyeR: new THREE.Vector3(-EX, cy + EY, surf(EX, EY)), eyeL: new THREE.Vector3(EX, cy + EY, surf(EX, EY)),
    eyeFront, eyeY: cy + EY, earY: cy - 0.012, earZ: cz - 0.006,
    headHalf: rx, hairHalf: lockX + 0.027 * 1.0, top: cy + ry * 1.06 + 0.002,
    mouth: new THREE.Vector3(0, cy + MY, surf(0, MY)),
  };
  return { root, measures };
}

/**
 * Applique le look de Box'A à un GLBAvatar fraîchement chargé.
 * options.cartoon : tête et rendu de dessin animé (faux par défaut : visage réaliste) ;
 * options.headset : ajoute le casque-micro.
 */
export function applyBoxaLook(glb, { cartoon = false, headset: withHeadset = false } = {}) {
  const grad = gradientMap();
  let m = measure(glb.model), mount = glb.head.bone;
  const make = cartoon ? (color) => toon(grad, color) : glossy;
  if (cartoon) {
    toonify(glb.model, grad); // avant d'ajouter la tête et les accessoires (déjà en toon)
    const head = cartoonHead(glb, m, grad);
    m = head.measures;
    mount = head.root;
  }
  const parts = [glasses(m, make)];
  if (withHeadset) parts.push(headset(m, make));
  for (const p of parts) {
    glb.root.add(p);
    glb.root.updateMatrixWorld(true);
    mount.attach(p); // garde la position monde mesurée, puis suit la tête
    p.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.material.userData.outlineParameters = o.material.transparent
        ? { visible: false } : { thickness: 0.002, color: [0.07, 0.05, 0.1], alpha: 1, visible: true };
    });
  }
  glb.look = { measures: m, parts, cartoon };
  return glb;
}
