/* game.js — first-person co-op horror: player, ghosts, objectives, sync */
(function (root) {
  'use strict';
  var THREE = root.THREE;

  var CHARS = [
    { id: 'lamp', body: 'm', name: 'الفانوس', desc: 'كشاف أقوى وبطارية أطول', cloth: 0x2f5d7c, accent: 0xffc94d, skin: 0xd9b79a, tint: 0xa8c8ff, battery: 1.4, speed: 1.0, sanity: 1.0, hp: 1 },
    { id: 'doctor', body: 'm', name: 'الدكتور', desc: 'أعصابه هادية: السانيتي بتقل أبطأ', cloth: 0xcfd6d8, accent: 0x8b1a1a, skin: 0xd2ab8c, tint: 0xf0f4f2, battery: 1.0, speed: 1.0, sanity: 0.6, hp: 1 },
    { id: 'runner', body: 'm', name: 'الهربان', desc: 'أسرع واحد في الجري', cloth: 0x2b3b2b, accent: 0x8fd14f, skin: 0xc79a72, tint: 0xb9e08a, battery: 0.9, speed: 1.16, sanity: 1.0, hp: 1 },
    { id: 'guard', body: 'm', name: 'الحارس', desc: 'بيستحمل ضربة زيادة', cloth: 0x3a2f4a, accent: 0xb0a4ff, skin: 0xa9784f, tint: 0xc9bcff, battery: 1.0, speed: 0.96, sanity: 1.1, hp: 2 }
  ];


  var ENEMY = {
    ghost:     { label: 'العفريت', patrol: 1.35, hunt: 2.85, detect: 13, giveUp: 5.5, atk: 1.15, doorBreak: 2.2 },
    neighbour: { label: 'الجار', patrol: 2.1, hunt: 4.4, detect: 16, giveUp: 6.0, atk: 1.15, doorBreak: 2.6, burst: true },
    flayed:    { label: 'أبو رجل مسلوخة', patrol: 1.0, hunt: 1.95, detect: 11, giveUp: 999, atk: 1.3, doorBreak: 6.0, limp: true },
    zombie:    { label: 'زومبي', patrol: 0.75, hunt: 1.45, detect: 7, giveUp: 14, atk: 1.1, doorBreak: 4.0, noiseOnly: true }
  };

  var EYE = 1.62, CROUCH_EYE = 1.05, RADIUS = 0.34;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= 6.283185; while (d < -Math.PI) d += 6.283185; return d; }

  function Game(opts) {
    this.renderer = opts.renderer;
    this.camera = opts.camera;
    this.audio = opts.audio;
    this.net = opts.net;
    this.ui = opts.ui;
    this.role = 'solo';
    this.state = 'idle';
    this.level = null;
    this.clock = 0;
    this.lastState = 0;
    this.lastInput = 0;
    this.events = [];
    this.ghosts = [];
    this.remoteMesh = null;
    this.flashlight = null;
    this.charId = 'lamp';
    this.charDef = CHARS[0];
    this.playerName = 'لاعب';
    this.remoteName = '';
    this.remoteChar = 'doctor';
    this.remote = { x: 0, z: 0, ry: 0, crouch: false, flash: true, hide: false, down: false, moving: false, rx: 0, rz: 0 };
    this.local = {
      x: 0, z: 0, ry: 0, pitch: 0, crouch: false, hide: false, flash: true,
      battery: 100, sanity: 100, hp: 1, down: false, moving: false, hiding: null,
      noise: 0, stepTimer: 0, bob: 0, reviveT: 0, holdT: 0
    };
    this.obj = { total: 5, collected: 0, inserted: 0, powered: false, exitOpen: false, carry: null, codeOk: false, gateOpen: false };
    this.input = { mx: 0, mz: 0, ldx: 0, ldy: 0, sprint: false };
    this.settings = { sens: 1.0, quality: 1, master: 0.9, music: 0.5 };
    this.fear = 0;
    this.promptTarget = null;
    this.micOn = false;
    this.lock = null;
    this.deathT = 0;
    this.others = {};
    this.ambientTimer = 3;
    this.creakTimer = 5;
    this.voiceLevel = 0;
    this.noiseTimer = 0;
    this._tmpV = new THREE.Vector3();
  }

  Game.CHARS = CHARS;

  /* ---------------- match setup ---------------- */
  Game.prototype.startMatch = function (mapId, seed, role, opts) {
    opts = opts || {};
    this.role = role; // 'host' | 'guest' | 'solo'
    this.mapId = mapId;
    this.seed = seed;
    // the code is the same on both phones because both build the level from the same seed
    var cd = function (n) { return ('0' + n).slice(-2); };
    this.codeA = cd(((seed * 37 + 11) % 90) + 10);
    this.codeB = cd(((seed * 91 + 7) % 90) + 10);
    this.code = this.codeA + this.codeB;
    this._digits = {};
    this._levers = { 1: false, 2: false };
    this.state = 'playing';
    this.clock = 0;
    this.events = [];
    this.obj = { total: 5, collected: 0, inserted: 0, powered: false, exitOpen: false, carry: null, codeOk: false, gateOpen: false };
    this.local.battery = 100; this.local.sanity = 100; this.local.down = false; this.local.hp = this.charDef.hp;
    this.local.hide = false; this.local.hiding = null; this.local.flash = true;

    var mapDef = Maps.get(mapId);
    this.level = World.buildLevel(mapDef, seed);
    this.scene = this.level.scene;

    // player spawn
    var sp = this.level.c2w(mapDef.spawns[0]);
    var sp2 = this.level.c2w(mapDef.spawns[1] || mapDef.spawns[0]);
    if (role === 'guest') { this.local.x = sp2.x; this.local.z = sp2.z; }
    else { this.local.x = sp.x; this.local.z = sp.z; }
    this.local.ry = Math.PI; this.local.pitch = 0;
    this.remote.x = this.remote.rx = (role === 'guest' ? sp.x : sp2.x);
    this.remote.z = this.remote.rz = (role === 'guest' ? sp.z : sp2.z);

    // flashlight
    this.flashlight = new THREE.SpotLight(0xfff2d8, 55, 26, 0.58, 0.55, 1.45);
    this.flashlight.position.set(0, 0, 0);
    this.camera.add(this.flashlight);
    this.flashlight.target.position.set(0, 0, -1);
    this.camera.add(this.flashlight.target);
    this.scene.add(this.camera);
    this.myId = role === 'guest' ? 'guest' : 'host';
    this.otherId = role === 'guest' ? 'host' : 'guest';

    // enemies (host simulates; guest gets them from state)
    this.ghosts = [];
    var self = this;
    var roster = [
      { kind: 'ghost', cell: mapDef.ghostSpawns[0] },
      { kind: 'neighbour', cell: mapDef.ghostSpawns[1] || mapDef.ghostSpawns[0] },
      { kind: 'flayed', cell: mapDef.ghostSpawns[2] || mapDef.ghostSpawns[0] },
      { kind: 'zombie', cell: mapDef.fuseSpots[3] || mapDef.ghostSpawns[0] },
      { kind: 'zombie', cell: mapDef.fuseSpots[6] || mapDef.ghostSpawns[1] || mapDef.ghostSpawns[0] }
    ];
    roster.forEach(function (r, i) {
      var p = self.level.c2w(r.cell);
      var look = {
        ghost: { body: 'f', tint: 0xcfe0ea, opacity: 0.5, shape: 'ghost' },
        neighbour: { body: 'm', tint: 0x9c8c80, shape: 'neighbour' },
        flayed: { body: 'm', tint: 0x7c3228, shape: 'flayed' },
        zombie: { body: 'm', tint: i % 2 ? 0x8b9a70 : 0x7d8a64, shape: 'zombie', scale: i % 2 ? 0.96 : 1.07 }
      }[r.kind];
      var mesh = World.Characters.spawn(look);
      mesh.position.set(p.x, 0, p.z);
      self.scene.add(mesh);
      var spec = ENEMY[r.kind];
      self.ghosts.push({
        id: 'g' + i, kind: r.kind, spec: spec, mesh: mesh, x: p.x, z: p.z,
        state: 'patrol', timer: 2 + i * 1.4, path: [], speed: spec.patrol,
        lastSeen: -99, hitCd: 0, breakT: 0, voiceCd: 2 + Math.random() * 4, phase: Math.random() * 6.28
      });
    });

    // remote player mesh
    var rc = CHARS.filter(function (c) { return c.id === this.remoteChar; }.bind(this))[0] || CHARS[1];
    this.remoteMesh = World.Characters.spawn({ body: rc.body || 'm', tint: rc.tint || 0xffffff, gear: rc.id });
    this.remoteMesh.position.set(this.remote.x, 0, this.remote.z);
    this.scene.add(this.remoteMesh);
    this.remoteMesh.visible = (role !== 'solo');

    this.initScares();
    this.audio.startAmbient(mapDef.id);
    this.ui.showHud();
    this.ui.setObjective(0, this.obj.total, mapDef.palette.itemName);
    this.ui.setPlayers(this.playerName, this.remoteName, role !== 'solo');
    this.state = 'playing';
    this.ui.toast(mapDef.name + ' — ' + mapDef.sub);
  };

  /* ---------------- collision ---------------- */
  Game.prototype.isWall = function (x, z) {
    var g = this.level.grid, c = this.level.CELL;
    var cx = Math.floor(x / c), cz = Math.floor(z / c);
    if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.h) return true;
    if (!Maps.walkable(g, cx, cz)) return true;
    // co-op puzzle colliders: the crawl gap only the runner fits through, and the gate
    var pz = this.level && this.level.puzzle;
    if (pz) {
      var mine = this.charDef && this.charDef.id;
      var crawlBlocked = mine !== 'runner' && this.role !== 'solo' && this.remoteChar === 'runner';
      if (crawlBlocked && cx === pz.crawl[0] && cz === pz.crawl[1]) return true;
      var gt = this.level.gate;
      if (gt && !gt.open && cx === gt.cell[0] && cz === gt.cell[1]) return true;
    }
    // closed doors block
    for (var i = 0; i < this.level.doors.length; i++) {
      var d = this.level.doors[i];
      if (!d.closed) continue;
      var dd = Math.hypot(x - d.pos.x, z - d.pos.z);
      if (dd < 0.95) return true;
    }
    return false;
  };

  Game.prototype.canStand = function (x, z) {
    var r = RADIUS;
    if (this.isWall(x + r, z) || this.isWall(x - r, z) || this.isWall(x, z + r) || this.isWall(x, z - r)) return false;
    return true;
  };

  Game.prototype.moveWithCollision = function (ent, dx, dz) {
    var nx = ent.x + dx, nz = ent.z + dz;
    if (this.canStand(nx, ent.z)) ent.x = nx;
    if (this.canStand(ent.x, nz)) ent.z = nz;
    // push out of props
    var props = this.level.propMeta;
    for (var i = 0; i < props.length; i++) {
      var p = props[i], rr = p.r * 0.75 + RADIUS;
      var ddx = ent.x - p.x, ddz = ent.z - p.z, d = Math.hypot(ddx, ddz);
      if (d < rr && d > 0.0001) {
        ent.x = p.x + (ddx / d) * rr;
        ent.z = p.z + (ddz / d) * rr;
      }
    }
  };

  /* ---------------- line of sight ---------------- */
  Game.prototype.hasLOS = function (ax, az, bx, bz) {
    var dist = Math.hypot(bx - ax, bz - az);
    var steps = Math.ceil(dist / 0.35);
    for (var i = 1; i < steps; i++) {
      var t = i / steps;
      if (this.isWall(lerp(ax, bx, t), lerp(az, bz, t))) return false;
    }
    return true;
  };

  /* ---------------- pathfinding ---------------- */
  Game.prototype.findPath = function (sx, sz, tx, tz) {
    var g = this.level.grid, c = this.level.CELL;
    var s = [Math.floor(sx / c), Math.floor(sz / c)], t = [Math.floor(tx / c), Math.floor(tz / c)];
    if (!Maps.walkable(g, t[0], t[1])) return [];
    var key = function (p) { return p[0] + ',' + p[1]; };
    var q = [s], prev = {}, seen = {}; seen[key(s)] = 1;
    var guard = 0;
    while (q.length && guard++ < 4000) {
      var cur = q.shift();
      if (cur[0] === t[0] && cur[1] === t[1]) {
        var path = [], node = cur;
        while (node) { path.push({ x: (node[0] + 0.5) * c, z: (node[1] + 0.5) * c }); node = prev[key(node)]; }
        path.reverse(); path.shift();
        return path;
      }
      var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var i = 0; i < 4; i++) {
        var nx = cur[0] + dirs[i][0], ny = cur[1] + dirs[i][1], k = nx + ',' + ny;
        if (seen[k] || !Maps.walkable(g, nx, ny)) continue;
        seen[k] = 1; prev[k] = cur; q.push([nx, ny]);
      }
    }
    return [];
  };

  /* ---------------- ghost AI (host only) ---------------- */
  Game.prototype.updateGhosts = function (dt) {
    var self = this;
    var players = [{ id: this.myId, x: this.local.x, z: this.local.z, hiding: this.local.hide, flash: this.local.flash && this.local.battery > 0, down: this.local.down, noise: this.local.noise }];
    if (this.role === 'host') players.push({ id: this.otherId, x: this.remote.x, z: this.remote.z, hiding: this.remote.hide, flash: this.remote.flash, down: this.remote.down, noise: 0 });

    this.ghosts.forEach(function (gh) {
      var spec = gh.spec;
      gh.hitCd = Math.max(0, gh.hitCd - dt);
      gh.voiceCd = Math.max(0, gh.voiceCd - dt);
      gh.timer -= dt;

      // --- who can it sense? ---
      var best = null, bestD = 1e9;
      for (var i = 0; i < players.length; i++) {
        var pl = players[i];
        if (pl.down || pl.hiding) continue;
        var d = Math.hypot(pl.x - gh.x, pl.z - gh.z);
        var range = pl.flash ? spec.detect : spec.detect * 0.6;
        if (gh.state === 'hunt') range *= 1.3;
        if (spec.noiseOnly) {
          // zombies mostly follow noise; they only "see" you very close
          var noisy = pl.noise > 0.4 || (self.clock - (self.lastNoiseAt || -99) < 2.5);
          if (!noisy && d > 5) continue;
          range = noisy ? 15 : 5;
        }
        if (d > range) continue;
        if (!self.hasLOS(gh.x, gh.z, pl.x, pl.z)) continue;
        if (d < bestD) { bestD = d; best = pl; }
      }

      if (best) {
        if (gh.state !== 'hunt') {
          gh.state = 'hunt';
          if (spec.noiseOnly) self.audio.moan(self.panFor(gh.x, gh.z), 0.16);
          else if (gh.kind === 'neighbour') self.audio.shout(self.panFor(gh.x, gh.z), 0.2);
          else if (gh.kind === 'flayed') self.audio.drag(self.panFor(gh.x, gh.z), 0.18);
          else { self.audio.scream(self.panFor(gh.x, gh.z)); self.ui.flashFear(); }
        }
        gh.lastSeen = self.clock;
        gh.lastX = best.x; gh.lastZ = best.z;
      } else if (gh.state === 'hunt' && self.clock - gh.lastSeen > spec.giveUp) {
        gh.state = 'patrol'; gh.path = []; gh.timer = 3;
      }

      // --- where to go ---
      var tx, tz, speed;
      if (gh.state === 'hunt') {
        tx = gh.lastX; tz = gh.lastZ;
        speed = spec.hunt;
        if (spec.burst) {
          // the neighbour sprints in straight bursts then eases off
          gh.phase += dt * 1.6;
          speed *= 0.85 + 0.35 * (0.5 + 0.5 * Math.sin(gh.phase));
        }
        if (spec.limp) {
          gh.phase += dt * 2.2;
          speed *= 0.55 + 0.45 * Math.abs(Math.sin(gh.phase));  // drag, stumble, drag
        }
      } else {
        if (gh.timer <= 0 || !gh.path.length) {
          var tries = 0, cell;
          do {
            var gx = 1 + Math.floor(Math.random() * (self.level.grid.w - 2));
            var gy = 1 + Math.floor(Math.random() * (self.level.grid.h - 2));
            cell = [gx, gy]; tries++;
          } while (!Maps.walkable(self.level.grid, cell[0], cell[1]) && tries < 40);
          gh.path = self.findPath(gh.x, gh.z, (cell[0] + 0.5) * self.level.CELL, (cell[1] + 0.5) * self.level.CELL);
          gh.timer = 6 + Math.random() * 6;
        }
        var nxt = gh.path[0];
        if (nxt) { tx = nxt.x; tz = nxt.z; }
        speed = spec.patrol;
        if (spec.limp) { gh.phase += dt * 1.5; speed *= 0.6 + 0.4 * Math.abs(Math.sin(gh.phase)); }
      }

      if (tx !== undefined) {
        var dx = tx - gh.x, dz = tz - gh.z, dl = Math.hypot(dx, dz);
        if (dl > 0.08) {
          var step = Math.min(speed * dt, dl);
          var wob = spec.limp ? Math.sin(self.clock * 2.6 + gh.phase) * 0.35 : 0;
          var oldX = gh.x, oldZ = gh.z;
          var nx2 = gh.x + (dx / dl) * step + wob * dt * (dz / dl);
          var nz2 = gh.z + (dz / dl) * step - wob * dt * (dx / dl);
          if (!self.isWall(nx2, gh.z)) gh.x = nx2;
          if (!self.isWall(gh.x, nz2)) gh.z = nz2;
          gh.facing = Math.atan2(dx, dz);
          gh.moving = true;
          if (Math.hypot(gh.x - oldX, gh.z - oldZ) < 0.002) {
            gh.breakT += dt;
            for (var di = 0; di < self.level.doors.length; di++) {
              var dr = self.level.doors[di];
              if (dr.closed && Math.hypot(dr.pos.x - gh.x, dr.pos.z - gh.z) < 1.7 && gh.breakT > spec.doorBreak) {
                dr.closed = false; dr.mesh.rotation.y = 0; gh.breakT = 0;
                self.audio.slam(self.panFor(dr.pos.x, dr.pos.z));
                self.pushEvent({ k: 'doorBreak', x: dr.pos.x, z: dr.pos.z });
              }
            }
          } else gh.breakT = 0;
        }
        if (gh.path.length && Math.hypot(gh.path[0].x - gh.x, gh.path[0].z - gh.z) < 0.5) gh.path.shift();
      }

      // --- voices so you can tell which one is behind you ---
      var near = 99;
      players.forEach(function (pl) { near = Math.min(near, Math.hypot(pl.x - gh.x, pl.z - gh.z)); });
      if (gh.voiceCd <= 0 && near < 22) {
        var pan = self.panFor(gh.x, gh.z);
        var vol = Math.max(0.03, 0.22 * (1 - near / 22));
        if (gh.kind === 'neighbour') { self.audio.stepHeavy(pan); if (Math.random() < 0.3) self.audio.shout(pan, vol); gh.voiceCd = 0.42; }
        else if (gh.kind === 'flayed') { self.audio.drag(pan, vol); gh.voiceCd = 0.75; }
        else if (gh.kind === 'zombie') { self.audio.moan(pan, vol); gh.voiceCd = 2.6 + Math.random() * 2; }
        else { self.audio.breath(pan, vol * 0.6); gh.voiceCd = 1.4; }
      }

      // --- attack ---
      if (gh.state === 'hunt' && gh.hitCd <= 0) {
        for (var k = 0; k < players.length; k++) {
          var p2 = players[k];
          if (p2.down || p2.hiding) continue;
          if (Math.hypot(p2.x - gh.x, p2.z - gh.z) < spec.atk) {
            gh.hitCd = 2.4;
            gh.state = 'patrol'; gh.path = []; gh.timer = 3;
            self.audio.hit();
            self.pushEvent({ k: 'hit', who: p2.id });
          }
        }
      }
    });
  };

  /* ---------------- scare director (local, cooldown-gated) ---------------- */
  Game.prototype.initScares = function () {
    this.scare = { last: -30, quiet: 0, count: 0 };
    this.shake = 0;
    this.vigEl = document.getElementById('vig');
    this.headT = 0;
    this.headPhase = 0;
    var self = this;
    // the jump scare is a chaser's silhouette hitting the camera, not a face card
    this.lungeMeshes = [];
    this.lungeMesh = null;
    var buildLunge = function () {
      if (self.lungeMeshes.length) return;
      [0x3c3b37, 0x33322f, 0x2b2a27].forEach(function (tint) {
        var m = World.Characters.spawn({ tint: tint });
        if (!m) return;
        m.visible = false;
        m.traverse(function (n) { if (n.isMesh) n.frustumCulled = false; });
        self.scene.add(m);
        self.lungeMeshes.push(m);
      });
    };
    var attachSkull = function () {
      self.lungeMeshes.forEach(function (m) { World.Skull.attach(m, 0.52, 0, 1.55); });
    };
    buildLunge();
    if (!this.lungeMeshes.length) World.Characters.load(buildLunge);
    if (World.Skull.ready) attachSkull(); else World.Skull.load(attachSkull);
    if (this.camera) {
      this.lungeLight = new THREE.PointLight(0xa9b7c6, 0, 6, 2);
      this.lungeLight.position.set(0, 0.1, 0.1);
      this.camera.add(this.lungeLight);
      this.scene.add(this.camera);
    }
    this.lungeBase = 1;
    this.edgeMesh = World.buildEnemy('flayed');
    this.edgeMesh.visible = false;
    this.scene.add(this.edgeMesh);
    this.edgeT = 0;
    this.darkShape = World.buildEnemy('ghost');
    this.darkShape.visible = false;
    this.scene.add(this.darkShape);
    this.darkT = 0;
  };

  Game.prototype.drawFace = function (cv) {
    var c = cv.getContext('2d'), W = cv.width, H = cv.height;
    c.fillStyle = '#05070a'; c.fillRect(0, 0, W, H);
    var g = c.createRadialGradient(W / 2, H * 0.48, W * 0.05, W / 2, H * 0.5, W * 0.55);
    g.addColorStop(0, '#cfd6cd'); g.addColorStop(0.55, '#8e968d'); g.addColorStop(1, '#0b0e10');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(W / 2, H * 0.52, W * 0.29, H * 0.42, 0, 0, 6.3); c.fill();
    // hollow eyes
    c.fillStyle = '#000';
    c.beginPath(); c.ellipse(W * 0.40, H * 0.45, W * 0.075, H * 0.085, 0.1, 0, 6.3); c.fill();
    c.beginPath(); c.ellipse(W * 0.60, H * 0.45, W * 0.075, H * 0.085, -0.1, 0, 6.3); c.fill();
    // pinprick pupils
    c.fillStyle = '#ff2b2b';
    c.beginPath(); c.arc(W * 0.405, H * 0.455, W * 0.012, 0, 6.3); c.fill();
    c.beginPath(); c.arc(W * 0.605, H * 0.455, W * 0.012, 0, 6.3); c.fill();
    // screaming mouth
    c.fillStyle = '#0a0000';
    c.beginPath(); c.ellipse(W * 0.5, H * 0.72, W * 0.085, H * 0.15, 0, 0, 6.3); c.fill();
    c.strokeStyle = '#3a1010'; c.lineWidth = 2;
    for (var i = 0; i < 7; i++) {
      var x = W * 0.44 + i * W * 0.02;
      c.beginPath(); c.moveTo(x, H * 0.60); c.lineTo(x + 2, H * 0.70); c.stroke();
    }
    // cracks and grime
    c.strokeStyle = 'rgba(10,10,10,0.65)'; c.lineWidth = 1.5;
    for (var k = 0; k < 14; k++) {
      c.beginPath();
      var sx = W * (0.3 + Math.random() * 0.4), sy = H * (0.2 + Math.random() * 0.6);
      c.moveTo(sx, sy);
      c.lineTo(sx + (Math.random() - 0.5) * 60, sy + (Math.random() - 0.5) * 90);
      c.stroke();
    }
    c.fillStyle = 'rgba(90,8,8,0.35)';
    for (var b = 0; b < 6; b++) { c.beginPath(); c.ellipse(W * (0.35 + Math.random() * 0.3), H * (0.6 + Math.random() * 0.3), 6 + Math.random() * 18, 4 + Math.random() * 12, 0, 0, 6.3); c.fill(); }
  };

  Game.prototype.faceLunge = function (strength) {
    this.audio.lunge();
    this.shake = 1.05;
    this.local.sanity = Math.max(0, this.local.sanity - 8);
    if (!this.lungeMeshes || !this.lungeMeshes.length) return;
    var pick = this.lungeMeshes[Math.floor(Math.random() * this.lungeMeshes.length)];
    this.lungeMeshes.forEach(function (m) { m.visible = false; });
    this.lungeMesh = pick;
    pick.visible = true;
    pick.rotation.set(0, this.local.ry + Math.PI, 0);
    if (World.Characters.setState) World.Characters.setState(pick, 'run', 1.1);
    this.headT = 0.95;
    this.headPhase = Math.random() * 6.28;
    if (this.lungeLight) this.lungeLight.intensity = 0.32;
    if (this.vigEl) {
      this.vigEl.classList.add('on');
      var self = this;
      clearTimeout(this._vigT);
      this._vigT = setTimeout(function () { var v = document.getElementById('vig'); if (v) v.classList.remove('on'); }, 950);
    }
  };

  Game.prototype.updateHead = function (dt) {
    var m = this.lungeMesh;
    if (this.headT <= 0) return;
    this.headT -= dt;
    var t = Math.min(1, 1 - Math.max(0, this.headT) / 0.95);
    var ease = 1 - Math.pow(1 - t, 3);
    var L = this.local;
    if (m) {
      var d = 4.2 - ease * 2.4;                        // 4.2 m out of the dark -> 1.8 m away: a body, not a box in his face
      m.position.set(L.x - Math.sin(L.ry) * d, 0, L.z - Math.cos(L.ry) * d);
      m.rotation.set(-0.10 * ease, L.ry + Math.PI, 0);   // coming at him, not running away
      m.scale.setScalar(1.0 + ease * 0.16);
    }
    // the torch dies as it arrives, then stutters
    if (this.flashlight) {
      var on = this.local.flash && this.local.battery > 0;
      var flick = (Math.sin(t * 88 + this.headPhase) > 0.1) ? 1 : 0.04;
      this.flashlight.intensity = on ? 20 * flick : 0;
    }
    if (this.headT <= 0) {
      if (m) m.visible = false;
      this.lungeMesh = null;
      if (this.lungeLight) this.lungeLight.intensity = 0;
      if (this.flashlight && this.local.flash && this.local.battery > 0) this.flashlight.intensity = 55;
    }
  };

  Game.prototype.spawnEdgeFigure = function () {
    var self = this;
    var ang = this.local.ry + Math.PI + (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.5);
    var dist = 4.5 + Math.random() * 2.5;
    var x = this.local.x + Math.sin(ang) * dist, z = this.local.z + Math.cos(ang) * dist;
    if (this.isWall(x, z)) return false;
    this.edgeMesh.position.set(x, 0, z);
    this.edgeMesh.rotation.y = Math.atan2(this.local.x - x, this.local.z - z);
    this.edgeMesh.visible = true;
    this.edgeT = 1.4;
    this.audio.breath(this.panFor(x, z), 0.1);
    return true;
  };

  Game.prototype.spawnDarkShape = function () {
    var self = this;
    var dist = 8 + Math.random() * 6;
    var ang = this.local.ry + Math.PI + (Math.random() - 0.5) * 0.8;
    var x = this.local.x + Math.sin(ang) * dist, z = this.local.z + Math.cos(ang) * dist;
    if (this.isWall(x, z)) return false;
    this.darkShape.position.set(x, 0, z);
    this.darkShape.visible = true;
    this.darkT = 1.8;
    this.darkShape.userData.dir = Math.random() < 0.5 ? 1 : -1;
    this.audio.whisper(this.panFor(x, z));
    return true;
  };

  Game.prototype.updateScares = function (dt) {
    var S = this.scare;
    if (!S) return;
    var moving = this.local.moving;
    if (moving) S.quiet = 0; else S.quiet += dt;
    var hunting = this.ghosts.some(function (g) { return g.state === 'hunt'; });
    if (hunting) S.quiet = 0;

    if (this.edgeT > 0) { this.edgeT -= dt; if (this.edgeT <= 0) this.edgeMesh.visible = false; }
    if (this.darkT > 0) {
      this.darkT -= dt;
      this.darkShape.position.x += (this.darkShape.userData.dir || 1) * dt * 3.4;
      this.darkShape.rotation.y = this.darkShape.userData.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      if (this.darkT <= 0) this.darkShape.visible = false;
    }

    if (this.clock - S.last < 18) return;                 // hard cooldown between scares
    var isolated = this.role === 'solo' || Math.hypot(this.remote.x - this.local.x, this.remote.z - this.local.z) > 11;
    var dark = !this.local.flash || this.local.battery <= 0;
    var pool = [];
    if (isolated && S.quiet > 6) pool.push(['edge', 3], ['cross', 2], ['whisper', 2]);
    if (dark) pool.push(['lunge', 2], ['whisper', 2]);
    if (this.local.sanity < 60) pool.push(['lunge', 3], ['lights', 2]);
    if (S.quiet > 22) pool.push(['lunge', 3], ['edge', 2], ['cross', 2]);
    if (hunting) pool.push(['slam', 2]);
    if (!pool.length) return;

    var total = 0, i;
    for (i = 0; i < pool.length; i++) total += pool[i][1];
    var r = Math.random() * total, pick = pool[0][0];
    for (i = 0; i < pool.length; i++) { r -= pool[i][1]; if (r <= 0) { pick = pool[i][0]; break; } }

    var fired = false;
    if (pick === 'lunge') { this.faceLunge(1); fired = true; }
    else if (pick === 'edge') fired = this.spawnEdgeFigure();
    else if (pick === 'cross') fired = this.spawnDarkShape();
    else if (pick === 'whisper') { this.audio.whisper(0); this.audio.breath(0, 0.12); fired = true; }
    else if (pick === 'lights') {
      this.level.lamps.forEach(function (l) { l.light.intensity = 0.05; });
      var self = this;
      setTimeout(function () { self.level.lamps.forEach(function (l) { l.light.intensity = l.base; }); }, 2600);
      this.audio.slam(0); fired = true;
    } else if (pick === 'slam') {
      var near = null, nd = 99;
      this.level.doors.forEach(function (d) {
        var dd = Math.hypot(d.pos.x - this.local.x, d.pos.z - this.local.z);
        if (dd < nd && dd > 1.5) { nd = dd; near = d; }
      }, this);
      if (near) { near.closed = true; near.mesh.rotation.y = Math.PI / 2; this.audio.slam(this.panFor(near.pos.x, near.pos.z)); this.shake = 0.45; fired = true; }
    }
    if (fired) { S.last = this.clock; S.count++; }
  };

  Game.prototype.shakeCamera = function (dt) {
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      var m = this.shake * 0.06;
      this.camera.position.x += (Math.random() - 0.5) * m * 2;
      this.camera.position.y += (Math.random() - 0.5) * m * 2;
      this.camera.rotation.z += (Math.random() - 0.5) * m * 1.4;
    }
  };

  /* ---------------- events ---------------- */
  Game.prototype.pushEvent = function (ev) {
    if (this.events.length > 40) this.events.shift();
    this.events.push(ev);
    this.handleEvent(ev);
  };

  Game.prototype.handleEvent = function (ev) {
    var self = this;
    if (ev.k === 'hit') {
      var mine = (ev.who === this.myId);
      if (mine) {
        this.local.hp -= 1;
        this.local.sanity = Math.max(0, this.local.sanity - 18);
        this.ui.hitFlash();
        this.audio.stinger();
        if (this.local.hp <= 0) {
          this.local.down = true;
          this.ui.setDown(true);
          this.audio.lose();
        }
      } else {
        this.ui.toast(this.remoteName + ' وقع! اروح له وارفعوا');
        this.audio.stinger();
      }
    } else if (ev.k === 'revived') {
      if (ev.who === this.myId) { this.local.down = false; this.local.hp = Math.max(1, Math.floor(this.charDef.hp)); this.ui.setDown(false); this.ui.toast('صاحبك رفعك'); }
      else this.ui.toast(this.remoteName + ' رجع تاني');
    } else if (ev.k === 'item') {
      if (ev.by !== this.myId) { this.audio.pickup(); this.ui.toast(this.remoteName + ' لقط حاجة'); }
    } else if (ev.k === 'insert') {
      this.audio.insert();
    } else if (ev.k === 'power') {
      this.audio.powerOn(); this.ui.toast('المولّد اشتغل — بوابة الخروج اتفتحت');
    } else if (ev.k === 'doorBreak') {
      this.audio.door(this.panFor(ev.x, ev.z));
    } else if (ev.k === 'win') {
      this.ui.showEnd(true);
      this.state = 'over';
      this.audio.win();
    } else if (ev.k === 'lose') {
      this.ui.showEnd(false);
      this.state = 'over';
      this.audio.lose();
    } else if (ev.k === 'noise') {
      // ghost-relevant noise from partner (sound cue only)
      this.audio.step(true, this.panFor(ev.x, ev.z));
    } else if (ev.k === 'chat') {
      this.ui.addChat(ev.from, ev.text);
    }
  };

  /* ---------------- player update ---------------- */
  Game.prototype.updateLocal = function (dt) {
    var L = this.local, self = this;
    var canMove = !L.down && !L.hiding && this.state === 'playing';

    // look
    var sens = 0.0026 * this.settings.sens;
    if (this.input.ldx || this.input.ldy) {
      L.ry -= this.input.ldx * sens;
      L.pitch = clamp(L.pitch - this.input.ldy * sens, -1.15, 1.15);
      this.input.ldx = 0; this.input.ldy = 0;
    }

    // move
    var mx = this.input.mx, mz = this.input.mz;
    var mag = Math.hypot(mx, mz);
    L.moving = false;
    if (canMove && mag > 0.08) {
      if (mag > 1) { mx /= mag; mz /= mag; mag = 1; }
      var spd = (L.crouch ? 1.5 : 3.05) * this.charDef.speed;
      if (this.input.sprint && !L.crouch) spd *= 1.62;
      var dirX = -Math.sin(L.ry), dirZ = -Math.cos(L.ry);
      var rightX = Math.cos(L.ry), rightZ = -Math.sin(L.ry);
      var vx = (dirX * -mz + rightX * mx) * spd * dt;
      var vz = (dirZ * -mz + rightZ * mx) * spd * dt;
      this.moveWithCollision(L, vx, vz);
      L.moving = true;
      L.bob += dt * (this.input.sprint ? 13 : 8);
      // footsteps + noise
      L.stepTimer -= dt;
      if (L.stepTimer <= 0) {
        L.stepTimer = this.input.sprint ? 0.34 : 0.52;
        this.audio.step(this.input.sprint, 0);
        L.noise = this.input.sprint ? 1 : 0.55;
        this.noiseTimer = 0.35;
      }
    } else {
      L.noise = Math.max(0, L.noise - dt * 2);
    }

    // battery
    if (L.flash) {
      L.battery = Math.max(0, L.battery - dt * (0.55 / this.charDef.battery));
      if (L.battery <= 0) { L.flash = false; this.ui.toast('البطارية خلصت'); }
    }
    this.flashlight.visible = L.flash && !L.hiding;
    this.flashlight.intensity = 55 * (L.battery < 25 ? (0.75 + 0.25 * Math.sin(this.clock * 11)) : 1);

    // sanity
    var drain = 0;
    var nearest = 99;
    this.ghosts.forEach(function (gh) { nearest = Math.min(nearest, Math.hypot(gh.x - L.x, gh.z - L.z)); });
    if (!L.flash) drain += 1.6;
    if (nearest < 10) drain += (10 - nearest) * 0.55;
    if (this.ghosts.some(function (g) { return g.state === 'hunt'; })) drain += 2.2;
    if (L.hiding) drain += 0.6;
    L.sanity = clamp(L.sanity - dt * drain * this.charDef.sanity * 0.35, 0, 100);
    if (L.sanity < 25 && Math.random() < dt * 0.5) this.audio.whisper(Math.random() * 2 - 1);

    // fear -> heartbeat
    this.fear = clamp((100 - L.sanity) / 100 * 0.7 + (nearest < 12 ? (12 - nearest) / 12 * 0.6 : 0), 0, 1);
    if (this.fear > 0.25) this.audio.heart(this.fear);

    // camera
    var eye = L.crouch ? CROUCH_EYE : EYE;
    var bobY = L.moving ? Math.sin(L.bob) * 0.035 : 0;
    var sway = (L.sanity < 40 ? Math.sin(this.clock * 1.7) * (40 - L.sanity) / 40 * 0.03 : 0);
    if (L.hiding) {
      var hid = L.hiding;
      this.camera.position.set(hid.pos.x, 1.5, hid.pos.z);
      this.camera.rotation.set(0, L.ry, 0, 'YXZ');
      this.camera.rotation.x = L.pitch * 0.5;
    } else {
      this.camera.position.set(L.x, eye + bobY + sway, L.z);
      this.camera.rotation.set(L.pitch, L.ry, sway * 0.7, 'YXZ');
    }

    // ambient one-shots
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = 6 + Math.random() * 12;
      var r = Math.random();
      if (r < 0.4) this.audio.creak(Math.random() * 2 - 1);
      else if (r < 0.7) this.audio.whisper(Math.random() * 2 - 1);
      else this.audio.breath(Math.random() * 2 - 1, 0.04);
    }

    // mic noise attracts ghosts (host authoritative)
    if (this.voiceLevel > 0.14 && this.micOn) {
      this.noiseTimer = Math.max(this.noiseTimer, 0.4);
      if (this.role !== 'guest' && Math.random() < dt * 1.6) {
        this.ghosts.forEach(function (gh) {
          if (gh.state !== 'hunt' && Math.hypot(gh.x - L.x, gh.z - L.z) < 16) {
            gh.state = 'alert'; gh.timer = 0;
            gh.path = [];
            gh.tx = L.x; gh.tz = L.z;
          }
        });
      }
    }
  };

  /* ---------------- interaction ---------------- */
  Game.prototype.nearestInteractable = function () {
    var L = this.local, best = null, bestD = 2.4;
    var self = this;
    if (L.hiding) {
      return { id: 'unhide', type: 'unhide', label: 'اطلع', pos: L.hiding.pos };
    }
    var all = this.level.interactables.slice();
    this.level.lockers.forEach(function (l) { all.push(l); });
    this.level.doors.forEach(function (d) { all.push({ id: d.id, type: 'door', pos: d.pos, label: d.closed ? 'افتح' : 'اقفل', door: d }); });
    if (this.local.down) {
      // can't interact while down
      return null;
    }
    all.forEach(function (o) {
      if (o.taken) return;
      var d = Math.hypot(o.pos.x - L.x, o.pos.z - L.z);
      if (d < bestD) {
        // rough facing check
        var ang = Math.atan2(o.pos.x - L.x, o.pos.z - L.z);
        var diff = Math.abs(angDiff(ang, L.ry + Math.PI));
        if (diff < 1.4) { bestD = d; best = o; }
      }
    });
    // revive partner
    if (this.role !== 'solo' && this.remote.down) {
      var dr = Math.hypot(this.remote.x - L.x, this.remote.z - L.z);
      if (dr < 2.0) best = { id: 'revive', type: 'revive', label: 'ارفع صاحبك', pos: { x: this.remote.x, z: this.remote.z } };
    }
    return best;
  };

  Game.prototype.interact = function () {
    var o = this.nearestInteractable();
    if (!o) return;
    var L = this.local;
    if (o.type === 'unhide') {
      L.hiding = null; L.hide = false; L.x = o.pos.x + 0.9; L.z = o.pos.z;
      this.audio.door(0);
      return;
    }
    if (o.type === 'clueA') { this.seeDigits('A'); return; }
    if (o.type === 'clueB') { this.seeDigits('B'); return; }
    if (o.type === 'lever') { this.pullLever(o); return; }
    if (o.type === 'item') {
      if (this.obj.carry) { this.ui.toast('ماسك حاجة بالفعل — ركّبها في المولّد الأول'); return; }
      this.audio.pickup();
      if (this.role === 'guest') { this.net.send({ t: 'act', k: 'pickup', id: o.id }); }
      else { this.hostPickup(this.myId, o.id); }
      return;
    }
    if (o.type === 'device') {
      if (!this.obj.codeOk) { this.openKeypad(); return; }
      if (!this.obj.carry) { this.ui.toast('محتاج ' + this.level.palette.itemName + ' الأول'); return; }
      if (this.role === 'guest') { this.net.send({ t: 'act', k: 'insert' }); }
      else { this.hostInsert(this.myId); }
      return;
    }
    if (o.type === 'locker') {
      L.hiding = o; L.hide = true; L.x = o.pos.x; L.z = o.pos.z;
      this.audio.door(0);
      this.ui.toast('مستخبي — متتكلمش');
      return;
    }
    if (o.type === 'door') {
      o.door.closed = !o.door.closed;
      o.door.mesh.rotation.y = o.door.closed ? Math.PI / 2 : 0;
      this.audio.door(0);
      if (this.role === 'guest') this.net.send({ t: 'act', k: 'door', id: o.id });
      return;
    }
    if (o.type === 'revive') {
      if (this.role === 'guest') this.net.send({ t: 'act', k: 'revive' });
      else this.hostRevive(this.otherId);
      return;
    }
    if (o.type === 'exit') {
      if (!this.obj.exitOpen) { this.ui.toast('البوابة مقفولة — شغّل المولّد الأول'); return; }
      if (this.role === 'guest') this.net.send({ t: 'act', k: 'exit' });
      else this.hostTryExit();
      return;
    }
  };

  /* ---------------- co-op puzzle ---------------- */
  Game.prototype.seeDigits = function (which) {
    var mine = this.charDef && this.charDef.id;
    var partnerRunner = this.role !== 'solo' && this.remoteChar === 'runner';
    if (which === 'A') {
      if (mine !== 'runner') { this.ui.toast('الفتحة دي ضيقة — لازم الهربان يزحف جوّا'); return; }
      this._digits.A = this.codeA;
      this.ui.toast('أول رقمين: ' + this.codeA.split('').join(' '));
    } else {
      if (mine === 'runner' && partnerRunner) { this.ui.toast('مش شايف حاجة في الضلمة — خلي اللي معاه الكشاف يقراها'); return; }
      this._digits.B = this.codeB;
      this.ui.toast('آخر رقمين: ' + this.codeB.split('').join(' '));
    }
    this.showDigits();
  };

  Game.prototype.showDigits = function () {
    var d = this._digits || {};
    var el = document.getElementById('codeLine');
    if (!el) {
      el = document.createElement('div');
      el.id = 'codeLine';
      el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:92px;z-index:40;font:600 13px/1.4 ui-monospace,monospace;color:#9fe8ff;background:rgba(0,0,0,.62);padding:4px 10px;border-radius:6px;pointer-events:none;letter-spacing:3px;display:none';
      document.body.appendChild(el);
    }
    if (!d.A && !d.B) { el.style.display = 'none'; return; }
    var half = function (v) { return v ? v.split('').join(' ') : '_ _'; };
    el.textContent = 'الكود ' + half(d.A) + '  ' + half(d.B);
    el.style.display = 'block';
  };

  Game.prototype.openKeypad = function () {
    var self = this;
    if (this._kp) { this._kp.style.display = 'flex'; this._kpEntry = ''; this._kpVal.textContent = '_ _ _ _'; return; }
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.75)';
    var box = document.createElement('div');
    box.style.cssText = 'position:relative;background:#10161b;border:1px solid #2c3a44;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;align-items:center';
    var title = document.createElement('div');
    title.textContent = 'كود المولّد';
    title.style.cssText = 'color:#cfd8de;font-size:13px';
    var val = document.createElement('div');
    val.style.cssText = 'font:700 24px/1 ui-monospace,monospace;letter-spacing:12px;color:#9fe8ff;padding:2px 0 4px';
    val.textContent = '_ _ _ _';
    var grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,60px);gap:7px;direction:ltr';
    var mk = function (t) {
      var b = document.createElement('button');
      b.textContent = t;
      b.style.cssText = 'height:46px;border-radius:11px;border:1px solid #33424d;background:#1b242b;color:#e7eef3;font-size:19px;font-weight:700';
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); self.kpPress(t); });
      return b;
    };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].forEach(function (t) { grid.appendChild(mk(t)); });
    var close = document.createElement('button');
    close.textContent = '×';
    close.style.cssText = 'position:absolute;top:8px;right:12px;background:none;border:0;color:#8d9aa4;font-size:22px';
    close.addEventListener('click', function (e) { e.preventDefault(); self.closeKeypad(); });
    box.appendChild(close); box.appendChild(title); box.appendChild(val); box.appendChild(grid);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    this._kp = wrap; this._kpVal = val; this._kpEntry = '';
  };

  Game.prototype.closeKeypad = function () { if (this._kp) this._kp.style.display = 'none'; };

  Game.prototype.kpPress = function (t) {
    if (t === 'C') { this._kpEntry = ''; }
    else if (t === 'OK') { this.submitCode(); return; }
    else if (this._kpEntry.length < 4) { this._kpEntry += t; }
    var pad = this._kpEntry.split('').join(' ');
    for (var i = this._kpEntry.length; i < 4; i++) pad += ' _';
    this._kpVal.textContent = pad;
    if (this._kpEntry.length === 4) this.submitCode();
  };

  Game.prototype.submitCode = function () {
    var code = this._kpEntry || '';
    if (code === this.code) {
      if (this.role === 'guest') this.net.send({ t: 'act', k: 'code' });
      else this.hostCode();
      this.closeKeypad();
      this.ui.toast('المولّد اتفتح — هات الفيوزات');
    } else {
      this._kpEntry = '';
      this._kpVal.textContent = '_ _ _ _';
      this.ui.toast('الكود غلط');
    }
  };

  Game.prototype.hostCode = function () {
    if (this.obj.codeOk) return;
    this.obj.codeOk = true;
    this.pushEvent({ k: 'code' });
    this.ui.toast('المولّد اتفتح');
  };

  Game.prototype.pullLever = function (o) {
    o.held = !o.held;
    if (o.handle) o.handle.rotation.x = o.held ? -0.7 : 0;
    if (o.knob) o.knob.material.color.setHex(o.held ? 0x39ff88 : 0xff3a2a);
    this.audio.door(0);
    this.ui.toast(o.held ? 'ماسك الرافعة — استنى صاحبك يمسك التانية' : 'سيبت الرافعة');
    if (this.role === 'guest') this.net.send({ t: 'act', k: 'lever', id: o.idx, on: o.held });
    else this.hostLever(o.idx, o.held);
  };

  Game.prototype.hostLever = function (idx, on) {
    if (!this._levers) this._levers = { 1: false, 2: false };
    this._levers[idx] = !!on;
    if (this._levers[1] && this._levers[2] && this.level.gate && !this.level.gate.open) {
      this.level.gate.open = true;
      this.level.gate.mesh.visible = false;
      this.obj.gateOpen = true;
      this.pushEvent({ k: 'gate' });
      this.audio.door(0);
      this.ui.toast('البوابة فتحت — ده طريق البوابة');
    }
  };

  /* ---------------- host authority ---------------- */
  Game.prototype.hostPickup = function (who, id) {
    var it = this.level.interactables.filter(function (o) { return o.id === id; })[0];
    if (!it || it.taken) return;
    var ent = who === this.myId ? this.local : this.remote;
    if (Math.hypot(it.pos.x - ent.x, it.pos.z - ent.z) > 3.0) return;
    it.taken = true; it.mesh.visible = false; it.halo.visible = false;
    this.obj.collected++;
    if (who === this.myId) this.obj.carry = 'relic';
    this.pushEvent({ k: 'item', by: who });
    if (who === this.myId && Math.random() < 0.4) setTimeout(this.faceLunge.bind(this, 1), 260);
    this.ui.setObjective(this.obj.collected, this.obj.total, this.level.palette.itemName);
  };

  Game.prototype.hostInsert = function (who) {
    var ent = who === this.myId ? this.local : this.remote;
    var dev = this.level.interactables.filter(function (o) { return o.id === 'device'; })[0];
    if (Math.hypot(dev.pos.x - ent.x, dev.pos.z - ent.z) > 3.0) return;
    if (who === this.myId && !this.obj.carry) return;
    if (this.obj.inserted >= this.obj.collected) return;
    this.obj.inserted++;
    if (who === this.myId) this.obj.carry = null;
    this.pushEvent({ k: 'insert' });
    this.ui.setObjective(this.obj.inserted, this.obj.total, this.level.palette.itemName);
    if (this.obj.inserted >= this.obj.total) {
      this.obj.powered = true;
      this.obj.exitOpen = true;
      this.pushEvent({ k: 'power' });
      this.ui.setObjective(this.obj.total, this.obj.total, this.level.palette.itemName);
      var exitObj = this.level.interactables.filter(function (o) { return o.id === 'exit'; })[0];
      if (exitObj && exitObj.lamp) exitObj.lamp.color.setHex(0x39ff88);
    }
  };

  Game.prototype.hostRevive = function (who) {
    // 'who' = id of the downed player being revived
    if (who === this.myId) {
      this.local.down = false; this.local.hp = 1;
      this.pushEvent({ k: 'revived', who: this.myId });
      this.ui.setDown(false);
    } else {
      this.remote.down = false;
      this.pushEvent({ k: 'revived', who: who });
    }
  };

  Game.prototype.hostTryExit = function () {
    var exitObj = this.level.interactables.filter(function (o) { return o.id === 'exit'; })[0];
    var near = function (e) { return Math.hypot(exitObj.pos.x - e.x, exitObj.pos.z - e.z) < 3.2; };
    if (!this.obj.exitOpen) return;
    if (this.role === 'solo') { this.pushEvent({ k: 'win' }); return; }
    if (near(this.local) && near(this.remote) && !this.local.down && !this.remote.down) {
      this.pushEvent({ k: 'win' });
    } else {
      this.ui.toast('لازم الاتنين يقفوا عند البوابة مع بعض');
    }
  };

  /* ---------------- net sync ---------------- */
  Game.prototype.sendState = function () {
    var p = {
      host: { x: +this.local.x.toFixed(2), z: +this.local.z.toFixed(2), ry: +this.local.ry.toFixed(2), c: this.local.crouch ? 1 : 0, f: this.local.flash ? 1 : 0, d: this.local.down ? 1 : 0, hi: this.local.hide ? 1 : 0 },
      guest: { x: +this.remote.x.toFixed(2), z: +this.remote.z.toFixed(2), ry: +this.remote.ry.toFixed(2), c: this.remote.crouch ? 1 : 0, f: this.remote.flash ? 1 : 0, d: this.remote.down ? 1 : 0, hi: this.remote.hide ? 1 : 0 }
    };
    var gh = this.ghosts.map(function (g) { return { i: g.id, x: +g.x.toFixed(2), z: +g.z.toFixed(2), s: g.state }; });
    var taken = [];
    this.level.interactables.forEach(function (o) { if (o.type === 'item' && o.taken) taken.push(o.id); });
    var doors = [];
    this.level.doors.forEach(function (d) { if (d.closed) doors.push(d.id); });
    this.net.send({
      t: 'state', p: p, gh: gh, taken: taken, doors: doors, ts: Date.now(),
      o: { c: this.obj.collected, i: this.obj.inserted, t: this.obj.total, p: this.obj.powered, e: this.obj.exitOpen, k: this.obj.codeOk, g: this.obj.gateOpen },
      ev: this.events
    });
    this.events = [];
  };

  Game.prototype.applyState = function (m) {
    var self = this;
    var host = m.p.host, guest = m.p.guest;
    // host is the other player for a guest
    this.remote.x = host.x; this.remote.z = host.z; this.remote.ry = host.ry;
    this.remote.crouch = !!host.c; this.remote.flash = !!host.f; this.remote.down = !!host.d; this.remote.hide = !!host.hi;
    this.remote.moving = (this._lastRx !== undefined) && (Math.hypot(host.x - this._lastRx, host.z - this._lastRz) > 0.02);
    this._lastRx = host.x; this._lastRz = host.z;
    // reconcile own position if the host disagrees badly
    if (Math.hypot(guest.x - this.local.x, guest.z - this.local.z) > 1.6 && !this.local.down) {
      this.local.x = guest.x; this.local.z = guest.z;
    }
    this.remote.down = !!host.d;
    this.obj.collected = m.o.c; this.obj.inserted = m.o.i; this.obj.total = m.o.t;
    this.obj.powered = m.o.p; this.obj.exitOpen = m.o.e;
    this.obj.codeOk = !!m.o.k;
    if (m.o.g && this.level.gate && !this.level.gate.open) {
      this.level.gate.open = true; this.level.gate.mesh.visible = false; this.obj.gateOpen = true;
      this.ui.toast('البوابة فتحت — ده طريق البوابة');
    }
    this.ui.setObjective(m.o.i, m.o.t, this.level.palette.itemName);
    (m.gh || []).forEach(function (gs) {
      var gh = self.ghosts.filter(function (x) { return x.id === gs.i; })[0];
      if (!gh) return;
      gh.px = gh.x; gh.pz = gh.z;
      gh.x = gs.x; gh.z = gs.z; gh.state = gs.s;
    });
    (m.taken || []).forEach(function (id) {
      self.level.interactables.forEach(function (o) {
        if (o.id === id && !o.taken) { o.taken = true; o.mesh.visible = false; o.halo.visible = false; }
      });
    });
    (m.doors || []).forEach(function (id) {
      self.level.doors.forEach(function (d) {
        if (d.id === id && !d.closed) { d.closed = true; d.mesh.rotation.y = Math.PI / 2; }
      });
    });
    (m.ev || []).forEach(function (ev) { self.handleEvent(ev); });
    if (m.o.e) {
      var ex = this.level.interactables.filter(function (o) { return o.id === 'exit'; })[0];
      if (ex && ex.lamp) ex.lamp.color.setHex(0x39ff88);
    }
  };

  Game.prototype.handleMsg = function (m) {
    var self = this;
    if (m.t === 'input' && this.role === 'host') {
      this.remote.x = m.x; this.remote.z = m.z; this.remote.ry = m.ry;
      this.remote.crouch = !!m.c; this.remote.flash = !!m.f; this.remote.hide = !!m.hi; this.remote.down = !!m.d;
      return;
    }
    if (m.t === 'state' && this.role === 'guest') { this.applyState(m); return; }
    if (m.t === 'act' && this.role === 'host') {
      if (m.k === 'pickup') this.hostPickup(this.otherId, m.id);
      else if (m.k === 'insert') this.hostInsert(this.otherId);
      else if (m.k === 'revive') this.hostRevive(this.otherId);
      else if (m.k === 'exit') this.hostTryExit();
      else if (m.k === 'code') this.hostCode();
      else if (m.k === 'lever') this.hostLever(m.id, m.on);
      else if (m.k === 'door') {
        var d = this.level.doors.filter(function (x) { return x.id === m.id; })[0];
        if (d) { d.closed = !d.closed; d.mesh.rotation.y = d.closed ? Math.PI / 2 : 0; this.audio.door(0); }
      }
      return;
    }
    if (m.t === 'noise' && this.role === 'host') {
      var self2 = this;
      this.ghosts.forEach(function (gh) {
        if (gh.state === 'hunt') return;
        if (Math.hypot(gh.x - m.x, gh.z - m.z) < 15) {
          gh.state = 'alert'; gh.timer = 0; gh.path = self2.findPath(gh.x, gh.z, m.x, m.z);
        }
      });
      return;
    }
    if (m.t === 'chat') {
      this.ui.addChat(m.from || 'صاحبك', m.text);
      if (this.role === 'host') this.net.send({ t: 'chat', from: m.from || this.remoteName, text: m.text });
      return;
    }
    if (m.t === 'mic') { this.ui.setRemoteMic(!!m.on); return; }
    if (m.t === 'hello') {
      this.remoteName = m.name || 'صاحبك';
      this.remoteChar = m.char || 'doctor';
      this.ui.setPlayers(this.playerName, this.remoteName, true);
      if (this.remoteMesh) {
        this.scene.remove(this.remoteMesh);
        var rc = CHARS.filter(function (c) { return c.id === self.remoteChar; })[0] || CHARS[1];
        this.remoteMesh = World.Characters.spawn({ body: rc.body || 'm', tint: rc.tint || 0xffffff, gear: rc.id });
        this.scene.add(this.remoteMesh);
      }
      return;
    }
  };

  /* ---------------- main update ---------------- */
  Game.prototype.update = function (dt) {
    if (this.state !== 'playing') return;
    this.clock += dt;
    this.updateLocal(dt);

    if (this.role === 'host' || this.role === 'solo') this.updateGhosts(dt);

    // character animation
    var self = this;
    if (this.remoteMesh && this.remoteMesh.userData.mixer) {
      var st = this.remote.down ? 'idle' : (this.remote.moving ? 'run' : 'idle');
      World.Characters.setState(this.remoteMesh, st, this.remote.down ? 0.35 : 1);
      this.remoteMesh.userData.mixer.update(dt);
    }

    // ghost visuals
    var self2 = this;
    this.ghosts.forEach(function (gh) {
      var vis = true;
      var d = Math.hypot(gh.x - self.local.x, gh.z - self.local.z);
      // fade with distance / state: idle ghosts barely visible
      var mat = gh.mesh.userData.ghostMat;
      if (mat) {
        var targetOp = gh.state === 'hunt' ? 0.85 : (d < 14 ? 0.55 : 0.22);
        mat.opacity = lerp(mat.opacity, targetOp, dt * 3);
      }
      gh.mesh.visible = d < 34;
      gh.mesh.position.x = gh.x; gh.mesh.position.z = gh.z;
      gh.mesh.rotation.y = gh.facing || 0;
      gh.mesh.position.y = Math.sin(self.clock * 1.4 + gh.x) * 0.07;
      if (gh.mesh.userData.mixer) {
        var spd = gh.state === 'hunt' ? 1.25 : 0.75;
        if (gh.kind === 'flayed') spd *= 0.55;
        if (gh.kind === 'zombie') spd *= 0.5;
        var moving = gh.state === 'hunt';
        World.Characters.setState(gh.mesh, moving ? 'run' : 'walk', spd * (moving ? 1 : 0.6));
        gh.mesh.userData.mixer.update(dt);
      }
      if (gh.mesh.userData.limbs) {
        var L2 = gh.mesh.userData.limbs;
        var rate = gh.state === 'hunt' ? (gh.kind === 'neighbour' ? 13 : gh.kind === 'flayed' ? 3.2 : gh.kind === 'zombie' ? 2.2 : 8) : 3;
        var sw = Math.sin(self.clock * rate + gh.phase) * (gh.kind === 'flayed' ? 0.35 : 0.55);
        L2.lLeg.rotation.x = sw; L2.rLeg.rotation.x = -sw * (gh.kind === 'flayed' ? 0.25 : 1);
        if (gh.kind === 'zombie') { L2.lArm.rotation.x = -1.45 + Math.sin(self.clock * 2) * 0.08; L2.rArm.rotation.x = -1.45 - Math.sin(self.clock * 2) * 0.08; }
        else { L2.lArm.rotation.x = -sw * 0.8; L2.rArm.rotation.x = sw * 0.8; }
        if (gh.kind === 'flayed') gh.mesh.rotation.z = 0.12 + Math.sin(self.clock * 2.2) * 0.06;
      }
      if (gh.mesh.userData.arms) {
        var swing = Math.sin(self.clock * (gh.state === 'hunt' ? 9 : 3)) * 0.3;
        gh.mesh.userData.arms[0].rotation.x = -0.9 + swing;
        gh.mesh.userData.arms[1].rotation.x = -0.9 - swing;
      }
      if (gh.state === 'hunt' && d < 18 && Math.random() < dt * 0.6) {
        self.audio.breath(self.panFor(gh.x, gh.z), 0.05);
      }
    });

    // remote player visuals
    if (this.remoteMesh && this.role !== 'solo') {
      this.remoteMesh.visible = !this.remote.hide;
      this.remoteMesh.position.set(this.remote.x, this.remote.down ? 0.35 : 0, this.remote.z);
      this.remoteMesh.rotation.y = this.remote.ry + Math.PI;
      if (this.remote.down) this.remoteMesh.rotation.z = 1.2;
      else this.remoteMesh.rotation.z = 0;
      var limbs = this.remoteMesh.userData.limbs;
      if (limbs && this.remote.moving) {
        var t = this.clock * 8;
        limbs.lLeg.rotation.x = Math.sin(t) * 0.5; limbs.rLeg.rotation.x = -Math.sin(t) * 0.5;
        limbs.lArm.rotation.x = -Math.sin(t) * 0.4; limbs.rArm.rotation.x = Math.sin(t) * 0.4;
      }
    }

    // lamps flicker
    this.level.lamps.forEach(function (l) {
      if (l.flicker) {
        var f = 0.75 + 0.25 * Math.sin(self.clock * 3 + l.phase) + (Math.random() < 0.01 ? -0.6 : 0);
        l.light.intensity = Math.max(0.15, l.base * f);
      }
    });

    this.updateHead(dt);
    this.updateScares(dt);
    this.shakeCamera(dt);

    // prompt
    var o = this.nearestInteractable();
    this.promptTarget = o;
    this.ui.setPrompt(o ? o.label : '');

    // HUD
    this.ui.setBars(this.local.sanity, this.local.battery, this.local.hp);
    this.ui.setFear(this.fear);
    this.ui.setCarry(!!this.obj.carry);

    // network
    if (this.role === 'host' && this.net && this.net.connected) {
      if (this.clock - this.lastState > 0.1) { this.lastState = this.clock; this.sendState(); }
    }
    if (this.role === 'guest' && this.net && this.net.connected) {
      if (this.clock - this.lastInput > 0.07) {
        this.lastInput = this.clock;
        this.net.send({
          t: 'input', x: +this.local.x.toFixed(2), z: +this.local.z.toFixed(2), ry: +this.local.ry.toFixed(2),
          c: this.local.crouch ? 1 : 0, f: this.local.flash ? 1 : 0, hi: this.local.hide ? 1 : 0, d: this.local.down ? 1 : 0
        });
        if (this.noiseTimer > 0) { this.net.send({ t: 'noise', x: +this.local.x.toFixed(2), z: +this.local.z.toFixed(2) }); }
      }
    }

    // win/lose checks on host
    if (this.role === 'host' || this.role === 'solo') {
      var allDown = this.local.down && (this.role === 'solo' || this.remote.down);
      if (allDown && this.state === 'playing') {
        this.pushEvent({ k: 'lose' });
      }
    }
  };

  Game.prototype.panFor = function (x, z) {
    var L = this.local;
    var ang = Math.atan2(x - L.x, z - L.z);
    var rel = angDiff(ang, L.ry + Math.PI);
    return clamp(Math.sin(rel), -1, 1);
  };

  root.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);
