// Outils de mise au point (chargés avec ?debug dans l'URL).
// Dans la console : sheet([['merci', 1], ['merci', 2]]) affiche une planche des poses
// (texte, numéro d'étape). Cliquer sur la planche pour la fermer.

export function installDebug({ animator, avatar, renderer, scene, camera, translate }) {
  // Gros plan des formes de main : hands(['B', 'S', 'C'], { view: 'front' | 'side' | 'palm' })
  window.hands = async (names, opts = {}) => {
    const { resolve } = await import('./animator.js');
    const THREE = await import('three');
    const views = {
      palm: { f: [0, 1, 0], p: [0, 0, 1] },            // paume vers la caméra
      back: { f: [0, 1, 0], p: [0, 0, -1] },           // dos de la main
      side: { f: [0, 1, 0.1], p: [1, 0, 0] },          // profil (pouce vers la caméra)
      down: { f: [0.25, 0.3, 1], p: [0, -1, 0.25] },   // doigts vers l'avant
    };
    const v = views[opts.view || 'palm'];
    const spec = { at: [0.2, 1.36, 0.32], f: v.f, p: v.p };
    const h = resolve(null, 'R');
    const frames = names.map((s) => resolve({ ...spec, s }, 'R'));
    // angle de caméra autour de la main (degrés, 0 = de face, 90 = côté droit de l'image)
    const yaw = THREE.MathUtils.degToRad(opts.yaw || 0), dist = opts.dist || 0.4;
    const look = [-0.2, 1.38, 0.32];
    const cam = [look[0] + Math.sin(yaw) * dist, 1.38 + (opts.up || 0), look[2] + Math.cos(yaw) * dist];
    window.sheetFrames = frames;
    const { cols = 5, cell = 260 } = opts;
    const src = renderer.domElement;
    const c = document.createElement('canvas');
    c.width = cols * cell;
    c.height = Math.ceil(names.length / cols) * cell;
    const g = c.getContext('2d');
    animator.stop();
    animator.speed = 0;
    const oldPos = camera.position.clone(), oldQuat = camera.quaternion.clone();
    frames.forEach((fr, i) => {
      avatar.setHand('L', h.pos, h.quat, h.shape);
      avatar.setHand('R', fr.pos, fr.quat, fr.shape);
      avatar.update(0.001);
      camera.position.set(...cam);
      camera.lookAt(...look);
      renderer.render(scene, camera);
      const s = Math.min(src.width, src.height);
      const x = (i % cols) * cell, y = Math.floor(i / cols) * cell;
      g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, x, y, cell, cell);
      g.fillStyle = '#fff';
      g.font = '15px sans-serif';
      g.fillText(typeof names[i] === 'string' ? names[i] : `#${i}`, x + 6, y + 18);
    });
    camera.position.copy(oldPos);
    camera.quaternion.copy(oldQuat);
    let img = document.getElementById('dbg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'dbg';
      img.style.cssText = 'position:fixed;inset:0;z-index:99;background:#000;max-width:100%;max-height:100%;cursor:pointer';
      img.onclick = () => { img.remove(); animator.speed = 1; };
      document.body.append(img);
    }
    img.src = c.toDataURL();
  };

  window.sheet = (poses, opts = {}) => {
    const { cols = 5, cell = 260, cam = [0, 1.42, 1.35], look = [0, 1.42, 0] } = opts;
    const src = renderer.domElement;
    const rows = Math.ceil(poses.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * cell;
    c.height = rows * cell;
    const g = c.getContext('2d');
    g.fillStyle = '#223';
    g.fillRect(0, 0, c.width, c.height);
    const oldPos = camera.position.clone();
    const oldQuat = camera.quaternion.clone();
    poses.forEach(([text, n], i) => {
      animator.stop();
      animator.speed = 1;
      animator.enqueue(translate(text));
      for (let k = 0; k < n; k++) animator.update(10);
      animator.speed = 0;
      avatar.update(0.001);
      camera.position.set(...cam);
      camera.lookAt(...look);
      renderer.render(scene, camera);
      const s = Math.min(src.width, src.height);
      const x = (i % cols) * cell, y = Math.floor(i / cols) * cell;
      g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, x, y, cell, cell);
      g.fillStyle = '#fff';
      g.font = '15px sans-serif';
      g.fillText(`${text} #${n}`, x + 6, y + 18);
    });
    camera.position.copy(oldPos);
    camera.quaternion.copy(oldQuat);
    let img = document.getElementById('dbg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'dbg';
      img.style.cssText = 'position:fixed;inset:0;z-index:99;background:#000;max-width:100%;max-height:100%;cursor:pointer';
      img.onclick = () => { img.remove(); animator.speed = 1; };
      document.body.append(img);
    }
    img.src = c.toDataURL();
  };
}
