/* world.js — procedural textures, level building, character & ghost meshes */
(function (root) {
  'use strict';
  var THREE = root.THREE;
  var CELL = 2.6, WALL_H = 3.3;

  /* ---------------- procedural textures ---------------- */
  var texCache = {};
  function cvs(size) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    return c;
  }
  function noiseOverlay(ctx, size, amount, dark) {
    var img = ctx.getImageData(0, 0, size, size), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * (dark ? 1.4 : 0.8)));
    }
    ctx.putImageData(img, 0, 0);
  }
  function grime(ctx, size, n, color) {
    for (var i = 0; i < n; i++) {
      var x = Math.random() * size, y = Math.random() * size, r = 4 + Math.random() * size * 0.18;
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill();
    }
  }
  function makeTex(kind, base) {
    var key = kind + (base || '');
    if (texCache[key]) return texCache[key];
    var size = 256, c = cvs(size), ctx = c.getContext('2d');
    ctx.fillStyle = base || '#3a3a3a'; ctx.fillRect(0, 0, size, size);
    if (kind === 'tile') {
      var t = size / 4;
      for (var y = 0; y < 4; y++) for (var x = 0; x < 4; x++) {
        var v = 0.82 + Math.random() * 0.3;
        ctx.fillStyle = 'rgba(' + (150 * v | 0) + ',' + (168 * v | 0) + ',' + (156 * v | 0) + ',1)';
        ctx.fillRect(x * t + 1, y * t + 1, t - 2, t - 2);
      }
      ctx.strokeStyle = 'rgba(10,14,12,0.85)'; ctx.lineWidth = 2;
      for (var i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(i * t, 0); ctx.lineTo(i * t, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * t); ctx.lineTo(size, i * t); ctx.stroke();
      }
      grime(ctx, size, 10, 'rgba(20,30,18,0.35)');
      noiseOverlay(ctx, size, 26, true);
    } else if (kind === 'tilefloor') {
      var s2 = size / 6;
      for (var yy = 0; yy < 6; yy++) for (var xx = 0; xx < 6; xx++) {
        var vv = 0.75 + Math.random() * 0.35;
        ctx.fillStyle = 'rgba(' + (128 * vv | 0) + ',' + (136 * vv | 0) + ',' + (128 * vv | 0) + ',1)';
        ctx.fillRect(xx * s2 + 1, yy * s2 + 1, s2 - 2, s2 - 2);
      }
      grime(ctx, size, 14, 'rgba(14,18,14,0.5)');
      grime(ctx, size, 5, 'rgba(70,20,14,0.22)');
      noiseOverlay(ctx, size, 22, true);
    } else if (kind === 'wood') {
      for (var p = 0; p < 8; p++) {
        var w = size / 8, v2 = 0.8 + Math.random() * 0.4;
        ctx.fillStyle = 'rgba(' + (176 * v2 | 0) + ',' + (136 * v2 | 0) + ',' + (112 * v2 | 0) + ',1)';
        ctx.fillRect(p * w, 0, w - 2, size);
        ctx.strokeStyle = 'rgba(20,12,8,0.5)'; ctx.lineWidth = 1;
        for (var l = 0; l < 6; l++) {
          ctx.beginPath();
          ctx.moveTo(p * w + Math.random() * w, 0);
          ctx.bezierCurveTo(p * w + Math.random() * w, size * 0.4, p * w + Math.random() * w, size * 0.7, p * w + Math.random() * w, size);
          ctx.stroke();
        }
      }
      grime(ctx, size, 8, 'rgba(20,10,6,0.35)');
      noiseOverlay(ctx, size, 20, true);
    } else if (kind === 'carpet') {
      ctx.fillStyle = '#8c4448'; ctx.fillRect(0, 0, size, size);
      for (var d2 = 0; d2 < 2400; d2++) {
        ctx.fillStyle = 'rgba(' + (90 + Math.random() * 60 | 0) + ',' + (30 + Math.random() * 30 | 0) + ',' + (35 + Math.random() * 30 | 0) + ',0.5)';
        ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
      }
      grime(ctx, size, 12, 'rgba(10,4,4,0.55)');
      noiseOverlay(ctx, size, 18, true);
    } else if (kind === 'stone') {
      ctx.fillStyle = '#7d8b92'; ctx.fillRect(0, 0, size, size);
      for (var b = 0; b < 5; b++) {
        var y0 = b * (size / 5), hh = size / 5;
        var off = (b % 2) * (size / 8);
        for (var k = 0; k < 4; k++) {
          var v3 = 0.8 + Math.random() * 0.4;
          ctx.fillStyle = 'rgba(' + (140 * v3 | 0) + ',' + (156 * v3 | 0) + ',' + (166 * v3 | 0) + ',1)';
          ctx.fillRect(off + k * (size / 4) + 2, y0 + 2, size / 4 - 4, hh - 4);
        }
      }
      grime(ctx, size, 12, 'rgba(8,16,18,0.5)');
      noiseOverlay(ctx, size, 28, true);
    } else if (kind === 'stonefloor') {
      ctx.fillStyle = '#6d7a80'; ctx.fillRect(0, 0, size, size);
      for (var c2 = 0; c2 < 40; c2++) {
        var cx = Math.random() * size, cy = Math.random() * size, r2 = 8 + Math.random() * 22;
        var v4 = 0.7 + Math.random() * 0.5;
        ctx.fillStyle = 'rgba(' + (118 * v4 | 0) + ',' + (130 * v4 | 0) + ',' + (136 * v4 | 0) + ',1)';
        ctx.beginPath(); ctx.ellipse(cx, cy, r2, r2 * 0.7, Math.random() * 3, 0, 6.3); ctx.fill();
      }
      grime(ctx, size, 10, 'rgba(4,10,12,0.6)');
      noiseOverlay(ctx, size, 24, true);
    } else if (kind === 'ceil') {
      ctx.fillStyle = '#6b6f66'; ctx.fillRect(0, 0, size, size);
      grime(ctx, size, 16, 'rgba(6,10,6,0.7)');
      noiseOverlay(ctx, size, 22, true);
    } else if (kind === 'metal') {
      ctx.fillStyle = '#9aa0a4'; ctx.fillRect(0, 0, size, size);
      for (var m = 0; m < 40; m++) {
        ctx.strokeStyle = 'rgba(150,160,165,0.10)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(Math.random() * size, 0); ctx.lineTo(Math.random() * size, size); ctx.stroke();
      }
      grime(ctx, size, 10, 'rgba(90,40,10,0.28)');
      noiseOverlay(ctx, size, 18, true);
    } else if (kind === 'blood') {
      ctx.clearRect(0, 0, size, size);
      grime(ctx, size, 26, 'rgba(78,8,8,0.85)');
      grime(ctx, size, 8, 'rgba(120,12,10,0.5)');
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 2;
    texCache[key] = t;
    return t;
  }

  /* ---------------- wall geometry (merged, single draw call) ---------------- */
  function buildWalls(grid, pal, mapDef) {
    var pos = [], nor = [], uv = [], col = [], idx = [];
    var cell = CELL, h = WALL_H;
    function face(x0, z0, x1, z1, nx, nz) {
      var base = pos.length / 3;
      pos.push(x0, 0, z0, x1, 0, z1, x1, h, z1, x0, h, z0);
      for (var i = 0; i < 4; i++) nor.push(nx, 0, nz);
      var u0 = 0, u1 = Math.abs((x1 - x0) + (z1 - z0)) / cell;
      uv.push(u0, 0, u1, 0, u1, h / cell, u0, h / cell);
      for (var c = 0; c < 4; c++) col.push(1, 1, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    for (var y = 0; y < grid.h; y++) {
      for (var x = 0; x < grid.w; x++) {
        if (Maps.walkable(grid, x, y)) continue;
        var cx = x * cell, cz = y * cell;
        // expose faces toward walkable neighbours (and toward open space at map edge)
        if (Maps.walkable(grid, x + 1, y)) face(cx + cell, cz, cx + cell, cz + cell, -1, 0);
        if (Maps.walkable(grid, x - 1, y)) face(cx, cz + cell, cx, cz, 1, 0);
        if (Maps.walkable(grid, x, y + 1)) face(cx + cell, cz + cell, cx, cz + cell, 0, -1);
        if (Maps.walkable(grid, x, y - 1)) face(cx, cz, cx + cell, cz, 0, 1);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    var tex = makeTex(pal.wallTex || 'tile');
    tex.repeat.set(1, 1);
    var mat = new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff });
    return new THREE.Mesh(g, mat);
  }

  /* ---------------- characters ---------------- */
  function buildHumanoid(opts) {
    opts = opts || {};
    var g = new THREE.Group();
    var skin = opts.skin !== undefined ? opts.skin : 0xd9b79a;
    var cloth = opts.cloth !== undefined ? opts.cloth : 0x2a3a5a;
    var accent = opts.accent !== undefined ? opts.accent : 0xd94f4f;
    var matC = new THREE.MeshLambertMaterial({ color: cloth });
    var matS = new THREE.MeshLambertMaterial({ color: skin });
    var matA = new THREE.MeshLambertMaterial({ color: accent });
    var torsoH = opts.coat ? 0.86 : 0.72;
    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, torsoH, 0.30), matC);
    torso.position.y = 1.12 + (torsoH - 0.72) / 2; g.add(torso);
    var hips = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.28), matA);
    hips.position.y = 0.72; g.add(hips);
    var head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.30, 0.28), matS);
    head.position.y = 1.66; g.add(head);
    if (opts.mask) {
      var mask = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.03), new THREE.MeshLambertMaterial({ color: 0xe8f2f4 }));
      mask.position.set(0, 1.64, 0.15); g.add(mask);
    }
    if (opts.hat) {
      var hat = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.10, 8), matA);
      hat.position.y = 1.83; g.add(hat);
    }
    if (opts.helmetLamp) {
      var hl = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.06), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
      hl.position.set(0, 1.78, 0.16); g.add(hl);
    }
    if (opts.vest) {
      var vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.34), new THREE.MeshLambertMaterial({ color: 0x1d2a1d }));
      vest.position.y = 1.16; g.add(vest);
    }
    if (opts.hood) {
      var hood = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.32), matC);
      hood.position.set(0, 1.70, -0.06); g.add(hood);
    }
    var armGeo = new THREE.BoxGeometry(0.14, 0.62, 0.16);
    var legGeo = new THREE.BoxGeometry(0.17, 0.66, 0.18);
    var armRot = opts.armsForward ? -1.45 : 0;
    var lArm = new THREE.Mesh(armGeo, matC); lArm.position.set(-0.34, 1.20, opts.armsForward ? 0.24 : 0); lArm.rotation.x = armRot; g.add(lArm);
    var rArm = new THREE.Mesh(armGeo, matC); rArm.position.set(0.34, 1.20, opts.armsForward ? 0.24 : 0); rArm.rotation.x = armRot; g.add(rArm);
    var legMatL = opts.bareLeg ? new THREE.MeshLambertMaterial({ color: 0x8e2b22 }) : matS;
    var lLeg = new THREE.Mesh(legGeo, legMatL); lLeg.position.set(-0.14, 0.36, 0); g.add(lLeg);
    var rLeg = new THREE.Mesh(legGeo, matS); rLeg.position.set(0.14, 0.36, 0); g.add(rLeg);
    if (opts.hunch) { torso.rotation.x = 0.34; head.position.z = 0.14; head.position.y = 1.60; }
    g.userData.limbs = { lArm: lArm, rArm: rArm, lLeg: lLeg, rLeg: rLeg, head: head, torso: torso };
    return g;
  }

  /* ---------------- enemies ---------------- */
  function buildEnemy(kind) {
    var g;
    if (kind === 'neighbour') {
      g = buildHumanoid({ cloth: 0x2b2622, accent: 0x6b1f1f, skin: 0xb98b6a, hunch: true });
      var hair = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.10, 0.30), new THREE.MeshLambertMaterial({ color: 0x120e0c }));
      hair.position.set(0, 1.82, -0.01); g.add(hair);
      var em = new THREE.MeshBasicMaterial({ color: 0xffe2c0 });
      var e1 = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), em); e1.position.set(-0.07, 1.68, 0.15); g.add(e1);
      var e2 = e1.clone(); e2.position.x = 0.07; g.add(e2);
    } else if (kind === 'flayed') {
      g = buildHumanoid({ cloth: 0x3a2a24, accent: 0x4a0f0f, skin: 0xa8867a, bareLeg: true, hunch: true });
      g.rotation.z = 0.12;
      var rag = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.40, 0.26), new THREE.MeshLambertMaterial({ color: 0x51201a }));
      rag.position.set(-0.10, 0.95, 0.16); g.add(rag);
      var em2 = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
      var f1 = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), em2); f1.position.set(-0.07, 1.66, 0.15); g.add(f1);
      var f2 = f1.clone(); f2.position.x = 0.07; g.add(f2);
    } else if (kind === 'zombie') {
      g = buildHumanoid({ cloth: 0x3d4436, accent: 0x2a3324, skin: 0x7f8d6a, armsForward: true, hunch: true });
      var tear = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.02), new THREE.MeshLambertMaterial({ color: 0x6b1a16 }));
      tear.position.set(0.04, 1.05, 0.16); g.add(tear);
      var em3 = new THREE.MeshBasicMaterial({ color: 0xc9ff8a });
      var z1 = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), em3); z1.position.set(-0.07, 1.66, 0.15); g.add(z1);
      var z2 = z1.clone(); z2.position.x = 0.07; g.add(z2);
    } else {
      return buildGhostMesh(kind === 'crawler' ? 'crawler' : 'wraith');
    }
    g.userData.kind = kind;
    return g;
  }

  function buildGhostMesh(kind) {
    var g = new THREE.Group();
    var ghostMat = new THREE.MeshLambertMaterial({
      color: kind === 'crawler' ? 0xbfd6d0 : 0xdfe9f0,
      emissive: kind === 'crawler' ? 0x1b3b38 : 0x24303c,
      transparent: true, opacity: 0.62, depthWrite: false
    });
    var body;
    if (kind === 'crawler') {
      body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 1.1, 4, 8), ghostMat);
      body.rotation.z = Math.PI / 2; body.position.y = 0.55;
      var hd = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), ghostMat);
      hd.position.set(0.62, 0.5, 0); g.add(hd);
      // long arms
      var a = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.9, 3, 6), ghostMat);
      a.rotation.z = Math.PI / 2.4; a.position.set(0.5, 0.35, 0.3); g.add(a);
      var a2 = a.clone(); a2.position.z = -0.3; g.add(a2);
    } else {
      body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.25, 4, 10), ghostMat);
      body.position.y = 1.05;
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), ghostMat);
      head.position.y = 1.86; g.add(head);
      var armGeo = new THREE.CapsuleGeometry(0.07, 0.85, 3, 6);
      var la = new THREE.Mesh(armGeo, ghostMat); la.position.set(-0.36, 1.15, 0.10); la.rotation.x = -0.9; g.add(la);
      var ra = new THREE.Mesh(armGeo, ghostMat); ra.position.set(0.36, 1.15, 0.10); ra.rotation.x = -0.9; g.add(ra);
      g.userData.arms = [la, ra];
    }
    g.add(body);
    // glowing eyes
    var eyeMat = new THREE.MeshBasicMaterial({ color: kind === 'crawler' ? 0x8affc0 : 0xffd0d0 });
    var e1 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    var e2 = e1.clone();
    if (kind === 'crawler') { e1.position.set(0.84, 0.56, 0.12); e2.position.set(0.84, 0.56, -0.12); }
    else { e1.position.set(0, 1.90, 0.20); e2.position.set(0, 1.90, -0.20); }
    g.add(e1); g.add(e2);
    g.userData.body = body;
    g.userData.ghostMat = ghostMat;
    return g;
  }


  /* ---------------- realistic characters (Mixamo rig via glTF) ---------------- */
  var Characters = {
    bodies: {}, clips: {}, base: null, ready: false, loading: false,
    load: function (cb) {
      if (this.ready) { cb && cb(); return; }
      if (this.loading) { this._cb = cb; return; }
      this.loading = true;
      var self = this;
      var loader = new root.GLTFLoader();
      // one real rig for everyone: michelle.glb collapses under this rig's bone scale
      var files = { m: 'assets/soldier.glb' };
      var pending = Object.keys(files).length;
      Object.keys(files).forEach(function (key) {
        loader.load(files[key], function (gltf) {
          var base = gltf.scene;
          base.updateMatrixWorld(true);
          // scale by the head bone: a skinned mesh bounding box is unreliable in bind pose
          // normalise by the skeleton's own height: works for any rig, whatever its units
          var topY = 0;
          base.traverse(function (n) {
            if (!n.isBone) return;
            var v = new THREE.Vector3(); n.getWorldPosition(v);
            if (v.y > topY) topY = v.y;
          });
          if (topY > 0.05) base.scale.multiplyScalar(1.72 / topY);
          base.traverse(function (n) { if (n.isMesh) { n.frustumCulled = false; n.castShadow = false; } });
          self.bodies[key] = { scene: base, clips: gltf.animations };
          gltf.animations.forEach(function (c) { self.clips[c.name] = c; });
          if (--pending === 0) self._done(cb);
        }, undefined, function (e) {
          console.warn('character load failed', files[key], e);
          if (--pending === 0) self._done(cb, e);
        });
      });
    },
    _done: function (cb, err) {
      this.ready = !!(this.bodies.m || this.bodies.f);
      this.base = (this.bodies.m || this.bodies.f || {}).scene || null;
      this.loading = false;
      if (this._cb) this._cb(err);
      cb && cb(err);
    },
    spawn: function (opts) {
      opts = opts || {};
      var bod = this.bodies[opts.body] || this.bodies.m || this.bodies.f;
      if (!bod) return buildHumanoid({ cloth: opts.cloth, accent: opts.accent, skin: opts.skin });
      var obj = root.SkeletonUtils.clone(bod.scene);
      var tint = new THREE.Color(opts.tint !== undefined ? opts.tint : 0xffffff);
      obj.traverse(function (n) {
        if (!n.isMesh) return;
        n.material = n.material.clone();
        n.material.color = n.material.color.clone().multiply(tint);
        if (opts.opacity !== undefined) { n.material.transparent = true; n.material.opacity = opts.opacity; n.material.depthWrite = false; }
        if (opts.emissive) { n.material.emissive = new THREE.Color(opts.emissive); n.material.emissiveIntensity = 0.25; }
      });
      // our own creature proportions, built on the real skeleton (bone scale survives the animation)
      if (opts.shape) applyShape(obj, opts.shape);
      if (opts.gear) attachGear(obj, opts.gear);
      var mixer = new THREE.AnimationMixer(obj);
      var acts = {};
      ['Idle', 'Walk', 'Run'].forEach(function (name) {
        if (this.clips[name]) { acts[name.toLowerCase()] = mixer.clipAction(this.clips[name]); }
      }, this);
      if (acts.idle) acts.idle.play();
      // feet on the ground: pose the rig once first, then measure (bind pose lies about height)
      mixer.update(0);
      obj.updateMatrixWorld(true);
      var lowest = 1e9;
      obj.traverse(function (n) {
        if (!n.isBone) return;
        var v = new THREE.Vector3(); n.getWorldPosition(v);
        if (v.y < lowest) lowest = v.y;
      });
      if (lowest === 1e9) lowest = 0;
      obj.position.y -= lowest;
      var holder = new THREE.Group();
      if (opts.scale) holder.scale.setScalar(opts.scale);
      holder.add(obj);
      holder.userData.mixer = mixer;
      holder.userData.acts = acts;
      holder.userData.state = 'idle';
      holder.userData.model = obj;
      return holder;
    },
    setState: function (obj, state, timeScale) {
      if (!obj || !obj.userData || !obj.userData.acts) return;
      var acts = obj.userData.acts;
      var want = acts[state] ? state : (state === 'run' ? 'walk' : 'idle');
      if (!acts[want]) return;
      if (obj.userData.state !== want) {
        Object.keys(acts).forEach(function (k) { if (k !== want) acts[k].fadeOut(0.18); });
        acts[want].reset().fadeIn(0.18).play();
        obj.userData.state = want;
      }
      acts[want].timeScale = timeScale || 1;
    }
  };


  /* ---------------- class gear, built on the real rig ---------------- */
  function findBone(obj, re) {
    var out = null;
    obj.traverse(function (n) {
      if (!out && n.isBone && re.test(n.name)) out = n;
    });
    return out;
  }

  function mat(color, emissive, ei) {
    var m = new THREE.MeshLambertMaterial({ color: color });
    if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = ei === undefined ? 1 : ei; }
    return m;
  }

  function makeGear(kind) {
    var g = new THREE.Group();
    if (kind === 'lamp') {
      // hard hat with a live head lamp
      var hat = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 10, 0, 6.283, 0, 1.15), mat(0xf2c14a));
      hat.position.set(0, 0.205, 0.0);
      hat.scale.set(1.02, 0.9, 1.06);
      var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.016, 16), mat(0xd9a832));
      brim.position.set(0, 0.192, 0.01);
      var lens = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.028, 12), mat(0xfff3c4, 0xffe9a8, 1.6));
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 0.215, 0.125);
      g.add(hat); g.add(brim); g.add(lens);
    } else if (kind === 'doctor') {
      // surgical mask and a pale coat collar
      var mask = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.115, 0.055), mat(0xe8eef0));
      mask.position.set(0, 0.055, 0.115);
      mask.rotation.x = -0.12;
      var strap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.016, 0.02), mat(0xcfd8db));
      strap.position.set(0, 0.1, 0.1);
      var cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 8, 0, 6.283, 0, 1.0), mat(0xe8eef0));
      cap.position.set(0, 0.21, 0);
      g.add(mask); g.add(strap); g.add(cap);
    } else if (kind === 'runner') {
      // hood pulled up, plus a shoulder strap that catches the light
      var cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.235, 0.34, 16, 1, true, 0.62, 5.04), mat(0x243026));
      cowl.position.set(0, 0.11, -0.03);
      var top = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 8, 0, 6.283, 0, 1.05), mat(0x1c261e));
      top.position.set(0, 0.245, -0.03);
      top.scale.set(1.0, 0.82, 1.06);
      var eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), mat(0x8fd14f, 0x9dff5a, 1.9));
      eyeL.position.set(0.055, 0.115, 0.115);
      var eyeR = eyeL.clone(); eyeR.position.x = -0.055;
      g.add(cowl); g.add(top); g.add(eyeL); g.add(eyeR);
    } else {
      // guard: helmet shell and a hard vest plate
      var shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10, 0, 6.283, 0, 1.2), mat(0x3a2f4a));
      shell.position.set(0, 0.2, 0.0);
      shell.scale.set(1.05, 0.82, 1.1);
      var visor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.045, 0.03), mat(0xb0a4ff, 0xb0a4ff, 0.7));
      visor.position.set(0, 0.2, 0.125);
      g.add(shell); g.add(visor);
    }
    return g;
  }

  function makeTorso(kind) {
    var g = new THREE.Group();
    if (kind === 'doctor') {
      var coat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 1.0, 14, 1, true), mat(0xe4ebed));
      coat.position.set(0, -0.34, 0);
      var trim = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.25, 0.035, 14, 1, true), mat(0x8b1a1a, 0x8b1a1a, 0.45));
      trim.position.set(0, 0.14, 0);
      g.add(coat); g.add(trim);
    } else if (kind === 'guard') {
      var vest = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.22), mat(0x2f2740));
      vest.position.set(0, 0.06, 0.01);
      var plate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.03), mat(0xb0a4ff, 0xb0a4ff, 0.35));
      plate.position.set(0, 0.08, 0.12);
      g.add(vest); g.add(plate);
    } else if (kind === 'lamp') {
      var strap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.24), mat(0x2f5d7c));
      strap.position.set(0, 0.06, 0.0);
      var buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.03), mat(0xffc94d, 0xffc94d, 0.5));
      buckle.position.set(0, 0.06, 0.12);
      g.add(strap); g.add(buckle);
    } else {
      var pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.14), mat(0x1d2a1d));
      pack.position.set(0, 0.05, -0.13);
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.02), mat(0x8fd14f, 0x8fd14f, 0.5));
      strip.position.set(0, 0.14, -0.2);
      g.add(pack); g.add(strip);
    }
    return g;
  }

  function attachGear(obj, kind) {
    obj.updateMatrixWorld(true);
    var head = findBone(obj, /head/i);
    var chest = findBone(obj, /spine2|spine1|chest/i);
    // bone space is in the rig's own units: compensate so props come out life-size
    var worldK = function (bone) {
      var v = new THREE.Vector3(); bone.getWorldScale(v);
      return v.y > 0.0001 ? 1 / v.y : 1;
    };
    if (head) { var hg = makeGear(kind); hg.userData.gear = true; hg.scale.setScalar(worldK(head)); head.add(hg); }
    if (chest) { var tg = makeTorso(kind); tg.userData.gear = true; tg.scale.setScalar(worldK(chest)); chest.add(tg); }
  }

  function boneScale(obj, re, sx, sy, sz) {
    obj.traverse(function (n) {
      if (n.isBone && re.test(n.name)) { n.scale.x *= sx; n.scale.y *= sy; n.scale.z *= sz; }
    });
  }

  // creature silhouettes: proportions on the real rig, not new hand-built meshes
  function applyShape(obj, shape) {
    if (shape === 'flayed') {
      boneScale(obj, /(Left|Right)(Arm|ForeArm|Hand)/i, 0.95, 1.45, 0.95);
      boneScale(obj, /(Left|Right)UpLeg/i, 0.88, 1.0, 0.88);
      boneScale(obj, /Spine|Chest|Hips/i, 0.86, 1.06, 0.86);
      boneScale(obj, /RightLeg|RightFoot/i, 0.88, 0.78, 0.88); // short right leg: the drag
      obj.rotation.x = 0.16; obj.rotation.z = 0.11;
      obj.position.y -= 0.05;
    } else if (shape === 'zombie') {
      boneScale(obj, /(Left|Right)(Arm|ForeArm)/i, 1.0, 1.14, 1.0);
      boneScale(obj, /Spine|Chest|Hips/i, 0.9, 1.0, 0.9);
      obj.rotation.x = 0.11; obj.rotation.z = -0.07;
    } else if (shape === 'neighbour') {
      obj.scale.multiplyScalar(1.07);
      obj.rotation.x = 0.05;
    } else if (shape === 'ghost') {
      boneScale(obj, /(Left|Right)(Arm|ForeArm|Hand)/i, 0.9, 1.28, 0.9);
    }
  }


  /* ---------------- half-skull head for the chaser lunge (CC0 scan prop) ---------------- */
  var Skull = {
    proto: null, ready: false, loading: false,
    load: function (cb) {
      if (this.ready) { cb && cb(); return; }
      if (this.loading) { this._cb = cb; return; }
      this.loading = true;
      var self = this;
      new root.GLTFLoader().load('assets/rot.glb', function (gltf) {
        var m = gltf.scene;
        m.updateMatrixWorld(true);
        var box = new THREE.Box3().setFromObject(m);
        var size = box.getSize(new THREE.Vector3());
        var h = size.y || 1;
        m.scale.multiplyScalar(1 / h);
        box.setFromObject(m);
        var c = box.getCenter(new THREE.Vector3());
        m.position.sub(c);
        m.traverse(function (n) {
          if (!n.isMesh) return;
          n.frustumCulled = false;
          var map = n.material && n.material.map;
          if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 2; }
          // bone, lit by the torch only: kill the glossy white standard material
          // unlit on purpose: the torch at 1.5 m clips any lit material to white, and the scan's own shading is the face
          n.material = new THREE.MeshBasicMaterial({ map: map || null, color: map ? 0x8f8677 : 0x8f8677, fog: false });
        });
        var holder = new THREE.Group();
        holder.add(m);
        self.proto = holder;
        self.ready = true; self.loading = false;
        if (self._cb) self._cb();
        cb && cb();
      }, undefined, function (e) {
        console.warn('skull load failed', e);
        self.loading = false;
        cb && cb(e);
      });
    },
    attach: function (parent, height, turn, y) {
      if (!this.proto || !parent || parent.userData.skull) return;
      var m = (root.SkeletonUtils && root.SkeletonUtils.clone) ? root.SkeletonUtils.clone(this.proto) : this.proto.clone();
      m.scale.setScalar(height || 0.30);
      m.position.set(0, y || 1.55, 0.03);
      m.rotation.y = turn || 0;
      m.traverse(function (n) { if (n.isMesh) { n.frustumCulled = false; n.renderOrder = 5; } });
      parent.add(m);
      parent.userData.skull = m;
    }
  };

  /* ---------------- real head for the jump scare (licensed scan) ---------------- */
  var Head = {
    mesh: null, ready: false, loading: false,
    load: function (cb) {
      if (this.ready) { cb && cb(); return; }
      if (this.loading) { this._cb = cb; return; }
      this.loading = true;
      var self = this;
      // real photogrammetry head: lit only by the torch, sockets and mouth are holes
      new root.GLTFLoader().load('assets/head.glb', function (gltf) {
        var m = gltf.scene;
        var tex = new THREE.TextureLoader().load('assets/head_col.jpg');
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 2;
        self.texture = tex;
        m.updateMatrixWorld(true);
        var box = new THREE.Box3().setFromObject(m);
        var size = box.getSize(new THREE.Vector3());
        var h = size.y || 1;
        m.scale.multiplyScalar(1.0 / h);
        box.setFromObject(m);
        var c = box.getCenter(new THREE.Vector3());
        m.position.sub(c);
        m.traverse(function (n) {
          if (!n.isMesh) return;
          n.frustumCulled = false;
          var map = (n.material && n.material.map) || tex;
          // lit material: the face is mostly shadow and the torch catches part of it
          n.material = new THREE.MeshLambertMaterial({ map: map, color: 0x0b0907, emissive: new THREE.Color(0x000000), fog: false });
        });
        // every prop below is positioned in the head's own units, so scale the
        // world-size numbers by 1/baseScale (the scan arrives ~7.9 units tall)
        var k = 1 / (m.scale.x || 1);
        var hole = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
        var sock = new THREE.SphereGeometry(0.05 * k, 12, 10);
        [-1, 1].forEach(function (sx) {
          var e = new THREE.Mesh(sock, hole);
          e.position.set(sx * 0.052 * k, 0.112 * k, 0.248 * k);
          e.scale.set(1.0, 0.72, 0.55);
          e.frustumCulled = false;
          m.add(e);
        });
        var mouth = new THREE.Mesh(new THREE.SphereGeometry(0.055 * k, 14, 10), hole);
        mouth.position.set(0, -0.038 * k, 0.242 * k);
        mouth.scale.set(1.25, 0.9, 0.55);
        mouth.frustumCulled = false;
        m.add(mouth);
        // neck and shoulders: mass under the head, so it comes out of the dark
        var body = new THREE.Mesh(new THREE.SphereGeometry(0.52 * k, 18, 14), new THREE.MeshLambertMaterial({ color: 0x070505, fog: false }));
        body.position.set(0, -0.60 * k, 0.02 * k);
        body.scale.set(1.45, 0.66, 0.9);
        body.frustumCulled = false;
        m.add(body);
        self.baseScale = m.scale.x;
        self.mesh = m; self.ready = true; self.loading = false;
        if (self._cb) self._cb();
        cb && cb();
      }, undefined, function (e) {
        console.warn('head load failed', e);
        self.loading = false;
        cb && cb(e);
      });
    }
  };

  /* ---------------- world build ---------------- */
  function buildLevel(mapDef, seed) {
    var pal = mapDef.palette;
    var grid = Maps.makeGrid(mapDef, seed);
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(pal.fog);
    scene.fog = new THREE.Fog(pal.fog, pal.fogNear, pal.fogFar);

    var worldGroup = new THREE.Group(); scene.add(worldGroup);

    // walls
    worldGroup.add(buildWalls(grid, pal, mapDef));

    var W = grid.w * CELL, H = grid.h * CELL;
    // floor
    var floorTex = makeTex(pal.floorTex || 'tilefloor');
    floorTex.repeat.set(grid.w, grid.h);
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshLambertMaterial({ map: floorTex, color: 0xbfc6c2 })
    );
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, H / 2);
    worldGroup.add(floor);

    var ceilTex = makeTex('ceil');
    ceilTex.repeat.set(grid.w, grid.h);
    var ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshLambertMaterial({ map: ceilTex, color: 0x8e968f })
    );
    ceil.rotation.x = Math.PI / 2; ceil.position.set(W / 2, WALL_H, H / 2);
    worldGroup.add(ceil);

    // ambient
    var amb = new THREE.AmbientLight(pal.ambient, pal.ambientI);
    scene.add(amb);

    var rnd = Maps.mulberry32(seed + 77);
    var c2w = function (c) { return { x: (c[0] + 0.5) * CELL, z: (c[1] + 0.5) * CELL }; };

    /* --- props (instanced) --- */
    var occupied = {};
    function freeCell() {
      for (var tries = 0; tries < 60; tries++) {
        var x = 1 + Math.floor(rnd() * (grid.w - 2)), y = 1 + Math.floor(rnd() * (grid.h - 2));
        if (!Maps.walkable(grid, x, y)) continue;
        var k = x + ',' + y;
        if (occupied[k]) continue;
        occupied[k] = 1;
        return { x: x, y: y };
      }
      return null;
    }
    // keep spawn / device / exit cells clear
    mapDef.spawns.forEach(function (s) { occupied[s[0] + ',' + s[1]] = 1; });
    occupied[mapDef.device[0] + ',' + mapDef.device[1]] = 1;
    occupied[mapDef.exit[0] + ',' + mapDef.exit[1]] = 1;

    var propKinds = [
      { geo: new THREE.BoxGeometry(0.9, 0.9, 0.9), color: 0x4a3b2a, y: 0.45, n: 14, name: 'crate' },
      { geo: new THREE.CylinderGeometry(0.36, 0.36, 1.1, 8), color: 0x3b4a4a, y: 0.55, n: 10, name: 'barrel' },
      { geo: new THREE.BoxGeometry(1.9, 0.55, 0.95), color: 0x3a3f45, y: 0.3, n: 6, name: 'bed' },
      { geo: new THREE.BoxGeometry(0.55, 0.9, 0.55), color: 0x2e2a26, y: 0.45, n: 8, name: 'chair' }
    ];
    var propMeta = [];
    propKinds.forEach(function (pk) {
      var inst = new THREE.InstancedMesh(pk.geo, new THREE.MeshLambertMaterial({ color: pk.color }), pk.n);
      var m = new THREE.Matrix4(), placed = 0;
      for (var i = 0; i < pk.n; i++) {
        var cell = freeCell(); if (!cell) break;
        var w = c2w([cell.x, cell.y]);
        var rot = rnd() * Math.PI * 2;
        m.makeRotationY(rot); m.setPosition(w.x + (rnd() - 0.5) * 0.5, pk.y, w.z + (rnd() - 0.5) * 0.5);
        inst.setMatrixAt(placed++, m);
        propMeta.push({ x: w.x, z: w.z, r: Math.max(pk.geo.parameters.width || 1, pk.geo.parameters.height || 1) * 0.5, kind: pk.name });
      }
      inst.count = placed;
      inst.instanceMatrix.needsUpdate = true;
      worldGroup.add(inst);
    });

    /* --- blood decals --- */
    var bloodTex = makeTex('blood');
    var bloodMat = new THREE.MeshBasicMaterial({ map: bloodTex, transparent: true, opacity: 0.55, depthWrite: false });
    for (var b = 0; b < 10; b++) {
      var bc = freeCell(); if (!bc) break;
      var bw = c2w([bc.x, bc.y]);
      var bm = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + rnd() * 1.6, 1.6 + rnd() * 1.6), bloodMat);
      bm.rotation.x = -Math.PI / 2; bm.position.set(bw.x, 0.02, bw.z); bm.rotation.z = rnd() * 6;
      worldGroup.add(bm);
    }

    /* --- lamps (few point lights, flickering) --- */
    var lamps = [];
    var lampSpots = [];
    mapDef.rooms.forEach(function (r) {
      var cx = Math.floor(r.x + r.w / 2), cy = Math.floor(r.y + r.h / 2);
      lampSpots.push([cx, cy]);
    });
    var maxLamps = 4;
    for (var li = 0; li < Math.min(maxLamps, lampSpots.length); li++) {
      var lw = c2w(lampSpots[li]);
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
      bulb.position.set(lw.x, WALL_H - 0.35, lw.z); worldGroup.add(bulb);
      var pl = new THREE.PointLight(0xffd9a0, 14, 13, 2);
      pl.position.copy(bulb.position); scene.add(pl);
      lamps.push({ light: pl, bulb: bulb, base: 14, phase: rnd() * 6.28, flicker: rnd() < 0.6 });
    }

    /* --- interactables --- */
    var interactables = [];
    var itemGroup = new THREE.Group(); worldGroup.add(itemGroup);

    // relics (fuses / candles / valves) — one extra decoy-free set, random subset of spots
    var spots = mapDef.fuseSpots.slice();
    for (var s = spots.length - 1; s > 0; s--) { var j = Math.floor(rnd() * (s + 1)); var tmp = spots[s]; spots[s] = spots[j]; spots[j] = tmp; }
    var itemCount = Math.min(5, spots.length);
    var itemGeo = new THREE.IcosahedronGeometry(0.17, 0);
    for (var it = 0; it < itemCount; it++) {
      var cell2 = spots[it];
      var wp = c2w(cell2);
      var mat = new THREE.MeshBasicMaterial({ color: pal.itemColor });
      var mesh = new THREE.Mesh(itemGeo, mat);
      mesh.position.set(wp.x, 0.85 + Math.sin(it) * 0.1, wp.z);
      var halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: pal.itemColor, transparent: true, opacity: 0.12, depthWrite: false }));
      halo.position.copy(mesh.position);
      itemGroup.add(mesh); itemGroup.add(halo);
      interactables.push({ id: 'item' + it, type: 'item', pos: mesh.position.clone(), mesh: mesh, halo: halo, taken: false, label: 'خد ' + pal.itemName });
    }

    // generator / device
    var dw = c2w(mapDef.device);
    var devGroup = new THREE.Group();
    var devBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 0.9), new THREE.MeshLambertMaterial({ color: 0x4b4f52, map: makeTex('metal') }));
    devBase.position.y = 0.75; devGroup.add(devBase);
    var devPanelMat = new THREE.MeshBasicMaterial({ color: pal.deviceColor });
    var devPanel = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.06), devPanelMat);
    devPanel.position.set(0, 1.15, 0.48); devGroup.add(devPanel);
    devGroup.position.set(dw.x, 0, dw.z);
    devGroup.rotation.y = Math.PI;
    worldGroup.add(devGroup);
    interactables.push({ id: 'device', type: 'device', pos: new THREE.Vector3(dw.x, 1.0, dw.z), mesh: devGroup, label: 'ركّب', panel: devPanelMat });

    // exit door
    var ew = c2w(mapDef.exit);
    var exitGroup = new THREE.Group();
    var doorMat = new THREE.MeshLambertMaterial({ color: 0x6b3f2a, map: makeTex('wood') });
    var doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.5, 0.16), doorMat);
    doorMesh.position.y = 1.25; exitGroup.add(doorMesh);
    var exitLampMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    var exitLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), exitLampMat);
    exitLamp.position.set(0, 2.7, 0.2); exitGroup.add(exitLamp);
    exitGroup.position.set(ew.x, 0, ew.z);
    worldGroup.add(exitGroup);
    interactables.push({ id: 'exit', type: 'exit', pos: new THREE.Vector3(ew.x, 1.2, ew.z), mesh: exitGroup, label: 'اخرج', lamp: exitLampMat, door: doorMesh });

    // lockers
    var lockers = [];
    var lockerMat = new THREE.MeshLambertMaterial({ color: 0x3f4a44, map: makeTex('metal') });
    mapDef.lockers.forEach(function (lc, i) {
      var lw2 = c2w(lc);
      var g2 = new THREE.Group();
      var box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.1, 0.6), lockerMat);
      box.position.y = 1.05; g2.add(box);
      var slot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }));
      slot.position.set(0, 1.6, 0.31); g2.add(slot);
      g2.position.set(lw2.x, 0, lw2.z);
      g2.rotation.y = Math.PI / 2;
      worldGroup.add(g2);
      lockers.push({ id: 'locker' + i, type: 'locker', pos: new THREE.Vector3(lw2.x, 1.1, lw2.z), mesh: g2, label: 'استخبى' });
    });

    // doors that can be shut to break line of sight
    var doors = [];
    var doorGroup = new THREE.Group(); worldGroup.add(doorGroup);
    var doorSpots = mapDef.doors || [];
    doorSpots.forEach(function (dc, i) {
      var dp = c2w(dc);
      var d = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 0.1), new THREE.MeshLambertMaterial({ color: 0x5a3a26, map: makeTex('wood') }));
      d.position.set(dp.x, 1.2, dp.z);
      doorGroup.add(d);
      doors.push({ id: 'door' + i, mesh: d, closed: false, pos: new THREE.Vector3(dp.x, 1.2, dp.z), cell: dc });
    });

    /* ---- co-op puzzle props (maps that define mapDef.puzzle) ---- */
    var puzzle = null, gate = null;
    if (mapDef.puzzle) {
      var P = mapDef.puzzle;
      puzzle = { crawl: P.crawl, levers: [], clueA: P.clueA, clueB: P.clueB };
      var cw = c2w(P.crawl);
      var gap = new THREE.Group();
      var hole = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 0.2), new THREE.MeshBasicMaterial({ color: 0x04050a }));
      hole.position.y = 0.45; gap.add(hole);
      var lintel = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.0, 0.26), new THREE.MeshLambertMaterial({ color: 0x39423a, map: makeTex('tile') }));
      lintel.position.y = 1.9; gap.add(lintel);
      gap.position.set(cw.x, 0, cw.z);
      gap.rotation.y = Math.PI / 2;
      worldGroup.add(gap);
      var cluePlate = function (cell, color, id, label) {
        var wp2 = c2w(cell);
        var g3 = new THREE.Group();
        var plate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.07), new THREE.MeshBasicMaterial({ color: color }));
        plate.position.y = 1.5; g3.add(plate);
        var frame = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.58, 0.04), new THREE.MeshLambertMaterial({ color: 0x2a2f2b, map: makeTex('metal') }));
        frame.position.set(0, 1.5, -0.03); g3.add(frame);
        g3.position.set(wp2.x, 0, wp2.z);
        worldGroup.add(g3);
        interactables.push({ id: id, type: id, pos: new THREE.Vector3(wp2.x, 1.5, wp2.z), mesh: g3, label: label, plate: plate });
      };
      cluePlate(P.clueA, 0x9fe8ff, 'clueA', 'بص على اللوحة');
      cluePlate(P.clueB, 0xffcf6b, 'clueB', 'بص على اللوحة');
      P.levers.forEach(function (lc, i) {
        var lw = c2w(lc);
        var lg = new THREE.Group();
        var lbase = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.4), new THREE.MeshLambertMaterial({ color: 0x4b4f52, map: makeTex('metal') }));
        lbase.position.y = 0.55; lg.add(lbase);
        var handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), new THREE.MeshLambertMaterial({ color: 0x8a2f22 }));
        handle.position.set(0, 1.35, 0); lg.add(handle);
        var knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
        knob.position.set(0, 1.75, 0); lg.add(knob);
        lg.position.set(lw.x, 0, lw.z);
        worldGroup.add(lg);
        var lo = { id: 'lever' + i, type: 'lever', pos: new THREE.Vector3(lw.x, 1.2, lw.z), mesh: lg, label: 'اسحب الرافعة', handle: handle, knob: knob, held: false, idx: i + 1 };
        interactables.push(lo); puzzle.levers.push(lo);
      });
      var gw = c2w(P.gate);
      var gg = new THREE.Group();
      for (var b2 = -2; b2 <= 2; b2++) {
        var bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.7, 0.12), new THREE.MeshLambertMaterial({ color: 0x5a5f63, map: makeTex('metal') }));
        bar.position.set(b2 * 0.5, 1.35, 0); gg.add(bar);
      }
      var railTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.12), new THREE.MeshLambertMaterial({ color: 0x5a5f63, map: makeTex('metal') }));
      railTop.position.y = 2.6; gg.add(railTop);
      gg.position.set(gw.x, 0, gw.z);
      worldGroup.add(gg);
      gate = { cell: P.gate, mesh: gg, open: false };
    }

    return {
      grid: grid, scene: scene, group: worldGroup, mapDef: mapDef, palette: pal,
      W: W, H: H, CELL: CELL, WALL_H: WALL_H,
      interactables: interactables, lockers: lockers, doors: doors, lamps: lamps,
      puzzle: puzzle, gate: gate,
      c2w: c2w, seed: seed, propMeta: propMeta
    };
  }

  root.World = {
    CELL: CELL, WALL_H: WALL_H,
    buildLevel: buildLevel,
    buildHumanoid: buildHumanoid,
    buildEnemy: buildEnemy,
    Characters: Characters,
    Skull: Skull,
    Head: Head,
    buildGhostMesh: buildGhostMesh,
    makeTex: makeTex
  };
})(typeof window !== 'undefined' ? window : globalThis);
