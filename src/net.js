/* net.js — transport over public MQTT brokers (game state) + WebRTC voice (signalling over the same channel).
   No account, no API key, no third-party matchmaker: both phones connect out to a broker and talk through a room topic. */
(function (root) {
  'use strict';

  var PREFIX = 'bodah/v1/';
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  var ICE = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'stun:global.stun.twilio.com:3478' },
      {
        urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
        username: 'openrelayproject', credential: 'openrelayproject'
      }
    ]
  };

  function makeCode(len) {
    var s = '';
    for (var i = 0; i < (len || 5); i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    return s;
  }

  function Net() {
    this.role = null;
    this.code = null;
    this.connected = false;
    this.handlers = {};
    this.clients = [];       // {client, idx, up}
    this.activeIdx = -1;
    this.topicOut = null;
    this.topicIn = null;
    this.pingMs = 0;
    this.lastPing = 0;
    this.localStream = null;
    this.micOn = false;
    this.remoteAudio = null;
    this.pcOut = null;       // my mic -> them
    this.pcIn = null;        // their mic -> me
    this._pendingCands = { out: [], in: [] };
    this._aliveTimer = null;
    this._joinTries = 0;
    this._ended = false;
  }

  Net.prototype.on = function (evt, fn) {
    (this.handlers[evt] = this.handlers[evt] || []).push(fn);
    return this;
  };
  Net.prototype.emit = function (evt, a, b) {
    (this.handlers[evt] || []).forEach(function (f) { try { f(a, b); } catch (e) { console.warn('handler', evt, e); } });
  };

  /* ---------- broker plumbing ---------- */
  Net.prototype._connectAll = function (cb) {
    var self = this, pending = BROKERS.length, anyUp = false, done = false;
    BROKERS.forEach(function (url, idx) {
      var c;
      try {
        c = root.mqtt.connect(url, {
          clientId: 'bodah_' + Math.random().toString(16).slice(2, 10),
          clean: true, reconnectPeriod: 4000, connectTimeout: 9000, keepalive: 30,
          protocolVersion: 4
        });
      } catch (e) { pending--; return; }
      var entry = { client: c, idx: idx, up: false, url: url };
      self.clients.push(entry);
      c.on('connect', function () {
        entry.up = true;
        (self._topics || []).forEach(function (t) { try { c.subscribe(t, { qos: 0 }); } catch (e) { } });
        if (!anyUp) { anyUp = true; if (!done) { done = true; cb(null); } }
        pending--;
      });
      c.on('error', function (e) {
        if (!entry.up) { pending--; if (pending <= 0 && !anyUp && !done) { done = true; cb(new Error('no-broker')); } }
      });
      c.on('close', function () {
        if (entry.up) { entry.up = false; if (self.connected && entry.idx === self.activeIdx) self._peerLost(); }
      });
      c.on('message', function (topic, payload) { self._onMessage(topic, payload, entry); });
    });
    setTimeout(function () { if (!done) { done = true; cb(anyUp ? null : new Error('timeout')); } }, 11000);
  };

  Net.prototype._sub = function (topic) {
    this._topics = this._topics || [];
    if (this._topics.indexOf(topic) < 0) this._topics.push(topic);
    this.clients.forEach(function (e) { if (e.up) e.client.subscribe(topic, { qos: 0 }); });
  };
  Net.prototype.topic = function () {
    // set per role
    return this.role === 'host' ? PREFIX + this.code + '/h' : PREFIX + this.code + '/g';
  };
  Net.prototype._pubOn = function (topic, obj, onlyIdx) {
    var payload = JSON.stringify(obj);
    this.clients.forEach(function (e) {
      if (!e.up) return;
      if (onlyIdx !== undefined && onlyIdx >= 0 && e.idx !== onlyIdx) return;
      try { e.client.publish(topic, payload, { qos: 0, retain: false }); } catch (err) { }
    });
  };

  Net.prototype._onMessage = function (topic, payload, entry) {
    if (this._ended) return;
    var msg;
    try { msg = JSON.parse(payload.toString()); } catch (e) { return; }
    if (!msg || !msg.t) return;
    var self = this;
    if (this.role === 'host') {
      if (msg.t === 'join') {
        if (!this.connected) {
          this.connected = true;
          this.activeIdx = entry.idx;
          this._stopAlive();
          this._pubOn(PREFIX + this.code + '/h', { t: 'welcome' }, entry.idx);
          this.emit('open');
          if (msg.n) { this.otherName = msg.n; }
        } else {
          this._pubOn(PREFIX + this.code + '/h', { t: 'welcome' }, entry.idx);
        }
        return;
      }
    } else {
      if (msg.t === 'welcome') {
        if (!this.connected) {
          this.connected = true;
          this.activeIdx = entry.idx;
          this._closeOthers(entry.idx);
          this.emit('open');
        }
        return;
      }
    }
    if (msg.t === 'ping') { this.send({ t: 'pong', ts: msg.ts }); return; }
    if (msg.t === 'pong') { this.pingMs = Date.now() - msg.ts; return; }
    if (msg.t === 'bye') { this._peerLost(); return; }
    if (msg.t === 'sdp') { this._onSdp(msg); return; }
    if (msg.t === 'ice') { this._onIce(msg); return; }
    this.emit('msg', msg);
  };

  Net.prototype._closeOthers = function (keepIdx) {
    this.clients.forEach(function (e) {
      if (e.idx !== keepIdx && e.up) { try { e.client.end(true); } catch (err) { } }
    });
  };

  Net.prototype._peerLost = function () {
    if (!this.connected) return;
    this.connected = false;
    this.emit('close');
  };

  Net.prototype.send = function (obj) {
    if (!this.connected) return false;
    this._pubOn(this.topic(), obj, this.activeIdx);
    return true;
  };

  /* ---------- host / join ---------- */
  Net.prototype.host = function (name, cb) {
    var self = this;
    this.role = 'host';
    this.code = makeCode(5);
    this.otherName = '';
    this._connectAll(function (err) {
      if (err) { cb && cb(err); return; }
      self._sub(PREFIX + self.code + '/g');
      self._startAlive(name);
      cb && cb(null, self.code);
    });
  };

  Net.prototype._startAlive = function (name) {
    var self = this;
    var beat = function () {
      if (self.connected) return;
      self._pubOn(PREFIX + self.code + '/h', { t: 'alive', n: name || '' });
    };
    beat();
    this._aliveTimer = setInterval(beat, 2500);
  };
  Net.prototype._stopAlive = function () { if (this._aliveTimer) { clearInterval(this._aliveTimer); this._aliveTimer = null; } };

  Net.prototype.join = function (code, cb) {
    var self = this;
    this.role = 'guest';
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { cb && cb(new Error('code')); return; }
    this.code = code;
    var finished = false;
    var finish = function (err) { if (finished) return; finished = true; clearInterval(tryTimer); cb && cb(err); };
    this._connectAll(function (err) {
      if (err) { finish(err); return; }
      self._sub(PREFIX + self.code + '/h');
      var tries = 0;
      var tryTimer = setInterval(function () {
        if (self.connected) { finish(null); return; }
        if (tries++ > 6) { finish(new Error('notfound')); return; }
        self._pubOn(PREFIX + self.code + '/g', { t: 'join', n: self.myName || '' });
      }, 1600);
      self._pubOn(PREFIX + self.code + '/g', { t: 'join', n: self.myName || '' });
      self.on('open', function () { finish(null); });
      if (self.connected) finish(null);
    });
  };

  Net.prototype.startPing = function () {
    var self = this;
    setInterval(function () { if (self.connected) self.send({ t: 'ping', ts: Date.now() }); }, 3000);
  };

  /* ---------- voice (WebRTC, signalling over MQTT) ---------- */
  Net.prototype._newPc = function () {
    var self = this;
    var pc = new RTCPeerConnection(ICE);
    pc.onicecandidate = function (ev) {
      if (!ev.candidate) return;
      var which = (pc === self.pcOut) ? 'out' : 'in';
      self.send({ t: 'ice', pc: which, c: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate });
    };
    pc.ontrack = function (ev) {
      if (ev.streams && ev.streams[0]) self.attachRemoteAudio(ev.streams[0]);
    };
    return pc;
  };

  Net.prototype.enableMic = function (cb) {
    var self = this;
    if (this.localStream) {
      this.micOn = true;
      this.localStream.getAudioTracks().forEach(function (t) { t.enabled = true; });
      this._startVoiceOut();
      cb && cb(null);
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { cb && cb(new Error('nomedia')); return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      .then(function (stream) {
        self.localStream = stream;
        self.micOn = true;
        self._startVoiceOut();
        cb && cb(null);
      })
      .catch(function (err) { cb && cb(err); });
  };

  Net.prototype.disableMic = function () {
    this.micOn = false;
    if (this.localStream) this.localStream.getAudioTracks().forEach(function (t) { t.enabled = false; });
  };

  Net.prototype._startVoiceOut = function () {
    var self = this;
    if (!this.connected || !this.localStream) return;
    if (this.pcOut) {
      this.localStream.getAudioTracks().forEach(function (t) { t.enabled = self.micOn; });
      return;
    }
    this.pcOut = this._newPc();
    this.localStream.getTracks().forEach(function (t) { self.pcOut.addTrack(t, self.localStream); });
    this.pcOut.createOffer().then(function (offer) {
      return self.pcOut.setLocalDescription(offer).then(function () {
        self.send({ t: 'sdp', pc: 'out', type: 'offer', sdp: offer });
      });
    }).catch(function (e) { console.warn('offer failed', e); });
  };

  Net.prototype._onSdp = function (msg) {
    var self = this;
    if (msg.pc === 'out' && msg.type === 'offer') {
      if (!this.pcIn) { this.pcIn = this._newPc(); }
      this.pcIn.setRemoteDescription(new RTCSessionDescription(msg.sdp)).then(function () {
        self._flushCands('in');
        return self.pcIn.createAnswer();
      }).then(function (ans) {
        return self.pcIn.setLocalDescription(ans).then(function () {
          self.send({ t: 'sdp', pc: 'in', type: 'answer', sdp: ans });
        });
      }).catch(function (e) { console.warn('answer failed', e); });
      return;
    }
    if (msg.type === 'answer') {
      var pc = (msg.pc === 'in') ? this.pcIn : this.pcOut;
      if (!pc) return;
      pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).then(function () { self._flushCands('out'); }).catch(function (e) { });
    }
  };

  Net.prototype._onIce = function (msg) {
    var pc = msg.pc === 'out' ? this.pcIn : this.pcOut;
    if (!pc || !pc.remoteDescription) { this._pendingCands[msg.pc === 'out' ? 'in' : 'out'].push(msg.c); return; }
    try { pc.addIceCandidate(new RTCIceCandidate(msg.c)); } catch (e) { }
  };
  Net.prototype._flushCands = function (which) {
    var pc = which === 'in' ? this.pcIn : this.pcOut;
    var list = this._pendingCands[which];
    if (!pc) return;
    list.forEach(function (c) { try { pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) { } });
    this._pendingCands[which] = [];
  };

  Net.prototype.attachRemoteAudio = function (stream) {
    if (!this.remoteAudio) {
      this.remoteAudio = document.createElement('audio');
      this.remoteAudio.autoplay = true;
      this.remoteAudio.setAttribute('playsinline', '');
      this.remoteAudio.style.display = 'none';
      document.body.appendChild(this.remoteAudio);
    }
    this.remoteAudio.srcObject = stream;
    var p = this.remoteAudio.play();
    if (p && p.catch) p.catch(function () { });
    this.emit('voice', stream);
  };

  Net.prototype.destroy = function () {
    this._ended = true;
    this._stopAlive();
    try { if (this.connected) this.send({ t: 'bye' }); } catch (e) { }
    try { if (this.localStream) this.localStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
    try { if (this.pcOut) this.pcOut.close(); } catch (e) { }
    try { if (this.pcIn) this.pcIn.close(); } catch (e) { }
    this.clients.forEach(function (e) { try { e.client.end(true); } catch (err) { } });
    this.clients = [];
    this.connected = false;
    if (this.remoteAudio) this.remoteAudio.srcObject = null;
  };

  root.Net = Net;
  root.Net.makeCode = makeCode;
})(typeof window !== 'undefined' ? window : globalThis);
