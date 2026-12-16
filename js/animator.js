// Moteur d'animation : enchaîne les étapes des signes et interpole les mains.
import * as THREE from 'three';
import { getShape, cloneShape, lerpShape } from './handshapes.js';

const SIDE = { R: -1, L: 1 };
// Repos : mains détendues devant les cuisses, paumes vers le corps (posture d'interprète).
const REST = { at: [0.15, 0.93, 0.1], f: [-0.15, -1, 0.2], p: [-1, 0, -0.2], s: 'relaxed' };

// Courbes de vitesse : on ne freine que là où la main s'arrête vraiment (tenue, fin du signe),
// sinon le mouvement s'enchaîne sans à-coups d'une étape à l'autre.
const EASE = {
  both: (t) => (1 - Math.cos(Math.PI * t)) / 2,
  in: (t) => 1 - Math.cos((Math.PI * t) / 2),
  out: (t) => Math.sin((Math.PI * t) / 2),
  none: (t) => t,
};

function quatFromFP(f, p) {
  const Y = f.clone().normalize();
  const Z = p.clone().addScaledVector(Y, -p.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
  Z.normalize();
  const X = new THREE.Vector3().crossVectors(Y, Z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}

/** Convertit une main décrite dans le repère "u" en cible dans le repère monde. */
export function resolve(spec, key) {
  const s = spec || REST;
  const k = SIDE[key];
  const v = (a) => new THREE.Vector3(a[0] * k, a[1], a[2]);
  return { pos: v(s.at), quat: quatFromFP(v(s.f), v(s.p)), shape: cloneShape(getShape(s.s)) };
}

export class Animator {
  constructor(avatar) {
    this.avatar = avatar;
    this.speed = 1;
    this.steps = [];
    this.step = null;
    this.t = 0;
    this.onGloss = () => {};
    this.onIdle = () => {};
    this.glossCounter = 0;
    this.state = {
      R: resolve(null, 'R'),
      L: resolve(null, 'L'),
    };
    this.from = null;
    this.to = null;
    this.atRest = true;
    this._apply();
  }

  /** Ajoute des éléments traduits à la file. Retourne les index de glose attribués. */
  enqueue(items) {
    const ids = [];
    for (const item of items) {
      const gi = this.glossCounter++;
      ids.push(gi);
      let prevR, prevL;
      item.frames.forEach((fr, idx) => {
        const R = fr.R === undefined ? prevR : fr.R === null ? null : { ...(prevR || {}), ...fr.R };
        const L = fr.L === undefined ? (idx === 0 ? null : prevL) : fr.L === null ? null : { ...(prevL || {}), ...fr.L };
        prevR = R; prevL = L;
        this.steps.push({ d: fr.d ?? 0.3, h: fr.h ?? 0, R, L, face: item.face || fr.face || 'neutral', gi });
      });
      // petite tenue à la fin de chaque signe
      const last = this.steps[this.steps.length - 1];
      if (last) last.h = Math.max(last.h, 0.1);
    }
    return ids;
  }

  stop() {
    this.steps = [];
    this.step = null;
  }

  get busy() {
    return !!this.step || this.steps.length > 0;
  }

  _snapshot() {
    const c = (h) => ({ pos: h.pos.clone(), quat: h.quat.clone(), shape: cloneShape(h.shape) });
    return { R: c(this.state.R), L: c(this.state.L) };
  }

  _begin(step) {
    const prev = this.step || this.lastStep;
    const next = this.steps[0];
    const startsStill = !prev || prev.h > 0 || prev.gi !== step.gi;
    const endsStill = step.h > 0 || !next || next.gi !== step.gi;
    step.ease = EASE[startsStill ? (endsStill ? 'both' : 'in') : endsStill ? 'out' : 'none'];
    this.lastStep = step;
    this.step = step;
    this.t = 0;
    this.from = this._snapshot();
    this.to = { R: resolve(step.R, 'R'), L: resolve(step.L, 'L') };
    this.avatar.setExpression(step.face);
    this.onGloss(step.gi);
  }

  update(dt) {
    if (!this.step) {
      if (this.steps.length) {
        this.atRest = false;
        this._begin(this.steps.shift());
      } else if (!this.atRest) {
        this.atRest = true;
        this._begin({ d: 0.55, h: 0, R: null, L: null, face: 'neutral', gi: -1 });
        this.onIdle();
      } else {
        this._apply();
        return;
      }
    }
    const st = this.step;
    this.t += dt * this.speed;
    const u = Math.min(1, this.t / st.d);
    const k = (st.ease || EASE.both)(u);
    for (const key of ['R', 'L']) {
      const a = this.from[key], b = this.to[key], s = this.state[key];
      s.pos.lerpVectors(a.pos, b.pos, k);
      // trajectoire en arc vers l'avant : la main contourne le corps au lieu de le traverser
      const dist = a.pos.distanceTo(b.pos);
      if (dist > 0.08) s.pos.z += Math.sin(Math.PI * k) * Math.min(0.07, dist * 0.3);
      s.quat.slerpQuaternions(a.quat, b.quat, k);
      lerpShape(a.shape, b.shape, k, s.shape, 0.18);
    }
    this._apply();
    if (this.t >= st.d + st.h) this.step = null;
  }

  _apply() {
    for (const key of ['R', 'L']) {
      const s = this.state[key];
      this.avatar.setHand(key, s.pos, s.quat, s.shape);
    }
  }
}
