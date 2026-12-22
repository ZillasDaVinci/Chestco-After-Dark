/* ChestCo. After Dark — Standalone Night Ambience Audio Toggle for static website pages (iOS-safe) */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  // On the main React SPA, NightAmbienceProvider renders and manages the floating button.
  if (document.getElementById('root')) return;
  if (window.__chestcoNightAmbienceInit) return;
  window.__chestcoNightAmbienceInit = true;

  var SILENT_WAV =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  var SESSION_KEY = 'chestco_night_ambience';
  var ctx = null;
  var iosUnlockAudio = null;
  var masterGain = null;
  var windSource = null;
  var windLfo = null;
  var cricketTimer = null;
  var disposeTimer = null;
  var running = false;
  var desiredOn = true;
  var createdBeforeGesture = false;
  var lastGestureStartAt = 0;
  var renderFn = null;

  function configureIOSAudioSession() {
    try {
      if (navigator && navigator.audioSession) {
        if (navigator.audioSession.type !== 'playback') {
          navigator.audioSession.type = 'playback';
        }
        return true;
      }
    } catch (_) {}
    return false;
  }

  function unlockIOSPlayback(hasNativeSession) {
    try {
      if (typeof Audio === 'undefined') return;
      if (!iosUnlockAudio) {
        iosUnlockAudio = new Audio(SILENT_WAV);
        iosUnlockAudio.preload = 'auto';
        iosUnlockAudio.setAttribute('playsinline', 'true');
        iosUnlockAudio.setAttribute('webkit-playsinline', 'true');
        iosUnlockAudio.muted = false;
        iosUnlockAudio.volume = 1;
      }
      iosUnlockAudio.loop = !hasNativeSession;
      if (iosUnlockAudio.paused) {
        var p = iosUnlockAudio.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (_) {}
  }

  function stopIOSPlayback() {
    if (iosUnlockAudio) {
      try {
        iosUnlockAudio.pause();
        iosUnlockAudio.currentTime = 0;
      } catch (_) {}
    }
  }

  function isAudioUnlocked() {
    return Boolean(running && ctx && ctx.state === 'running');
  }

  function syncUI() {
    if (typeof renderFn === 'function') {
      renderFn(desiredOn);
    }
  }

  function readDefaultEnabled() {
    try {
      return window.sessionStorage.getItem(SESSION_KEY) !== 'off';
    } catch (_) {
      return true;
    }
  }

  function writePref(on) {
    try {
      window.sessionStorage.setItem(SESSION_KEY, on ? 'on' : 'off');
    } catch (_) {}
  }

  function playCricketPhrase(audioCtx, dest) {
    var now = audioCtx.currentTime;
    var baseFreq = 4150 + Math.random() * 380;
    var pulses = 3 + Math.floor(Math.random() * 2);
    var vol = 0.016 + Math.random() * 0.014;
    for (var i = 0; i < pulses; i++) {
      var start = now + i * 0.068;
      var osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.linearRampToValueAtTime(baseFreq - 120, start + 0.042);

      var env = audioCtx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(vol, start + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.048);

      osc.connect(env);
      env.connect(dest);
      osc.start(start);
      osc.stop(start + 0.055);
    }
  }

  function kickIOSUnlock(audioCtx) {
    try {
      var b = audioCtx.createBuffer(1, 1, 22050);
      var s = audioCtx.createBufferSource();
      s.buffer = b;
      s.connect(audioCtx.destination);
      s.start(0);
    } catch (_) {}
  }

  // The two standalone camera pages use this engine instead of React.
  // Use the same milestones and opt-out-aware visitor collector as the archive.
  var sampledAt = 0, listenedSeconds = 0, sampleTimer = null;
  function sampleAudio() {
    if (!running || !ctx) return;
    var now = ctx.currentTime, before = listenedSeconds;
    listenedSeconds += Math.min(3600, Math.max(0, now - sampledAt));
    sampledAt = now;
    if ([10, 180, 600].some(function (s) { return before < s && listenedSeconds >= s; })) {
      window.dispatchEvent(new CustomEvent('chestco:ambience-progress', {
        detail: { seconds: listenedSeconds, pageSeconds: listenedSeconds }
      }));
    }
  }
  function finishSampling() {
    sampleAudio();
    if (sampleTimer !== null) window.clearInterval(sampleTimer);
    sampleTimer = null;
  }

  function disposeEngine() {
    finishSampling();
    running = false;
    createdBeforeGesture = false;
    if (cricketTimer !== null) {
      window.clearTimeout(cricketTimer);
      cricketTimer = null;
    }
    if (disposeTimer !== null) {
      window.clearTimeout(disposeTimer);
      disposeTimer = null;
    }
    try { if (windSource) windSource.stop(); } catch (_) {}
    try { if (windLfo) windLfo.stop(); } catch (_) {}
    windSource = null;
    windLfo = null;
    masterGain = null;
    var c = ctx;
    ctx = null;
    if (c && c.state !== 'closed') {
      c.onstatechange = null;
      try { c.close(); } catch (_) {}
    }
    stopIOSPlayback();
    syncUI();
  }

  function startEngine(fromUserGesture) {
    var hasNativeSession = configureIOSAudioSession();
    if (fromUserGesture) {
      unlockIOSPlayback(hasNativeSession);
    }
    if (disposeTimer !== null) {
      window.clearTimeout(disposeTimer);
      disposeTimer = null;
    }
    if (running && ctx && ctx.state !== 'closed') {
      if (ctx.state === 'running') {
        createdBeforeGesture = false;
        syncUI();
        return true;
      }
      var recentlyGestureStarted = Date.now() - lastGestureStartAt < 250;
      if (fromUserGesture && createdBeforeGesture && !recentlyGestureStarted) {
        disposeEngine();
      } else {
        if (fromUserGesture) kickIOSUnlock(ctx);
        try {
          ctx.resume().then(function () {
            if (!running || !ctx || !masterGain) return;
            var now = ctx.currentTime;
            masterGain.gain.cancelScheduledValues(now);
            masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
            masterGain.gain.exponentialRampToValueAtTime(0.24, now + 0.6);
            syncUI();
          });
        } catch (_) {}
        syncUI();
        return true;
      }
    }
    disposeEngine();
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
      createdBeforeGesture = !fromUserGesture;
      if (fromUserGesture) {
        lastGestureStartAt = Date.now();
        unlockIOSPlayback(hasNativeSession);
      }
      var activeCtx = ctx;
      activeCtx.onstatechange = function () {
        if (ctx !== activeCtx) return;
        if (activeCtx.state === 'running' && running && masterGain) {
          createdBeforeGesture = false;
          var now = activeCtx.currentTime;
          try {
            masterGain.gain.cancelScheduledValues(now);
            masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
            masterGain.gain.exponentialRampToValueAtTime(0.24, now + 0.6);
          } catch (_) {}
        }
        syncUI();
      };

      if (fromUserGesture) {
        kickIOSUnlock(ctx);
      }

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.gain.exponentialRampToValueAtTime(0.24, ctx.currentTime + 0.9);
      masterGain.connect(ctx.destination);

      var sampleRate = ctx.sampleRate;
      var len = sampleRate * 4;
      var buf = ctx.createBuffer(1, len, sampleRate);
      var data = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        last = (last + 0.025 * white) / 1.025;
        data[i] = last * 2.8;
      }

      windSource = ctx.createBufferSource();
      windSource.buffer = buf;
      windSource.loop = true;

      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(240, ctx.currentTime);
      filter.Q.setValueAtTime(0.85, ctx.currentTime);

      var windGain = ctx.createGain();
      windGain.gain.setValueAtTime(0.32, ctx.currentTime);

      windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.setValueAtTime(0.11, ctx.currentTime);
      var lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(115, ctx.currentTime);
      windLfo.connect(lfoDepth);
      lfoDepth.connect(filter.frequency);

      windSource.connect(filter);
      filter.connect(windGain);
      windGain.connect(masterGain);

      windSource.start();
      windLfo.start();
      running = true;
      sampledAt = ctx.currentTime;
      if (listenedSeconds < 600) sampleTimer = window.setInterval(sampleAudio, 10000);

      if (ctx.state !== 'running') {
        try {
          ctx.resume().then(syncUI).catch(function () {});
        } catch (_) {}
      }

      var schedule = function () {
        if (!running || !ctx || !masterGain) return;
        if (ctx.state === 'running') {
          playCricketPhrase(ctx, masterGain);
        }
        cricketTimer = window.setTimeout(schedule, 1500 + Math.random() * 2600);
      };
      cricketTimer = window.setTimeout(schedule, 700);
      syncUI();
      return true;
    } catch (_) {
      disposeEngine();
      return false;
    }
  }

  function stopEngine() {
    if (!running) {
      syncUI();
      return;
    }
    finishSampling();
    running = false;
    if (cricketTimer !== null) {
      window.clearTimeout(cricketTimer);
      cricketTimer = null;
    }
    syncUI();
    if (ctx && masterGain) {
      try {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), ctx.currentTime);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      } catch (_) {}
      disposeTimer = window.setTimeout(function () {
        disposeTimer = null;
        disposeEngine();
      }, 380);
    } else {
      disposeEngine();
    }
  }

  var ICON_ON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
  var ICON_OFF =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line></svg>';

  function mountButton() {
    if (document.getElementById('chestco-ambience-fab')) return;

    var style = document.createElement('style');
    style.textContent =
      '#chestco-ambience-fab{' +
      'position:fixed;left:18px;bottom:18px;z-index:9990;width:44px;height:44px;border-radius:9999px;' +
      'display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;' +
      'backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);' +
      'background:rgba(13,15,20,0.65);border:1px solid rgba(155,128,80,0.48);color:rgba(216,199,163,0.82);' +
      'opacity:0.75;box-shadow:0 6px 18px rgba(0,0,0,0.55);transition:all 200ms ease;}' +
      '#chestco-ambience-fab:hover,#chestco-ambience-fab:focus-visible{' +
      'opacity:1;background:rgba(21,24,32,0.88);border-color:rgba(216,199,163,0.8);color:#e5e5e5;outline:2px solid #d8c7a3;outline-offset:2px;}' +
      '#chestco-ambience-fab[aria-pressed="true"]{' +
      'opacity:0.86;background:rgba(26,21,14,0.78);border-color:rgba(192,163,106,0.82);color:#e4d5b4;' +
      'box-shadow:0 6px 22px rgba(0,0,0,0.65),0 0 16px rgba(192,163,106,0.22);}' +
      '#chestco-ambience-fab[aria-pressed="true"]:hover{opacity:1;}' +
      '#chestco-ambience-fab .chestco-amb-dot{' +
      'position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:9999px;' +
      'background:#d8b468;box-shadow:0 0 6px rgba(216,180,104,0.9);display:none;}' +
      '#chestco-ambience-fab[aria-pressed="true"] .chestco-amb-dot{display:block;}';
    document.head.appendChild(style);

    var btn = document.createElement('button');
    btn.id = 'chestco-ambience-fab';
    btn.type = 'button';
    btn.setAttribute('data-ambience-toggle', 'true');

    var iconWrap = document.createElement('span');
    iconWrap.style.display = 'inline-flex';
    var dot = document.createElement('span');
    dot.className = 'chestco-amb-dot';
    dot.setAttribute('aria-hidden', 'true');
    btn.appendChild(iconWrap);
    btn.appendChild(dot);

    renderFn = function (isPlaying) {
      btn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
      btn.setAttribute('aria-label', isPlaying ? 'Turn off night ambience audio' : 'Turn on night ambience audio');
      btn.title = isPlaying
        ? 'Night ambience: Playing — click to mute'
        : 'Night ambience: Tap to enable sound';
      iconWrap.innerHTML = isPlaying ? ICON_ON : ICON_OFF;
    };

    desiredOn = readDefaultEnabled();

    btn.addEventListener('click', function () {
      if (desiredOn && isAudioUnlocked()) {
        desiredOn = false;
        stopEngine();
        writePref(false);
        syncUI();
      } else {
        desiredOn = true;
        var ok = startEngine(true);
        writePref(ok);
        syncUI();
      }
    });

    document.body.appendChild(btn);

    if (desiredOn) {
      startEngine(false);
    } else {
      syncUI();
    }

    var unlock = function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('#chestco-ambience-fab')) return;
      if (!desiredOn || isAudioUnlocked()) return;
      startEngine(true);
    };

    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('touchend', unlock, { capture: true, passive: true });
    window.addEventListener('click', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', syncUI);
    document.addEventListener('visibilitychange', sampleAudio);
    window.addEventListener('pagehide', disposeEngine);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountButton);
  } else {
    mountButton();
  }
})();
