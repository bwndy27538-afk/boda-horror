/* audio.js — synthesized horror audio (no external files, no copyright) */
(function (root) {
  'use strict';

  function HorrorAudio() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.started = false;
    this.noiseBuf = null;
    this.ambientNodes = [];
    this.heartTimer = 0;
    this.muted = false;
  }

  HorrorAudio.prototype.init = function () {
    if (this.ctx) return;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.5; this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 1.0; this.sfxGain.connect(this.master);
    var len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
    this.noiseBuf = buf;
  };

  HorrorAudio.prototype.resume = function () {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    this.started = true;
  };

  HorrorAudio.prototype.setMaster = function (v) { if (this.master) this.master.gain.value = v; };
  HorrorAudio.prototype.setMusic = function (v) { if (this.musicGain) this.musicGain.gain.value = v; };

  HorrorAudio.prototype.noise = function (vol, dur, filterType, freq, q, pan) {
    if (!this.ctx) return null;
    var src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    var f = this.ctx.createBiquadFilter(); f.type = filterType || 'bandpass'; f.frequency.value = freq || 800; f.Q.value = q || 1;
    var g = this.ctx.createGain(); g.gain.value = 0;
    var dest = this.sfxGain;
    if (pan && this.ctx.createStereoPanner) {
      var p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); p.connect(this.sfxGain);
    } else g.connect(dest);
    src.connect(f); f.connect(g);
    var t = this.ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.06, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.start(t); src.stop(t + dur + 0.05);
    return { src: src, gain: g };
  };

  HorrorAudio.prototype.tone = function (freq, vol, dur, type, pan, slideTo) {
    if (!this.ctx) return;
    var o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    if (this.ctx.createStereoPanner) {
      var p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0));
      o.connect(g); g.connect(p); p.connect(this.sfxGain);
    } else { o.connect(g); g.connect(this.sfxGain); }
    var t = this.ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  };

  HorrorAudio.prototype.startAmbient = function (profile) {
    this.init();
    if (!this.ctx || this.ambientNodes.length) return;
    var t = this.ctx.currentTime;
    var base = (profile === 'manor') ? 42 : (profile === 'catacombs') ? 33 : 38;
    [1, 1.006, 1.5].forEach(function (mult, i) {
      var o = this.ctx.createOscillator(); o.type = i === 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = base * mult;
      var lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
      var g = this.ctx.createGain(); g.gain.value = i === 2 ? 0.035 : 0.06;
      var lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.017;
      var lg = this.ctx.createGain(); lg.gain.value = 0.03;
      lfo.connect(lg); lg.connect(g.gain);
      o.connect(lp); lp.connect(g); g.connect(this.musicGain);
      o.start(t); lfo.start(t);
      this.ambientNodes.push(o, lfo);
    }, this);
    var src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.7;
    var wg = this.ctx.createGain(); wg.gain.value = 0.05;
    var wlfo = this.ctx.createOscillator(); wlfo.frequency.value = 0.07;
    var wlg = this.ctx.createGain(); wlg.gain.value = 0.035;
    wlfo.connect(wlg); wlg.connect(wg.gain);
    src.connect(bp); bp.connect(wg); wg.connect(this.musicGain);
    src.start(t); wlfo.start(t);
    this.ambientNodes.push(src, wlfo);
  };

  HorrorAudio.prototype.stopAmbient = function () {
    this.ambientNodes.forEach(function (n) { try { n.stop(); } catch (e) { } });
    this.ambientNodes = [];
  };

  /* --- one shots --- */
  HorrorAudio.prototype.creak = function (pan) {
    if (!this.ctx) return;
    var f = 180 + Math.random() * 260;
    this.tone(f, 0.10, 0.55 + Math.random() * 0.5, 'sawtooth', pan || 0, f * 0.55);
    this.noise(0.05, 0.6, 'bandpass', 1400, 6, pan);
  };
  HorrorAudio.prototype.step = function (running, pan) {
    this.noise(running ? 0.16 : 0.09, running ? 0.13 : 0.18, 'lowpass', running ? 700 : 420, 1.2, pan);
  };
  HorrorAudio.prototype.pickup = function () { this.tone(660, 0.12, 0.12, 'sine'); this.tone(990, 0.09, 0.22, 'sine'); };
  HorrorAudio.prototype.insert = function () { this.tone(140, 0.16, 0.35, 'square', 0, 80); this.noise(0.09, 0.3, 'bandpass', 2200, 3); };
  HorrorAudio.prototype.powerOn = function () {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(40, t); o.frequency.linearRampToValueAtTime(110, t + 1.4);
    var g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13, t + 0.3); g.gain.linearRampToValueAtTime(0.06, t + 1.6);
    o.connect(g); g.connect(this.sfxGain); o.start(t); o.stop(t + 1.8);
    this.noise(0.07, 1.2, 'highpass', 3000, 0.8);
  };
  HorrorAudio.prototype.door = function (pan) { this.tone(90, 0.12, 0.9, 'sawtooth', pan || 0, 60); this.noise(0.06, 0.8, 'bandpass', 900, 2, pan); };
  HorrorAudio.prototype.whisper = function (pan) { this.noise(0.06, 1.6, 'bandpass', 1600 + Math.random() * 1200, 8, pan); };
  HorrorAudio.prototype.breath = function (pan, vol) { this.noise(vol || 0.05, 0.9, 'bandpass', 500, 3, pan); };

  /* chaser voices */
  HorrorAudio.prototype.shout = function (pan, vol) {   // neighbour: a human bark
    if (!this.ctx) return;
    var f = 150 + Math.random() * 60;
    this.tone(f, (vol || 0.18), 0.22, 'sawtooth', pan, f * 0.6);
    this.noise((vol || 0.18) * 0.7, 0.18, 'bandpass', 900, 2, pan);
  };
  HorrorAudio.prototype.drag = function (pan, vol) {    // flayed: a leg being dragged
    this.noise((vol || 0.12), 0.42, 'lowpass', 320, 0.9, pan);
    this.noise((vol || 0.12) * 0.5, 0.3, 'bandpass', 1900, 5, pan);
    this.tone(58, (vol || 0.12) * 0.6, 0.3, 'sine', pan, 40);
  };
  HorrorAudio.prototype.moan = function (pan, vol) {    // zombie
    if (!this.ctx) return;
    var f = 90 + Math.random() * 40;
    this.tone(f, (vol || 0.13), 0.9, 'sawtooth', pan, f * 0.75);
    this.noise((vol || 0.13) * 0.6, 1.0, 'bandpass', 600, 4, pan);
  };
  HorrorAudio.prototype.stepHeavy = function (pan) {
    this.tone(60, 0.16, 0.16, 'sine', pan, 38);
    this.noise(0.1, 0.14, 'lowpass', 380, 1.1, pan);
  };

  /* scares */
  HorrorAudio.prototype.scream = function (pan) {
    if (!this.ctx) return;
    this.tone(880, 0.2, 0.7, 'sawtooth', pan || 0, 180);
    this.tone(1320, 0.13, 0.5, 'square', pan || 0, 240);
    this.noise(0.18, 0.6, 'highpass', 2200, 0.9, pan);
  };
  HorrorAudio.prototype.lunge = function () {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var o = this.ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.55);
    var g = this.ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g); g.connect(this.sfxGain); o.start(t); o.stop(t + 0.75);
    this.noise(0.24, 0.7, 'highpass', 1500, 0.7);
    this.tone(46, 0.3, 0.9, 'sine', 0, 28);
  };
  HorrorAudio.prototype.slam = function (pan) {
    this.tone(70, 0.24, 0.35, 'square', pan, 32);
    this.noise(0.2, 0.35, 'lowpass', 700, 1.1, pan);
    this.noise(0.08, 0.9, 'bandpass', 1300, 3, pan);
  };
  HorrorAudio.prototype.stinger = function () {
    this.tone(120, 0.2, 1.1, 'sawtooth', 0, 40);
    this.noise(0.14, 0.9, 'bandpass', 700, 1.5);
    this.tone(2000, 0.05, 0.3, 'sine');
  };
  HorrorAudio.prototype.hit = function () { this.tone(70, 0.22, 0.5, 'square', 0, 30); this.noise(0.2, 0.4, 'lowpass', 500, 0.9); };
  HorrorAudio.prototype.ui = function () { this.tone(520, 0.06, 0.07, 'sine'); };
  HorrorAudio.prototype.win = function () {
    [392, 523, 659, 784].forEach(function (f, i) { var s = this; setTimeout(function () { s.tone(f, 0.1, 0.5, 'sine'); }, i * 140); }, this);
  };
  HorrorAudio.prototype.lose = function () {
    this.tone(160, 0.16, 2.2, 'sawtooth', 0, 55);
    this.noise(0.12, 2.0, 'lowpass', 300, 0.8);
  };

  HorrorAudio.prototype.heart = function (level) {
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    if (now - this.heartTimer < (0.95 - 0.55 * level)) return;
    this.heartTimer = now;
    this.tone(52, 0.08 + 0.16 * level, 0.16, 'sine');
    var s = this;
    setTimeout(function () { s.tone(44, 0.05 + 0.12 * level, 0.14, 'sine'); }, 150);
  };

  root.HorrorAudio = HorrorAudio;
})(typeof window !== 'undefined' ? window : globalThis);
