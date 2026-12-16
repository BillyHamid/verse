// Avatar 3D construit à partir de formes simples, avec mains articulées,
// bras pilotés par cinématique inverse (IK) et visage expressif.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const PALM_HALF = 0.045;          // du poignet au centre de la paume
const L1 = 0.28;                          // bras (épaule → coude)
const L2 = 0.25;                          // avant-bras (coude → poignet)
const _Y = new THREE.Vector3(0, 1, 0);

const COLORS = {
  skin: 0x9a6142,
  shirt: 0x1c2640,
  hair: 0x15100e,
  lips: 0x6b372b,
  white: 0xf1ede6,
  iris: 0x22140c,
  mouth: 0x2a0f0c,
};

const mat = (color, roughness = 0.6) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });

// Segment de membre : cylindre conique, placé entre deux points.
function limb(rStart, rEnd, len, material) {
  const geo = new THREE.CylinderGeometry(rEnd, rStart, len, 20);
  const m = new THREE.Mesh(geo, material);
  m.userData.len = len;
  return m;
}

const _d = new THREE.Vector3();
function placeBetween(mesh, a, b) {
  _d.subVectors(b, a);
  const len = _d.length();
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(_Y, _d.normalize());
  mesh.scale.set(1, len / mesh.userData.len, 1);
}

class Hand {
  constructor(side, skin) {
    this.side = side;
    const t = (this.t = -side); // côté du pouce dans le repère de la main
    this.group = new THREE.Group();

    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.095, 0.03, 3, 0.013), skin);
    palm.position.set(0, 0.046, 0);
    this.group.add(palm);

    const wrist = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 12), skin);
    wrist.scale.set(1.2, 1, 0.8);
    this.group.add(wrist);

    const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), skin);
    thenar.position.set(t * 0.024, 0.03, 0.007);
    thenar.scale.set(0.9, 1.3, 0.9);
    this.group.add(thenar);

    const defs = [
      { x: t * 0.0275, y: 0.088, len: [0.044, 0.026, 0.02], r: 0.0088 },
      { x: t * 0.009, y: 0.092, len: [0.048, 0.029, 0.022], r: 0.009 },
      { x: -t * 0.0095, y: 0.089, len: [0.045, 0.027, 0.021], r: 0.0086 },
      { x: -t * 0.0275, y: 0.082, len: [0.035, 0.021, 0.018], r: 0.0078 },
    ];
    this.fingers = defs.map((d) => {
      const c = this._chain(d.len, [d.r, d.r * 0.94, d.r * 0.88], skin);
      c.root.position.set(d.x, d.y, 0);
      this.group.add(c.root);
      return c;
    });

    this.thumb = this._chain([0.038, 0.03, 0.024], [0.0125, 0.011, 0.0102], skin);
    this.thumb.root.position.set(t * 0.03, 0.022, 0.006);
    this.group.add(this.thumb.root);

    this._tmpQ = new THREE.Quaternion();
  }

  _chain(lens, radii, material) {
    const root = new THREE.Group();
    const joints = [];
    let parent = root;
    lens.forEach((L, i) => {
      const j = new THREE.Group();
      if (i > 0) j.position.y = lens[i - 1];
      parent.add(j);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(radii[i], L, 4, 10), material);
      m.position.y = L / 2;
      j.add(m);
      joints.push(j);
      parent = j;
    });
    return { root, joints };
  }

  setShape(s) {
    const t = this.t;
    const spreadMul = [-0.22, -0.06, 0.08, 0.22];
    this.fingers.forEach((fg, i) => {
      fg.root.rotation.z = t * spreadMul[i] * s.spread;
      const c = s.f[i];
      fg.joints[0].rotation.x = c[0] * 1.55;
      fg.joints[1].rotation.x = c[1] * 1.75;
      fg.joints[2].rotation.x = c[2] * 1.25;
    });
    const dir = new THREE.Vector3(s.t.d[0] * t, s.t.d[1], s.t.d[2]).normalize();
    const q = this.thumb.root.quaternion.setFromUnitVectors(_Y, dir);
    const curlTo = new THREE.Vector3(-t * 0.55, 0.1, 1).normalize();
    const axis = new THREE.Vector3().crossVectors(dir, curlTo);
    if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
    axis.normalize().applyQuaternion(this._tmpQ.copy(q).invert());
    this.thumb.joints[1].quaternion.setFromAxisAngle(axis, s.t.b * 0.9);
    this.thumb.joints[2].quaternion.setFromAxisAngle(axis, s.t.b * 1.1);
  }
}

const EXPRESSIONS = {
  neutral: { brow: 0, furrow: 0, smile: 0.25, nod: 0, shake: 0, lean: 0 },
  smile:   { brow: 0.3, furrow: 0, smile: 1, nod: 0, shake: 0, lean: 0 },
  q:       { brow: 1, furrow: 0, smile: 0.2, nod: 0, shake: 0, lean: 1 },     // question oui/non
  wh:      { brow: -0.2, furrow: 1, smile: 0, nod: 0, shake: 0, lean: 0.7 },  // question ouverte
  yes:     { brow: 0.2, furrow: 0, smile: 0.5, nod: 1, shake: 0, lean: 0 },
  neg:     { brow: -0.1, furrow: 0.6, smile: 0, nod: 0, shake: 1, lean: 0 },
};

export class Avatar {
  constructor() {
    this.root = new THREE.Group();
    this.m = {
      skin: mat(COLORS.skin, 0.55),
      shirt: mat(COLORS.shirt, 0.85),
      hair: mat(COLORS.hair, 0.9),
      lips: mat(COLORS.lips, 0.5),
      white: mat(COLORS.white, 0.3),
      iris: mat(COLORS.iris, 0.25),
      mouth: mat(COLORS.mouth, 0.8),
    };
    this._buildBody();
    this._buildHead();
    this.arms = { R: this._buildArm(-1), L: this._buildArm(1) };

    this.expr = { ...EXPRESSIONS.neutral };
    this.exprTarget = { ...EXPRESSIONS.neutral };
    this.blinkTimer = 2;
    this.blink = 0;
    this.time = 0;
  }

  _buildBody() {
    const pts = [
      [0, 0.9], [0.15, 0.9], [0.155, 1.0], [0.145, 1.12], [0.16, 1.25],
      [0.175, 1.34], [0.17, 1.4], [0.13, 1.455], [0.06, 1.48], [0, 1.485],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    this.torso = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), this.m.shirt);
    this.torso.scale.z = 0.62;
    this.root.add(this.torso);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.13, 20), this.m.skin);
    neck.position.set(0, 1.52, 0);
    this.root.add(neck);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 10, 32), this.m.shirt);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.475, 0);
    collar.scale.y = 0.85;
    this.root.add(collar);

    for (const s of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 14), this.m.shirt);
      sh.position.set(s * 0.168, 1.418, 0);
      this.root.add(sh);
    }
  }

  _buildHead() {
    const m = this.m;
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 1.56, 0);
    this.root.add(this.headPivot);

    const head = new THREE.Group();
    head.position.set(0, 0.105, 0.01);
    this.headPivot.add(head);
    this.head = head;

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 40, 28), m.skin);
    skull.scale.set(0.92, 1.12, 0.98);
    head.add(skull);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.5),
      m.hair
    );
    hair.scale.set(0.92 * 1.05, 1.12 * 1.04, 0.98 * 1.05);
    hair.rotation.x = -0.38;
    hair.position.set(0, 0.006, -0.004);
    head.add(hair);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), m.skin);
      ear.position.set(s * 0.09, 0.0, -0.005);
      ear.scale.set(0.5, 1, 0.8);
      head.add(ear);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), m.skin);
    nose.position.set(0, -0.012, 0.096);
    nose.scale.set(1.1, 1, 0.9);
    head.add(nose);

    this.eyes = [];
    this.brows = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * 0.034, 0.012, 0.08);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 16, 12), m.white);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0078, 14, 10), m.iris);
      iris.position.z = 0.0095;
      iris.scale.z = 0.5;
      eye.add(ball, iris);
      head.add(eye);
      this.eyes.push(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.0065, 0.008), m.hair);
      brow.position.set(s * 0.036, 0.042, 0.086);
      brow.userData = { s, y: 0.042 };
      head.add(brow);
      this.brows.push(brow);
    }

    this.mouthOpen = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 10), m.mouth);
    this.mouthOpen.position.set(0, -0.052, 0.082);
    this.mouthOpen.scale.set(1.2, 0.05, 0.5);
    head.add(this.mouthOpen);

    this.lips = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0045, 8, 24, Math.PI), m.lips);
    this.lips.rotation.z = Math.PI; // arc vers le bas = sourire
    this.lips.position.set(0, -0.045, 0.088);
    head.add(this.lips);
  }

  _buildArm(side) {
    const m = this.m;
    const shoulder = new THREE.Vector3(side * 0.175, 1.425, 0);
    const upper = limb(0.05, 0.04, L1, m.shirt);
    const fore = limb(0.038, 0.03, L2, m.shirt);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), m.shirt);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 20), m.shirt);
    const hand = new Hand(side, m.skin);
    this.root.add(upper, fore, elbow, cuff, hand.group);
    return { side, shoulder, upper, fore, elbow, cuff, hand };
  }

  _ik(arm, wristTarget) {
    const S = arm.shoulder;
    const dv = new THREE.Vector3().subVectors(wristTarget, S);
    let d = dv.length();
    d = THREE.MathUtils.clamp(d, 0.08, L1 + L2 - 1e-3);
    const n = dv.normalize();
    const W = S.clone().addScaledVector(n, d);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const hy = THREE.MathUtils.clamp((W.y - 1.0) / 0.35, 0, 1);
    const pole = new THREE.Vector3(arm.side * (0.2 + 0.15 * hy), -0.45 - 0.55 * hy, -1 + 0.88 * hy);
    pole.addScaledVector(n, -pole.dot(n)).normalize();
    const E = S.clone().addScaledVector(n, a).addScaledVector(pole, h);
    placeBetween(arm.upper, S, E);
    placeBetween(arm.fore, E, W);
    arm.elbow.position.copy(E);
    const fdir = new THREE.Vector3().subVectors(W, E).normalize();
    arm.cuff.position.copy(W).addScaledVector(fdir, -0.012);
    arm.cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fdir);
    return W;
  }

  /** Place une main : centre de la paume (repère monde), orientation et configuration. */
  setHand(key, center, quat, shape) {
    const arm = this.arms[key];
    const Y = _Y.clone().applyQuaternion(quat);
    const wristTarget = center.clone().addScaledVector(Y, -PALM_HALF);
    const W = this._ik(arm, wristTarget);
    arm.hand.group.position.copy(W);
    arm.hand.group.quaternion.copy(quat);
    arm.hand.setShape(shape);
  }

  setExpression(name) {
    this.exprTarget = { ...(EXPRESSIONS[name] || EXPRESSIONS.neutral) };
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const k = 1 - Math.exp(-dt * 8);
    for (const key in this.expr) this.expr[key] += (this.exprTarget[key] - this.expr[key]) * k;
    const e = this.expr;

    // clignement des yeux
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 0.16;
      this.blinkTimer = 2.5 + Math.random() * 3;
    }
    this.blink = Math.max(0, this.blink - dt);
    const lid = this.blink > 0 ? 0.12 : 1;
    this.eyes.forEach((eye) => (eye.scale.y = lid));

    // sourcils
    this.brows.forEach((b) => {
      const { s, y } = b.userData;
      b.position.y = y + e.brow * 0.009 - e.furrow * 0.004;
      b.rotation.z = -s * (0.12 - e.furrow * 0.4);
    });

    // bouche
    this.lips.scale.y = 0.15 + e.smile * 0.55;
    this.lips.scale.x = 1 + e.smile * 0.12;

    // tête : mouvement idle + hochement / négation
    this.headPivot.rotation.x =
      0.03 * Math.sin(t * 0.7) + e.nod * Math.sin(t * 10) * 0.13 + e.lean * 0.09;
    this.headPivot.rotation.y = 0.05 * Math.sin(t * 0.45) + e.shake * Math.sin(t * 11) * 0.2;
    this.headPivot.rotation.z = 0.02 * Math.sin(t * 0.5);

    // respiration
    const br = 1 + 0.008 * Math.sin(t * 1.6);
    this.torso.scale.set(br, 1, 0.62 * br);
  }
}
