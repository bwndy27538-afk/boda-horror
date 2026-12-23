/* app.js — bootstrap, screens, lobby, input, HUD */
(function (root) {
  'use strict';
  var THREE = root.THREE;
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    name: '', char: 'lamp', map: 'asylum', role: null,
    settings: { sens: 1.0, vol: 90, quality: 1 }
  };

  try {
    var saved = JSON.parse(localStorage.getItem('boda_horror') || '{}');
    if (saved.name) state.name = saved.name;
    if (saved.char) state.char = saved.char;
    if (saved.settings) state.settings = Object.assign(state.settings, saved.settings);
  } catch (e) { }
  function savePrefs() {
    try { localStorage.setItem('boda_horror', JSON.stringify({ name: state.name, char: state.char, settings: state.settings })); } catch (e) { }
  }

  /* ---------------- renderer ---------------- */
  var canvas = $('gl');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x05070a, 1);

  var camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 70);

  var audio = new HorrorAudio();
  var net = new Net();
  var game = null;
  var lastT = 0;
  var errors = [];
  window.addEventListener('error', function (e) { errors.push(String(e.message)); });

  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });

  /* ---------------- screens ---------------- */
  function show(id) {
    ['scr-menu', 'scr-name', 'scr-lobby', 'scr-room', 'scr-join', 'scr-settings', 'scr-end'].forEach(function (s) {
      $(s).classList.toggle('on', s === id);
    });
  }
  function hud(on) { $('hud').classList.toggle('on', !!on); }

  /* ---------------- UI object handed to the game ---------------- */
  var lastPrompt = '';
  var ui = {
    showHud: function () { hud(true); show(''); },
    hideHud: function () { hud(false); },
    setObjective: function (n, total, itemName) {
      $('objective').textContent = (itemName || 'حاجة') + ': ' + n + ' / ' + total;
      $('objSub').textContent = n >= total ? 'المولّد شغال — اهربوا من البوابة' : 'لاقي ' + (total - n) + ' كمان وركّبهم في المولّد';
    },
    setPlayers: function (me, other, online) {
      $('lobbyMe').textContent = me || '';
      if (online && other) $('remoteMic').textContent = 'مايك ' + other + ': مقفول';
    },
    setPrompt: function (txt) {
      if (txt === lastPrompt) return;
      lastPrompt = txt;
      var el = $('prompt');
      if (txt) { el.textContent = txt; el.classList.add('on'); }
      else el.classList.remove('on');
    },
    setBars: function (san, bat, hp) {
      $('sanityFill').style.width = Math.max(0, Math.min(100, san)) + '%';
      $('batteryFill').style.width = Math.max(0, Math.min(100, bat)) + '%';
      $('hearts').textContent = hp > 1 ? '♥♥' : '♥';
    },
    setFear: function (f) { $('fear').style.opacity = (f * 0.85).toFixed(2); },
    setCarry: function (has) {
      if (has && !this._carry) { this.toast('ماسك حاجة — ودّيها المولّد'); }
      this._carry = has;
    },
    flashFear: function () {
      var el = $('fear'); el.style.opacity = '1';
      setTimeout(function () { el.style.opacity = '0'; }, 500);
    },
    hitFlash: function () {
      var el = $('hitFlash'); el.style.opacity = '1';
      setTimeout(function () { el.style.opacity = '0'; }, 420);
    },
    setDown: function (d) { $('downOv').classList.toggle('on', !!d); },
    setRemoteMic: function (on) {
      $('remoteMic').textContent = 'مايك صاحبك: ' + (on ? 'شغال' : 'مقفول');
      $('remoteMic').style.color = on ? '#31d68a' : '#7f8d97';
    },
    toast: function (txt) {
      var el = $('toast'); el.textContent = txt; el.classList.add('on');
      clearTimeout(this._t); this._t = setTimeout(function () { el.classList.remove('on'); }, 2600);
    },
    addChat: function (from, text) {
      var log = $('chatLog');
      var d = document.createElement('div');
      d.className = 'msg';
      var b = document.createElement('b'); b.textContent = (from || '؟') + ': ';
      d.appendChild(b); d.appendChild(document.createTextNode(text));
      log.appendChild(d);
      while (log.children.length > 6) log.removeChild(log.firstChild);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 14000);
    },
    showEnd: function (win) {
      hud(false);
      show('scr-end');
      $('endTitle').textContent = win ? 'خرجتوا!' : 'خلصتوا';
      $('endSub').textContent = win ? 'نجيتوا من المكان ده... المرة الجاية أصعب.' : 'العفريت خدكم. جرّبوا تاني.';
      if (document.exitPointerLock) document.exitPointerLock();
    }
  };

  /* ---------------- characters ---------------- */
  var charList = $('charList');
  Game.CHARS.forEach(function (c) {
    var d = document.createElement('div');
    d.className = 'char' + (c.id === state.char ? ' sel' : '');
    d.dataset.id = c.id;
    var ava = document.createElement('div');
    ava.className = 'ava';
    ava.style.background = '#' + c.cloth.toString(16).padStart(6, '0');
    ava.style.borderColor = '#' + c.accent.toString(16).padStart(6, '0');
    var b = document.createElement('b'); b.textContent = c.name;
    var s = document.createElement('span'); s.textContent = c.desc;
    d.appendChild(ava); d.appendChild(b); d.appendChild(s);
    d.onclick = function () {
      state.char = c.id; savePrefs(); audio.ui(); setPreviewChar(c.id);
      Array.prototype.forEach.call(charList.children, function (x) { x.classList.toggle('sel', x.dataset.id === c.id); });
    };
    charList.appendChild(d);
  });

  /* ---------------- maps list ---------------- */
  var mapList = $('mapList');
  Maps.MAPS.forEach(function (m) {
    var d = document.createElement('div');
    d.className = 'map' + (m.id === state.map ? ' sel' : '');
    d.dataset.id = m.id;
    var b = document.createElement('b'); b.textContent = m.name;
    var s = document.createElement('span'); s.textContent = m.sub;
    d.appendChild(b); d.appendChild(s);
    d.onclick = function () {
      if (state.role === 'guest') return;
      state.map = m.id; audio.ui();
      Array.prototype.forEach.call(mapList.children, function (x) { x.classList.toggle('sel', x.dataset.id === m.id); });
    };
    mapList.appendChild(d);
  });


  /* ---------------- 3D character preview ---------------- */
  var CHAR_GEAR = {
    lamp: { body: 'm', tint: 0xbcd2e8, cloth: 0x2f5d7c, accent: 0xffc94d, skin: 0xd9b79a, coat: true, hat: true },
    doctor: { body: 'm', tint: 0xf0f4f2, cloth: 0xd8dfe2, accent: 0x8b1a1a, skin: 0xd2ab8c, mask: true },
    runner: { body: 'm', tint: 0xb9e08a, cloth: 0x2b3b2b, accent: 0x8fd14f, skin: 0xc79a72, hood: true },
    guard: { body: 'm', tint: 0xc9bcff, cloth: 0x3a2f4a, accent: 0xb0a4ff, skin: 0xa9784f, vest: true, helmetLamp: true }
  };
  var preview = { renderer: null, scene: null, cam: null, model: null, on: false, t: 0 };

  function initPreview() {
    if (preview.renderer) return;
    var cv = document.getElementById('charPreview');
    if (!cv || !window.THREE) return;
    preview.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    preview.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    preview.renderer.setSize(150, 150, false);
    preview.scene = new THREE.Scene();
    preview.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    preview.cam.position.set(0.4, 1.25, 3.0);
    preview.cam.lookAt(0, 0.95, 0);
    preview.scene.add(new THREE.AmbientLight(0x9fb4c6, 4.2));
    var key = new THREE.DirectionalLight(0xffe6c0, 9); key.position.set(1.6, 2.4, 2.2); preview.scene.add(key);
    var rim = new THREE.DirectionalLight(0x7fb4ff, 7); rim.position.set(-2.2, 1.6, -2.6); preview.scene.add(rim);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshBasicMaterial({ color: 0x0d1418 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.01; preview.scene.add(disc);
    setPreviewChar(state.char);
    preview.on = true;
    animatePreview();
  }

  function setPreviewChar(id) {
    if (!preview.scene) return;
    if (preview.model) preview.scene.remove(preview.model);
    var g = CHAR_GEAR[id] || CHAR_GEAR.lamp;
    preview.model = World.Characters.spawn({ body: g.body || 'm', tint: g.tint || 0xffffff, gear: id });
    preview.model.rotation.y = Math.PI;
    preview.scene.add(preview.model);
    var dist = 4.35;
    preview.cam.position.set(0.42, 1.12, dist);
    preview.cam.lookAt(0, 0.92, 0);
    preview.cam.updateProjectionMatrix();
  }

  var previewLast = 0;
  function animatePreview(ts) {
    if (!preview.on) return;
    requestAnimationFrame(animatePreview);
    var now = (ts || 0) / 1000;
    var dt = previewLast ? Math.min(0.05, now - previewLast) : 0.016;
    previewLast = now;
    preview.t += 0.012;
    if (preview.model) {
      preview.model.rotation.y = Math.PI + Math.sin(preview.t) * 0.75;
      if (preview.model.userData.mixer) preview.model.userData.mixer.update(dt);
    }
    preview.renderer.render(preview.scene, preview.cam);
  }

  /* ---------------- nav ---------------- */
  $('btnPlay').onclick = function () { audio.resume(); audio.ui(); $('nameInput').value = state.name || ''; show('scr-name'); initPreview(); };
  $('btnSolo').onclick = function () { audio.resume(); $('nameInput').value = state.name || ''; show('scr-name'); initPreview(); state.pendingSolo = true; };
  $('btnSettings').onclick = function () { openSettings(); };
  $('btnNameBack').onclick = function () { show('scr-menu'); };
  $('btnNameNext').onclick = function () {
    var v = ($('nameInput').value || '').trim().slice(0, 14);
    if (!v) { ui.toast('اكتب اسمك الأول'); return; }
    state.name = v; savePrefs();
    if (state.pendingSolo) { state.pendingSolo = false; startSolo(); return; }
    $('lobbyMe').textContent = v;
    show('scr-lobby');
  };
  $('btnLobbyBack').onclick = function () { show('scr-name'); };
  $('btnCreate').onclick = function () {
    audio.resume();
    ui.toast('بجهّز الغرفة...');
    net.myName = state.name;
    net.host(state.name, function (err, code) {
      if (err) { ui.toast('مش قادر أعمل غرفة دلوقتي، جرّب تاني'); return; }
      state.role = 'host';
      $('roomCode').textContent = code;
      $('roomRole').textContent = 'انت اللي عملت الغرفة';
      $('btnStart').disabled = true;
      $('roomStatus').textContent = 'مستنيين صاحبك يدخل بالكود...';
      renderPlayers();
      show('scr-room');
    });
  };
  $('btnJoinMode').onclick = function () { show('scr-join'); $('joinStatus').textContent = ''; };
  $('btnJoinBack').onclick = function () { show('scr-lobby'); };
  var guestEntered = false;
  function enterRoomAsGuest(code) {
    if (guestEntered) return;
    guestEntered = true;
    state.role = 'guest';
    $('joinStatus').textContent = 'دخلت!';
    $('roomCode').textContent = code;
    $('roomRole').textContent = 'انت داخل غرفة';
    $('btnStart').disabled = true;
    $('btnStart').style.display = 'none';
    $('mapLbl').style.display = 'none';
    $('mapList').style.display = 'none';
    $('roomStatus').textContent = 'مستني اللي عمل الغرفة يبدأ';
    renderPlayers();
    show('scr-room');
    net.send({ t: 'hello', name: state.name, char: state.char });
  }
  $('btnJoinGo').onclick = function () {
    var code = ($('codeInput').value || '').toUpperCase().trim();
    if (code.length < 4) { $('joinStatus').textContent = 'الكود ناقص'; return; }
    audio.resume();
    guestEntered = false;
    $('joinStatus').textContent = 'بدور على الغرفة...';
    $('btnJoinGo').disabled = true;
    net.myName = state.name;
    net.join(code, function (err) {
      $('btnJoinGo').disabled = false;
      if (err && !net.connected) { $('joinStatus').textContent = 'مفيش غرفة بالكود ده — اتأكد منه'; return; }
      enterRoomAsGuest(code);
    });
    // safety net: the transport can report a late or duplicate open; watch the flag
    var poll = setInterval(function () {
      if (net.connected) { clearInterval(poll); enterRoomAsGuest(code); }
    }, 400);
    setTimeout(function () { clearInterval(poll); }, 25000);
  };
  $('btnCopyCode').onclick = function () {
    var code = $('roomCode').textContent;
    try { navigator.clipboard.writeText(code); ui.toast('اتنسخ'); } catch (e) { ui.toast(code); }
  };
  $('btnShareCode').onclick = function () {
    var code = $('roomCode').textContent;
    var txt = 'ادخل لعبة الرعب: كود الغرفة ' + code + '\n' + location.href;
    if (navigator.share) navigator.share({ text: txt }).catch(function () { });
    else { try { navigator.clipboard.writeText(txt); ui.toast('اتنسخ — ابعته لصاحبك'); } catch (e) { ui.toast(txt); } }
  };
  $('btnRoomLeave').onclick = function () {
    net.destroy();
    net = new Net(); wireNet();
    show('scr-lobby');
  };
  $('btnStart').onclick = function () {
    var seed = Math.floor(Math.random() * 1e6);
    net.send({ t: 'start', map: state.map, seed: seed, name: state.name, char: state.char });
    beginMatch(state.map, seed, 'host');
  };

  function renderPlayers() {
    var el = $('roomPlayers');
    el.innerHTML = '';
    var me = document.createElement('div');
    me.className = 'pl';
    me.innerHTML = '<span><span class="dot"></span>' + (state.name || 'انا') + '</span><span class="badge">' + (state.role === 'host' ? 'صاحب الغرفة' : 'ضيف') + '</span>';
    el.appendChild(me);
    if (net.connected && net.otherName) {
      var o = document.createElement('div');
      o.className = 'pl';
      o.innerHTML = '<span><span class="dot"></span>' + net.otherName + '</span><span class="badge">' + (state.role === 'host' ? 'ضيف' : 'صاحب الغرفة') + '</span>';
      el.appendChild(o);
    }
  }

  /* ---------------- settings ---------------- */
  function openSettings() {
    $('sensRange').value = state.settings.sens;
    $('sensVal').textContent = state.settings.sens.toFixed(1);
    $('volRange').value = state.settings.vol;
    $('volVal').textContent = state.settings.vol;
    show('scr-settings');
  }
  $('sensRange').oninput = function () {
    state.settings.sens = parseFloat(this.value); savePrefs();
    $('sensVal').textContent = state.settings.sens.toFixed(1);
    if (game) game.settings.sens = state.settings.sens;
  };
  $('volRange').oninput = function () {
    state.settings.vol = parseInt(this.value, 10); savePrefs();
    $('volVal').textContent = state.settings.vol;
    audio.setMaster(state.settings.vol / 100);
  };
  $('qLow').onclick = function () { setQuality(0); };
  $('qHigh').onclick = function () { setQuality(1); };
  function setQuality(q) {
    state.settings.quality = q; savePrefs();
    renderer.setPixelRatio(q ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
    onResize();
    ui.toast(q ? 'جودة عالية' : 'وضع سريع');
  }
  $('btnSettingsBack').onclick = function () { show('scr-menu'); };

  /* ---------------- match ---------------- */
  function beginMatch(mapId, seed, role) {
    audio.resume();
    audio.setMaster(state.settings.vol / 100);
    if (game) { try { game.state = 'over'; } catch (e) { } }
    game = new Game({ renderer: renderer, camera: camera, audio: audio, net: net, ui: ui });
    game.playerName = state.name;
    game.charId = state.char;
    game.charDef = Game.CHARS.filter(function (c) { return c.id === state.char; })[0] || Game.CHARS[0];
    game.settings.sens = state.settings.sens;
    if (role === 'guest') {
      game.remoteName = net.hostName || 'صاحبك';
      game.remoteChar = net.hostChar || 'doctor';
      game.myId = 'guest'; game.otherId = 'host';
    } else {
      game.remoteName = net.otherName || 'صاحبك';
      game.remoteChar = net.otherChar || 'doctor';
      game.myId = 'host'; game.otherId = 'guest';
    }
    game.startMatch(mapId, seed, role);
    if (role === 'solo') game.remoteMesh.visible = false;

    show('');
    hud(true);
    lastT = performance.now();
    if (!loopRunning) { loopRunning = true; requestAnimationFrame(loop); }
  }

  function startSolo() {
    state.role = 'solo';
    beginMatch('asylum', Math.floor(Math.random() * 1e6), 'solo');
  }

  $('btnEndAgain').onclick = function () {
    if (state.role === 'host' && net.connected) {
      var seed = Math.floor(Math.random() * 1e6);
      net.send({ t: 'start', map: state.map, seed: seed, name: state.name, char: state.char });
      beginMatch(state.map, seed, 'host');
    } else if (state.role === 'solo') { startSolo(); }
    else { show('scr-room'); hud(false); }
  };
  $('btnEndMenu').onclick = function () {
    net.destroy(); net = new Net(); wireNet();
    hud(false); show('scr-menu');
  };

  /* ---------------- net wiring ---------------- */
  function wireNet() {
    net.on('open', function () {
      if (state.role === 'host') {
        $('btnStart').disabled = false;
        $('roomStatus').textContent = 'صاحبك دخل — اختار الخريطة وابدأ';
        renderPlayers();
        ui.toast('صاحبك دخل الغرفة');
        net.send({ t: 'hello', name: state.name, char: state.char });
      }
    });
    net.on('msg', function (m) {
      if (!m || !m.t) return;
      if (m.t === 'hello') {
        net.otherName = m.name || 'صاحبك';
        net.otherChar = m.char;
        if (state.role === 'host') {
          game && (game.remoteName = net.otherName);
          $('roomStatus').textContent = 'صاحبك دخل — اختار الخريطة وابدأ';
          $('btnStart').disabled = false;
          renderPlayers();
        } else {
          net.hostName = m.name; net.hostChar = m.char;
          renderPlayers();
        }
        return;
      }
      if (m.t === 'start') {
        net.hostName = m.name; net.hostChar = m.char;
        state.map = m.map;
        beginMatch(m.map, m.seed, 'guest');
        return;
      }
      if (game) game.handleMsg(m);
    });
    net.on('close', function () {
      ui.toast('صاحبك خرج من اللعبة');
      if (game && game.state === 'playing') { game.state = 'over'; ui.showEnd(false); }
      if (state.role === 'host') { $('btnStart').disabled = true; $('roomStatus').textContent = 'صاحبك خرج — مستنيينه يدخل تاني'; renderPlayers(); }
    });
    net.on('voice', function (stream) {
      net.attachRemoteAudio(stream);
      ui.toast('مايك صاحبك اتوصل');
    });
    net.on('error', function (e) { console.warn('net', e); });
  }
  wireNet();
  net.startPing();

  /* ---------------- loop ---------------- */
  var loopRunning = false;
  // adaptive resolution: hold the frame rate by scaling the drawing buffer, never the CSS size
  var perf = { frames: 0, acc: 0, scale: 1, max: 1, min: 0.55, cooldown: 0, fps: 0 };
  var fpsEl = null;
  if (/[?&]fps=1/.test(location.search)) {
    fpsEl = document.createElement('div');
    fpsEl.style.cssText = 'position:fixed;top:3px;left:50%;transform:translateX(-50%);z-index:99999;font:11px/1.35 ui-monospace,monospace;color:#9fe8b0;background:rgba(0,0,0,.72);padding:2px 7px;border-radius:5px;pointer-events:none;white-space:pre';
    document.body.appendChild(fpsEl);
  }
  function tuneResolution(dt) {
    perf.frames++; perf.acc += dt;
    if (perf.acc < 1.0) return;
    var fps = perf.frames / perf.acc;
    perf.fps = fps;
    perf.frames = 0; perf.acc = 0;
    if (perf.cooldown > 0) { perf.cooldown--; return; }
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (fps < 28 && perf.scale > perf.min) {
      perf.scale = Math.max(perf.min, perf.scale - 0.12);
      renderer.setPixelRatio(dpr * perf.scale);
      onResize(); perf.cooldown = 2;
    } else if (fps > 52 && perf.scale < perf.max) {
      perf.scale = Math.min(perf.max, perf.scale + 0.08);
      renderer.setPixelRatio(dpr * perf.scale);
      onResize(); perf.cooldown = 3;
    }
  }

  function loop(t) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.06, (t - lastT) / 1000) || 0.016;
    lastT = t;
    tuneResolution(dt);
    if (!game) return;
    try {
      game.update(dt);
      if (game.state === 'playing' || game.state === 'over') {
        renderer.render(game.scene || new THREE.Scene(), camera);
      }
    } catch (e) {
      errors.push(String(e && e.stack || e));
      console.error(e);
    }
    if (fpsEl) {
      var info = renderer.info.render;
      fpsEl.textContent = 'fps ' + perf.fps.toFixed(1) + '  scale ' + perf.scale.toFixed(2) +
        '  calls ' + info.calls + '  tris ' + (info.triangles / 1000).toFixed(1) + 'k';
    }
    $('netInfo').textContent = (net.connected ? 'متصل · ' + (net.pingMs || 0) + 'ms' : (net.role === 'host' ? 'غرفة ' + (net.code || '') : ''));
  }

  /* ---------------- input: touch ---------------- */
  var stickActive = false, stickId = null, stickX = 0, stickY = 0;
  var stickZone = $('stickZone'), knob = $('knob'), stick = $('stick');
  function stickStart(e) {
    var p = e.changedTouches ? e.changedTouches[0] : e;
    stickActive = true; stickId = p.identifier;
    stickMove(e);
  }
  function stickMove(e) {
    if (!stickActive) return;
    var p = e.changedTouches ? Array.prototype.filter.call(e.changedTouches, function (t) { return t.identifier === stickId; })[0] : e;
    if (!p) return;
    var r = stick.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = p.clientX - cx, dy = p.clientY - cy;
    var max = r.width / 2 - 12;
    var d = Math.hypot(dx, dy);
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    knob.style.left = (r.width / 2 - 20 + dx) + 'px';
    knob.style.top = (r.height / 2 - 20 + dy) + 'px';
    if (game) { game.input.mx = dx / max; game.input.mz = dy / max; }
    e.preventDefault && e.preventDefault();
  }
  function stickEnd(e) {
    stickActive = false; stickId = null;
    knob.style.left = '32px'; knob.style.top = '32px';
    if (game) { game.input.mx = 0; game.input.mz = 0; }
  }
  stickZone.addEventListener('touchstart', stickStart, { passive: false });
  stickZone.addEventListener('touchmove', stickMove, { passive: false });
  stickZone.addEventListener('touchend', stickEnd);
  stickZone.addEventListener('touchcancel', stickEnd);

  var lookId = null, lookX = 0, lookY = 0;
  var lookZone = $('lookZone');
  lookZone.addEventListener('touchstart', function (e) {
    var p = e.changedTouches[0]; lookId = p.identifier; lookX = p.clientX; lookY = p.clientY;
  }, { passive: true });
  lookZone.addEventListener('touchmove', function (e) {
    var p = Array.prototype.filter.call(e.changedTouches, function (t) { return t.identifier === lookId; })[0];
    if (!p || !game) return;
    var dx = p.clientX - lookX, dy = p.clientY - lookY;
    lookX = p.clientX; lookY = p.clientY;
    game.input.ldx += dx * 1.35;
    game.input.ldy += dy * 1.35;
    e.preventDefault();
  }, { passive: false });
  lookZone.addEventListener('touchend', function () { lookId = null; });

  /* ---------------- input: buttons ---------------- */
  function bindPress(id, down, up) {
    var el = $(id);
    el.addEventListener('touchstart', function (e) { e.preventDefault(); down(); }, { passive: false });
    if (up) el.addEventListener('touchend', function (e) { e.preventDefault(); up(); }, { passive: false });
    el.addEventListener('mousedown', function (e) { e.preventDefault(); down(); });
    if (up) el.addEventListener('mouseup', function (e) { e.preventDefault(); up(); });
  }
  bindPress('btnAction', function () { if (game && game.state === 'playing') game.interact(); });
  bindPress('btnFlash', function () {
    if (!game || game.state !== 'playing') return;
    game.local.flash = !game.local.flash && game.local.battery > 0;
    $('btnFlash').classList.toggle('on', game.local.flash);
    audio.ui();
  });
  bindPress('btnSprint', function () { if (game) { game.input.sprint = true; $('btnSprint').classList.add('on'); } },
    function () { if (game) { game.input.sprint = false; $('btnSprint').classList.remove('on'); } });
  bindPress('btnMic', function () { toggleMic(); });
  bindPress('btnChat', function () { openChat(); });
  $('btnChatSend').onclick = sendChat;
  $('chatInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
    e.stopPropagation();
  });

  function openChat() {
    $('chatInputWrap').classList.add('on');
    $('chatInput').focus();
  }
  function sendChat() {
    var v = ($('chatInput').value || '').trim();
    $('chatInput').value = '';
    $('chatInputWrap').classList.remove('on');
    $('chatInput').blur();
    if (!v) return;
    ui.addChat(state.name || 'انا', v);
    if (net.connected) {
      if (state.role === 'host') net.send({ t: 'chat', from: state.name, text: v });
      else net.send({ t: 'chat', from: state.name, text: v });
    }
  }

  /* ---------------- mic ---------------- */
  var analyser = null, analyserData = null;
  function toggleMic() {
    if (!net.connected) { ui.toast('المايك بيشتغل بعد ما تدخل غرفة'); return; }
    if (!net.localStream) {
      ui.toast('بطلب إذن المايك...');
      net.enableMic(function (err) {
        if (err) { ui.toast('المايك مرفوض — لازم تسمح للمتصفح'); return; }
        setupAnalyser();
        net.micOn = true;
        $('btnMic').classList.add('on');
        net.send({ t: 'mic', on: true });
        ui.toast('المايك شغال');
      });
    } else {
      net.micOn = !net.micOn;
      net.localStream.getAudioTracks().forEach(function (t) { t.enabled = net.micOn; });
      $('btnMic').classList.toggle('on', net.micOn);
      net.send({ t: 'mic', on: net.micOn });
      ui.toast(net.micOn ? 'المايك شغال' : 'المايك مقفول');
    }
  }
  function setupAnalyser() {
    try {
      var ctx = audio.ctx || (audio.init(), audio.ctx);
      var src = ctx.createMediaStreamSource(net.localStream);
      analyser = ctx.createAnalyser(); analyser.fftSize = 512;
      analyserData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser);
      setInterval(function () {
        if (!analyser || !game) return;
        analyser.getByteTimeDomainData(analyserData);
        var sum = 0;
        for (var i = 0; i < analyserData.length; i++) { var v = (analyserData[i] - 128) / 128; sum += v * v; }
        game.voiceLevel = Math.sqrt(sum / analyserData.length);
      }, 120);
    } catch (e) { console.warn('analyser', e); }
  }

  /* ---------------- input: keyboard/mouse ---------------- */
  var keys = {};
  window.addEventListener('keydown', function (e) {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    keys[e.key.toLowerCase()] = true;
    if (!game) return;
    if (e.key === 'e' || e.key === 'E') game.interact();
    if (e.key === 'f' || e.key === 'F') { game.local.flash = !game.local.flash && game.local.battery > 0; $('btnFlash').classList.toggle('on', game.local.flash); }
    if (e.key === 'c' || e.key === 'C') game.local.crouch = !game.local.crouch;
    if (e.key === 'm' || e.key === 'M') toggleMic();
    if (e.key === 'Enter') openChat();
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });

  canvas.addEventListener('mousedown', function () {
    if (game && game.state === 'playing' && !document.pointerLockElement) canvas.requestPointerLock && canvas.requestPointerLock();
  });
  document.addEventListener('mousemove', function (e) {
    if (!game || !document.pointerLockElement) return;
    game.input.ldx += e.movementX;
    game.input.ldy += e.movementY;
  });
  setInterval(function () {
    if (!game) return;
    var mx = 0, mz = 0;
    if (keys['w'] || keys['arrowup']) mz -= 1;
    if (keys['s'] || keys['arrowdown']) mz += 1;
    if (keys['a'] || keys['arrowleft']) mx -= 1;
    if (keys['d'] || keys['arrowright']) mx += 1;
    if (mx || mz) { game.input.mx = mx; game.input.mz = mz; }
    else if (!stickActive && game.input.mx === 0 && game.input.mz === 0) { }
    game.input.sprint = !!(keys['shift']);
  }, 33);

  /* ---------------- boot ---------------- */
  // load the real character rig before he can start a match
  var playBtn = $('btnPlay'), soloBtn = $('btnSolo');
  var label = playBtn.textContent;
  playBtn.disabled = true; soloBtn.disabled = true; playBtn.textContent = 'بيجهّز الشخصيات...';
  World.Characters.load(function () {
    playBtn.disabled = false; soloBtn.disabled = false; playBtn.textContent = label;
    if (preview.scene) setPreviewChar(state.char);
  });
  show('scr-menu');
  audio.setMaster(state.settings.vol / 100);
  $('nameInput').value = state.name || '';
  window.__previewDbg = function(){ try { var m=preview.model; m.updateMatrixWorld(true); var b=new THREE.Box3().setFromObject(m); return {cam:preview.cam.position.toArray().map(function(v){return +v.toFixed(2)}), min:b.min.toArray().map(function(v){return +v.toFixed(2)}), max:b.max.toArray().map(function(v){return +v.toFixed(2)}), modelPos:m.position.toArray().map(function(v){return +v.toFixed(2)})}; } catch(e){ return {err:String(e)}; } };
  window.__horror = { game: function () { return game; }, net: net, errors: errors, state: state, beginMatch: beginMatch, World: World, preview: preview };
})(window);
