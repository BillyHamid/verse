// Avatar réaliste : charge un personnage 3D (.glb) avec un squelette humanoïde de type Mixamo
// (bras, mains et 3 os par doigt) et lui applique les mêmes commandes que l'avatar simple :
// setHand(main, centre de la paume, orientation, configuration), setExpression(nom), update(dt).
//
// Noms d'os reconnus (avec ou sans préfixe « mixamorig ») : Hips, Spine, Spine1, Spine2, Neck, Head,
// LeftArm, LeftForeArm, LeftHand, LeftHandThumb1..3, LeftHandIndex1..3, … RightHandPinky1..3.
// C'est le squelette exporté par Mixamo, Avaturn, Character Creator (profil Mixamo), etc.
// Si le modèle a des « blendshapes » ARKit (eyeBlinkLeft, browInnerUp, mouthSmileLeft…),
// le visage s'anime aussi (clignements, sourcils, sourire).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, 1);
const IDQ = new THREE.Quaternion();

// Repère cible de l'avatar simple : les signes sont écrits pour ces proportions.
const TARGET = { shoulderY: 1.425, headTopY: 1.777, headZ: 0.0 };

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const SPREAD_MUL = [-0.22, -0.06, 0.08, 0.22];
const CURL_MUL = [1.5, 1.7, 1.2];
const THUMB_SWING_MAX = 0.7; // ≈ 40° : pivot maximal de la base du pouce

const EXPRESSIONS = {
  neutral: { brow: 0, furrow: 0, smile: 0.7, nod: 0, shake: 0, lean: 0 }, // souriante au repos
  smile:   { brow: 0.3, furrow: 0, smile: 1, nod: 0, shake: 0, lean: 0 },
  q:       { brow: 1, furrow: 0, smile: 0.1, nod: 0, shake: 0, lean: 1 },
  wh:      { brow: -0.2, furrow: 1, smile: 0, nod: 0, shake: 0, lean: 0.7 },
  yes:     { brow: 0.2, furrow: 0, smile: 0.4, nod: 1, shake: 0, lean: 0 },
  neg:     { brow: -0.1, furrow: 0.6, smile: 0, nod: 0, shake: 1, lean: 0 },
};

/** Quaternion du repère (x, y', z) : x principal, y orthogonalisé, z = x × y. */
function frameQuat(x, y, out = Q()) {
  const X = x.clone().normalize();
  const Y = y.clone().addScaledVector(X, -y.dot(X)).normalize();
  const Z = V().crossVectors(X, Y);
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}

/** Résout A·x = b (4 × 4) par élimination de Gauss ; null si le système est singulier. */
function solve4(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 4; c++) {
    let piv = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 5; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[4] / row[i]);
}

/** Rotation de `bone` telle que sa rotation monde vaille `qWorld`. */
function setWorldQuat(bone, qWorld) {
  const pw = bone.parent.getWorldQuaternion(Q());
  bone.quaternion.copy(pw.invert().multiply(qWorld));
}

// Les exports Blender marquent souvent tous les matériaux « transparents » (canal alpha de la
// texture), ce qui mélange l'ordre d'affichage (intérieur de la bouche visible, yeux blancs).
// Peau et vêtements : opaques. Cheveux, sourcils, cils, yeux : découpe nette selon l'alpha.
const CUTOUT = /hair|afro|braid|long0|bob0|ponytail|short0|brow|lash|eye|high-poly|cornea/i;
function fixMaterial(m) {
  if (!m || !m.transparent || m.opacity < 1) return;
  m.transparent = false;
  m.depthWrite = true;
  if (CUTOUT.test(m.name)) {
    m.alphaTest = 0.5;
    m.alphaToCoverage = true;
  } else {
    m.side = THREE.FrontSide;
  }
}

const keyOf = (name) => name.toLowerCase().replace(/^mixamorig\d*[:_]?/, '').replace(/[^a-z0-9]/g, '');

export async function loadGLBAvatar(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return new GLBAvatar(gltf.scene);
}

export class GLBAvatar {
  constructor(model) {
    this.root = new THREE.Group();
    this.model = model;
    this.root.add(model);

    // os par nom normalisé
    const bones = {};
    this.root.updateMatrixWorld(true);
    model.traverse((o) => {
      if (o.isBone) bones[keyOf(o.name)] = o;
      if (o.isMesh) {
        o.frustumCulled = false;
        fixMaterial(o.material);
      }
    });
    // La pose d'origine du fichier (T-pose ou A-pose) sert de référence.
    const b = (n) => bones[keyOf(n)];
    for (const n of ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'Head']) {
      if (!b(n)) throw new Error(`Os « ${n} » introuvable : ce modèle n'a pas un squelette de type Mixamo.`);
    }

    // mise à l'échelle et placement pour retrouver les proportions des signes
    this.root.updateMatrixWorld(true);
    const wp = (bone) => bone.getWorldPosition(V());
    const shMid = wp(b('LeftArm')).add(wp(b('RightArm'))).multiplyScalar(0.5);
    const head = wp(b('Head'));
    const top = b('HeadTop_End') ? wp(b('HeadTop_End')) : head.clone().add(new THREE.Vector3(0, head.y - shMid.y, 0));
    const s = (TARGET.headTopY - TARGET.shoulderY) / (top.y - shMid.y);
    model.scale.multiplyScalar(s);
    model.position.multiplyScalar(s);
    model.position.add(new THREE.Vector3(-head.x * s, TARGET.shoulderY - shMid.y * s, TARGET.headZ - head.z * s));
    this.root.updateMatrixWorld(true);

    const rest = (bone) => ({ bone, local: bone.quaternion.clone(), world: bone.getWorldQuaternion(Q()) });
    this.head = rest(b('Head'));
    this.neck = b('Neck') ? rest(b('Neck')) : null;
    this.spine = ['Spine2', 'Spine1', 'Spine'].map(b).filter(Boolean).map(rest);

    this.arms = {};
    for (const [key, side, P] of [['R', -1, 'Right'], ['L', 1, 'Left']]) {
      const t = -side;
      const up = rest(b(P + 'Arm')), fore = rest(b(P + 'ForeArm')), hand = rest(b(P + 'Hand'));
      const pS = wp(up.bone), pE = wp(fore.bone), pW = wp(hand.bone);
      const knuckle = (f) => (b(P + 'Hand' + f + '1') ? wp(b(P + 'Hand' + f + '1')) : null);
      const mid = knuckle('Middle') || pW.clone().add(pW.clone().sub(pE).setLength(0.08));
      const idx = knuckle('Index'), pky = knuckle('Pinky');

      // repère de la main au repos : Y vers les doigts, X côté pouce × t, Z = paume
      const Yr = mid.clone().sub(pW).normalize();
      let across = idx && pky ? idx.clone().sub(pky) : V().crossVectors(Yr, new THREE.Vector3(0, -1, 0)).multiplyScalar(-side);
      const Xr = across.multiplyScalar(t).addScaledVector(Yr, -across.dot(Yr)).normalize();
      const Zr = V().crossVectors(Xr, Yr);
      const handFrame = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xr, Yr, Zr));
      const toHand = handFrame.clone().invert(); // monde → repère main

      const dirU = pE.clone().sub(pS).normalize();
      const dirF = pW.clone().sub(pE).normalize();
      const arm = {
        side, t, up, fore, hand,
        clav: b(P + 'Shoulder') ? rest(b(P + 'Shoulder')) : null,
        L1: pS.distanceTo(pE), L2: pE.distanceTo(pW),
        palmHalf: pW.distanceTo(mid) * 0.5,
        restU: frameQuat(dirU, V().crossVectors(dirU, FWD)).invert(),
        restF: frameQuat(dirF, V().crossVectors(dirF, FWD)).invert(),
        handFrameInv: toHand.clone(),
        fingers: [],
        thumb: null,
      };

      // position dans le repère de la main (origine au poignet)
      const inHand = (p) => p.clone().sub(pW).applyQuaternion(toHand);
      const palmLen = pW.distanceTo(mid);
      arm.palmLen = palmLen;

      FINGERS.forEach((f, i) => {
        const chain = [1, 2, 3].map((n) => b(P + 'Hand' + f + n)).filter(Boolean);
        if (chain.length < 2) return;
        const d = wp(chain[1]).sub(wp(chain[0])).normalize().applyQuaternion(toHand);
        // écartement au repos (angle vers le pouce dans le plan de la paume)
        const restSpread = Math.atan2(t * d.x, d.y);
        const curlAxisH = V().crossVectors(d, FWD).normalize(); // plie vers la paume
        // flexion déjà présente au repos (doigts souvent un peu pliés dans le modèle) :
        // on la retire pour qu'une main « plate » soit vraiment plate
        const axisW = curlAxisH.clone().applyQuaternion(handFrame);
        const pts = [pW, ...chain.map(wp)];
        const bendAt = (k) => {
          if (k + 2 >= pts.length) return null;
          const a = pts[k + 1].clone().sub(pts[k]).normalize(), c = pts[k + 2].clone().sub(pts[k + 1]).normalize();
          return Math.atan2(V().crossVectors(a, c).dot(axisW), a.dot(c));
        };
        const joints = chain.map((bone, n) => {
          const r = rest(bone);
          const inv = r.world.clone().invert().multiply(handFrame); // repère main → repère os
          r.curl = curlAxisH.clone().applyQuaternion(inv).normalize();
          r.spread = FWD.clone().applyQuaternion(inv).normalize();
          r.restCurl = THREE.MathUtils.clamp(bendAt(n) ?? bendAt(n - 1) ?? 0, -0.2, 0.7);
          return r;
        });
        // bout du doigt (pulpe) : prolongement de la dernière phalange, exprimé dans son repère
        const last = chain[chain.length - 1], prev = chain[chain.length - 2];
        const segLen = wp(last).distanceTo(wp(prev));
        const tipDir = wp(last).sub(wp(prev)).normalize().applyQuaternion(joints[joints.length - 1].world.clone().invert());
        arm.fingers.push({ i, joints, restSpread, tip: { bone: last, dir: tipDir, len: segLen * 0.72 } });
      });
      // les doigts sont alignés sur le majeur quand l'écartement vaut 0
      const midF = arm.fingers.find((f) => f.i === 1);
      arm.spreadBase = midF ? midF.restSpread : 0;

      const th = [1, 2, 3].map((n) => b(P + 'HandThumb' + n)).filter(Boolean);
      if (th.length === 3) {
        const j = th.map(rest);
        const [T1, T2, T3] = th.map((bone) => inHand(wp(bone)));
        const restDir = T2.clone().sub(T1).normalize();
        const c = j[0].world.clone().invert().multiply(handFrame);
        // point vers lequel le pouce se replie : devant le centre de la paume, côté auriculaire
        const pc = new THREE.Vector3(-t * 0.18 * palmLen, 0.62 * palmLen, 0.32 * palmLen);
        const l1 = T1.distanceTo(T2), l2 = T2.distanceTo(T3);
        const thumb = { joints: j, restDir, T1, l1, l2, l3: l2 * 0.78, pc };
        thumb.restAxis = this._thumbAxis(thumb, restDir);
        // les phalanges sont un peu pliées au repos : rotation qui les remet dans l'axe du métacarpe
        thumb.straighten = Q().setFromUnitVectors(T3.clone().sub(T2).normalize(), restDir);
        // repère main → os, au repos : H⁻¹ · W
        thumb.rel = j.map((r) => toHand.clone().multiply(r.world));
        arm.thumb = thumb;
      }
      this.arms[key] = arm;
    }

    this._measureBody(model);

    // visage (blendshapes ARKit éventuels)
    this.morphs = [];
    model.traverse((o) => {
      if (o.isMesh && o.morphTargetDictionary) this.morphs.push(o);
    });
    this.hasFace = this.morphs.some((m) => 'eyeBlinkLeft' in m.morphTargetDictionary || 'browInnerUp' in m.morphTargetDictionary);

    this.expr = { ...EXPRESSIONS.neutral };
    this.exprTarget = { ...EXPRESSIONS.neutral };
    this.blinkTimer = 2;
    this.blink = 0;
    this.time = 0;
  }

  /**
   * Les signes sont écrits pour le corps de l'avatar simple (repères P dans signs.js).
   * On mesure ici le visage (yeux) et la poitrine de ce personnage pour décaler les mains
   * qui s'en approchent : le menton, la bouche ou la poitrine sont touchés au bon endroit.
   */
  _measureBody(model) {
    const v = V();
    const eyes = new THREE.Box3();
    const pts = [];
    model.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const name = `${o.name} ${o.material && o.material.name}`;
      const isEye = /eye|high-poly|cornea/i.test(name) && !/brow|lash/i.test(name);
      const isHair = /hair|afro|braid|long0|bob0|ponytail|short0|brow|lash/i.test(name);
      const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) {
        o.getVertexPosition(i, v);
        v.applyMatrix4(o.matrixWorld);
        if (isEye) eyes.expandByPoint(v);
        else if (!isHair && Math.abs(v.x) < 0.03 && v.y > 1.2 && v.y < 1.8) pts.push(v.y, v.z);
      }
    });
    // avant du corps (sur la ligne médiane) dans une tranche de hauteur
    const front = (y0, y1) => {
      let z = -Infinity;
      for (let i = 0; i < pts.length; i += 2) if (pts[i] > y0 && pts[i] < y1 && pts[i + 1] > z) z = pts[i + 1];
      return z;
    };
    const clamp = THREE.MathUtils.clamp;
    // Repères de l'avatar simple : yeux à y = 1.677 (avant de l'œil z = 0.104) ;
    // contacts P.mouth z = 0.11, P.chest z = 0.115 (≈ 1 cm devant la surface).
    const eyeY = eyes.isEmpty() ? 1.677 : (eyes.min.y + eyes.max.y) / 2;
    const dy = clamp(eyeY - 1.677, -0.06, 0.06);
    const dzEye = eyes.isEmpty() ? 0 : clamp(eyes.max.z - 0.104, -0.06, 0.08);
    const mouth = front(eyeY - 0.1, eyeY - 0.07);
    const chest = front(1.28, 1.34);
    this.anchors = [
      { c: new THREE.Vector3(0, 1.69, 0.07), off: new THREE.Vector3(0, dy, dzEye) },
      { c: new THREE.Vector3(0, 1.59, 0.1),
        off: new THREE.Vector3(0, dy * 0.7, Number.isFinite(mouth) ? clamp(mouth + 0.01 - 0.11, -0.05, 0.08) : dzEye) },
      { c: new THREE.Vector3(0, 1.3, 0.1), r0: 0.12, r1: 0.26,
        off: new THREE.Vector3(0, 0, Number.isFinite(chest) ? clamp(chest + 0.01 - 0.115, -0.05, 0.08) : 0) },
    ];
  }

  /** Décale la main vers le corps de ce personnage quand elle approche du visage ou de la poitrine. */
  _warp(center, Yh) {
    const q = center.clone().addScaledVector(Yh, 0.07); // vers le bout des doigts
    const out = center.clone();
    let sum = 0;
    const ws = this.anchors.map((a) => {
      const w = 1 - THREE.MathUtils.smoothstep(q.distanceTo(a.c), a.r0 ?? 0.07, a.r1 ?? 0.17);
      sum += w;
      return w;
    });
    const norm = Math.max(1, sum);
    this.anchors.forEach((a, i) => out.addScaledVector(a.off, ws[i] / norm));
    return out;
  }

  /** Lève et avance un peu l'épaule quand la main monte ou se tend vers l'avant. */
  _clavicle(arm, target) {
    const c = arm.clav;
    if (!c) return;
    c.bone.quaternion.copy(c.local);
    const lift = THREE.MathUtils.clamp((target.y - 1.42) * 0.9, 0, 0.16);
    const fwd = THREE.MathUtils.clamp((target.z - 0.25) * 0.5, 0, 0.1);
    const r = Q().setFromEuler(new THREE.Euler(0, -arm.side * fwd, arm.side * lift));
    setWorldQuat(c.bone, r.multiply(c.bone.getWorldQuaternion(Q())));
  }

  _ik(arm, wristTarget) {
    const S = arm.up.bone.getWorldPosition(V());
    const { L1, L2 } = arm;
    const dv = V().subVectors(wristTarget, S);
    const d = THREE.MathUtils.clamp(dv.length(), 0.08, L1 + L2 - 1e-3);
    const n = dv.normalize();
    const W = S.clone().addScaledVector(n, d);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    // coude : vers l'arrière quand le bras pend, vers le bas et un peu en dehors quand il signe
    const hy = THREE.MathUtils.clamp((W.y - 1.0) / 0.35, 0, 1);
    const pole = new THREE.Vector3(arm.side * (0.2 + 0.15 * hy), -0.45 - 0.55 * hy, -1 + 0.88 * hy);
    pole.addScaledVector(n, -pole.dot(n)).normalize();
    const E = S.clone().addScaledVector(n, a).addScaledVector(pole, h);
    return { S, E, W, pole };
  }

  setHand(key, center, quat, shape) {
    const arm = this.arms[key];
    const Yh = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
    center = this._warp(center, Yh);
    this._clavicle(arm, center);
    const { S, E, W, pole } = this._ik(arm, center.clone().addScaledVector(Yh, -arm.palmHalf));

    // bras : direction épaule → coude, axe de flexion du coude conservé
    const pU = V().subVectors(E, S).normalize();
    const pF = V().subVectors(W, E).normalize();
    let flex = pF.clone().addScaledVector(pU, -pF.dot(pU));
    if (flex.lengthSq() < 1e-4) flex = pole.clone().negate().addScaledVector(pU, pole.dot(pU));
    const bend = V().crossVectors(pU, flex.normalize()).normalize();

    const qU = frameQuat(pU, bend).multiply(arm.restU).multiply(arm.up.world);
    setWorldQuat(arm.up.bone, qU);

    const qF = frameQuat(pF, bend).multiply(arm.restF).multiply(arm.fore.world);
    // main : orientation exacte demandée
    const qH = quat.clone().multiply(arm.handFrameInv).multiply(arm.hand.world);
    // une partie de la rotation du poignet passe dans l'avant-bras (pronation / supination)
    const need = qH.clone().multiply(qF.clone().multiply(arm.hand.local).invert());
    const ax = pF;
    const dot = need.x * ax.x + need.y * ax.y + need.z * ax.z;
    const twist = new THREE.Quaternion(ax.x * dot, ax.y * dot, ax.z * dot, need.w);
    if (twist.lengthSq() > 1e-8) {
      twist.normalize();
      if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
      qF.premultiply(IDQ.clone().slerp(twist, 0.7));
    }
    setWorldQuat(arm.fore.bone, qF);
    setWorldQuat(arm.hand.bone, qH);

    this._fingers(arm, shape, quat);
  }

  /** Axe de flexion du pouce (repère main) quand son métacarpe pointe vers `dir`. */
  _thumbAxis(th, dir) {
    const mcp = th.T1.clone().addScaledVector(dir, th.l1);
    const toward = th.pc.clone().sub(mcp);
    toward.addScaledVector(dir, -toward.dot(dir));
    if (toward.lengthSq() < 1e-8) toward.set(0, 0, 1);
    return V().crossVectors(dir, toward.normalize()).normalize();
  }

  /** Pointe du pouce (repère main) pour une direction de métacarpe et une flexion données. */
  _thumbTip(th, dir, b) {
    const axis = this._thumbAxis(th, dir);
    const d2 = dir.clone().applyAxisAngle(axis, b * 0.95);
    const d3 = d2.clone().applyAxisAngle(axis, b * 1.15);
    return th.T1.clone().addScaledVector(dir, th.l1).addScaledVector(d2, th.l2).addScaledVector(d3, th.l3);
  }

  /** Point moyen des bouts de doigts `ids`, dans le repère de la main. */
  _tipTarget(arm, ids, handQuat) {
    const wrist = arm.hand.bone.getWorldPosition(V());
    const inv = handQuat.clone().invert();
    const sum = V();
    let n = 0;
    for (const id of ids) {
      const f = arm.fingers.find((x) => x.i === id);
      if (!f) continue;
      const { bone, dir, len } = f.tip;
      const p = bone.getWorldPosition(V()).addScaledVector(dir.clone().applyQuaternion(bone.getWorldQuaternion(Q())), len);
      sum.add(p.sub(wrist).applyQuaternion(inv));
      n++;
    }
    if (!n) return null;
    // un peu devant les doigts (côté paume) : les pulpes se touchent sans se traverser
    return sum.multiplyScalar(1 / n).add(new THREE.Vector3(arm.t * 0.004, 0, 0.006));
  }

  /**
   * Cherche la direction du métacarpe et la flexion du pouce qui posent sa pointe sur `target`
   * (moindres carrés amortis, en restant proche de la forme demandée).
   * Le métacarpe ne pivote pas au-delà de THUMB_SWING_MAX par rapport au repos : au-delà, il
   * entraînerait toute la peau de la paume (base du pouce déformée). Ce sont alors les
   * phalanges qui se plient davantage, comme sur une vraie main.
   */
  _solveThumb(th, dir0, b0, target, maxSwing = THUMB_SWING_MAX) {
    const p0 = [dir0.x, dir0.y, dir0.z, b0];
    const LAMBDA = 0.004; // attache à la forme d'origine (m / unité)
    const resid = (p) => {
      const dir = new THREE.Vector3(p[0], p[1], p[2]).normalize();
      const tip = this._thumbTip(th, dir, p[3]).sub(target);
      const excess = Math.max(0, dir.angleTo(th.restDir) - maxSwing);
      return [tip.x, tip.y, tip.z, excess * 0.15, ...p.map((v, k) => (v - p0[k]) * LAMBDA)];
    };
    const fix = (p) => {
      const d = new THREE.Vector3(p[0], p[1], p[2]);
      d.z = Math.max(d.z, -0.15); // le pouce ne passe pas derrière la paume
      d.normalize();
      return [d.x, d.y, d.z, THREE.MathUtils.clamp(p[3], 0, 1.3)];
    };
    let p = p0.slice(), r = resid(p), mu = 1e-4;
    const cost = (rr) => rr.reduce((a, v) => a + v * v, 0);
    for (let it = 0; it < 12; it++) {
      // jacobienne numérique (8 × 4)
      const J = [];
      for (let k = 0; k < 4; k++) {
        const q = p.slice();
        q[k] += 1e-3;
        const rq = resid(q);
        J.push(rq.map((v, m) => (v - r[m]) / 1e-3));
      }
      // (JᵀJ + μI) Δ = −Jᵀr
      const A = [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((c) => J[a].reduce((s, v, m) => s + v * J[c][m], 0) + (a === c ? mu : 0)));
      const g = [0, 1, 2, 3].map((a) => -J[a].reduce((s, v, m) => s + v * r[m], 0));
      const step = solve4(A, g);
      if (!step) break;
      const pn = fix(p.map((v, k) => v + step[k]));
      const rn = resid(pn);
      if (cost(rn) < cost(r)) { p = pn; r = rn; mu *= 0.5; } else { mu *= 4; }
      if (cost(r) < 1e-7) break;
    }
    return { dir: new THREE.Vector3(p[0], p[1], p[2]).normalize(), b: p[3] };
  }

  _fingers(arm, s, handQuat) {
    const tmp = Q(), tmp2 = Q();
    const t = arm.t;
    // micro-mouvements : une main vivante n'est jamais parfaitement figée
    // (atténués quand le pouce doit tenir un contact précis)
    const live = 0.035 * (1 - (s.t.w || 0) * 0.8);
    for (const { i, joints, restSpread } of arm.fingers) {
      const ph = this.time * 0.8 + i * 1.9 + (t > 0 ? 0.7 : 0);
      const c = [0, 1, 2].map((n) => (s.f[i][n] || 0) + live * Math.sin(ph + n * 0.6) * (n === 2 ? 0.5 : 1));
      // doigts repliés : ils se rapprochent naturellement les uns des autres
      const spread = s.spread * (1 - 0.55 * THREE.MathUtils.clamp(c[0] || 0, 0, 1));
      const target = arm.spreadBase - SPREAD_MUL[i] * spread;
      joints.forEach((j, n) => {
        j.bone.quaternion.copy(j.local);
        if (n === 0) j.bone.quaternion.multiply(tmp.setFromAxisAngle(j.spread, -t * (target - restSpread)));
        j.bone.quaternion.multiply(tmp2.setFromAxisAngle(j.curl, c[n] * CURL_MUL[n] - j.restCurl));
      });
    }

    const th = arm.thumb;
    if (!th) return;
    const dir0 = new THREE.Vector3(s.t.d[0] * t, s.t.d[1], s.t.d[2]).normalize();
    // Pointe visée : celle que décrit la forme (direction + flexion) ou, s'il y a contact,
    // le bout des doigts indiqués (O, F, D, 6–9…).
    let target = this._thumbTip(th, dir0, s.t.b);
    const w = s.t.w || 0;
    if (w > 0.01 && s.t.to && s.t.to.length) {
      const touch = this._tipTarget(arm, s.t.to, handQuat);
      if (touch) target.lerp(touch, w);
    }
    // un contact (pouce sur l'auriculaire, O aplati) peut demander un pivot plus ample
    const { dir, b: bend } = this._solveThumb(th, dir0, s.t.b, target, THUMB_SWING_MAX + 0.4 * w);
    // Métacarpe : on l'amène vers `dir`, puis on le fait tourner sur lui-même (opposition)
    // pour que la pulpe du pouce regarde la paume et que l'ongle suive.
    const swing = Q().setFromUnitVectors(th.restDir, dir);
    const axisH = this._thumbAxis(th, dir);
    const a0 = th.restAxis.clone().applyQuaternion(swing);
    const twistAng = Math.atan2(V().crossVectors(a0, axisH).dot(dir), a0.dot(axisH));
    const rot = Q().setFromAxisAngle(dir, twistAng).multiply(swing);
    // phalanges : flexion vers la paume, autour de l'axe de flexion du pouce
    const rotP = rot.clone().multiply(th.straighten);
    const rots = [
      rot,
      Q().setFromAxisAngle(axisH, bend * 0.95).multiply(rotP),
      Q().setFromAxisAngle(axisH, bend * 2.1).multiply(rotP),
    ];
    // orientation monde de chaque os = main actuelle · rotation (repère main) · repos relatif
    th.joints.forEach((j, k) => setWorldQuat(j.bone, handQuat.clone().multiply(rots[k]).multiply(th.rel[k])));
  }

  setExpression(name) {
    this.exprTarget = { ...(EXPRESSIONS[name] || EXPRESSIONS.neutral) };
  }

  _morph(name, v) {
    for (const m of this.morphs) {
      const i = m.morphTargetDictionary[name];
      if (i !== undefined) m.morphTargetInfluences[i] = v;
    }
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const k = 1 - Math.exp(-dt * 8);
    for (const key in this.expr) this.expr[key] += (this.exprTarget[key] - this.expr[key]) * k;
    const e = this.expr;

    // tête et buste (la colonne d'abord, la tête suit)
    const br = 0.012 * Math.sin(t * 1.6);
    for (const sp of this.spine) {
      sp.bone.quaternion.copy(sp.local);
      setWorldQuat(sp.bone, Q().setFromEuler(new THREE.Euler(br * 0.5 + e.lean * 0.02, 0, 0)).multiply(sp.bone.getWorldQuaternion(Q())));
    }
    const hx = 0.03 * Math.sin(t * 0.7) + e.nod * Math.sin(t * 10) * 0.13 + e.lean * 0.09;
    const hy = 0.05 * Math.sin(t * 0.45) + e.shake * Math.sin(t * 11) * 0.2;
    const hz = 0.02 * Math.sin(t * 0.5);
    const rot = Q().setFromEuler(new THREE.Euler(hx, hy, hz, 'YXZ'));
    if (this.neck) {
      this.neck.bone.quaternion.copy(this.neck.local);
      const half = IDQ.clone().slerp(rot, 0.4);
      setWorldQuat(this.neck.bone, half.multiply(this.neck.bone.getWorldQuaternion(Q())));
    }
    this.head.bone.quaternion.copy(this.head.local);
    const headRot = this.neck ? IDQ.clone().slerp(rot, 0.6) : rot;
    setWorldQuat(this.head.bone, headRot.multiply(this.head.bone.getWorldQuaternion(Q())));

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 0.16;
      this.blinkTimer = 2.5 + Math.random() * 3;
    }
    this.blink = Math.max(0, this.blink - dt);
    const lid = this.blink > 0 ? 1 : 0;
    // visage ajouté par-dessus le modèle (tête cartoon de Box'A) : il suit la tête et l'expression
    if (this.faceHook) this.faceHook(e, lid, t);
    if (!this.hasFace) return;
    this._morph('eyeBlinkLeft', lid);
    this._morph('eyeBlinkRight', lid);
    // amplifiés : en langue des signes, les sourcils portent la grammaire (questions)
    const up = Math.max(0, e.brow), down = e.furrow + Math.max(0, -e.brow) * 0.5;
    this._morph('browInnerUp', up * 1.4 + e.smile * 0.35);
    this._morph('browOuterUpLeft', up * 1.2 + e.smile * 0.25);
    this._morph('browOuterUpRight', up * 1.2 + e.smile * 0.25);
    this._morph('eyeWideLeft', up * 0.5);
    this._morph('eyeWideRight', up * 0.5);
    this._morph('browDownLeft', down * 1.2);
    this._morph('browDownRight', down * 1.2);
    this._morph('eyeSquintLeft', down * 0.4);
    this._morph('eyeSquintRight', down * 0.4);
    // un vrai sourire monte aussi dans les joues
    for (const side of ['Left', 'Right']) {
      this._morph('mouthSmile' + side, e.smile * 1.1);
      this._morph('cheekSquint' + side, e.smile * 0.2);
      this._morph('mouthDimple' + side, e.smile * 0.3);
    }
  }
}
