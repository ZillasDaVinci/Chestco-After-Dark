/* ChestCo. After Dark — Standalone Night-Vision Red-Light Eye & Screen Saver Mode Floating Controls
   Matches the Splash/SPA circular top-right toggles and syncs red vision via chestco_night_vision_v1. */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  // On the main React SPA, App.tsx renders and manages the floating Eye and Screen Saver buttons.
  if (document.getElementById('root')) return;
  if (window.__chestcoNightVisionInit) return;
  window.__chestcoNightVisionInit = true;

  var STORAGE_KEY = 'chestco_night_vision_v1';
  var EYE_SVG =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"></path>' +
    '<circle cx="12" cy="12" r="3"></circle>' +
    '</svg>';
  var MONITOR_SVG =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect width="20" height="14" x="2" y="3" rx="2"></rect>' +
    '<line x1="8" x2="16" y1="21" y2="21"></line>' +
    '<line x1="12" x2="12" y1="17" y2="21"></line>' +
    '</svg>';

  function readPref() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function writePref(on) {
    try {
      window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
    } catch (_) {}
  }

  function resolveSplashScreenSaverUrl() {
    try {
      var pathname = window.location.pathname || '/';
      // Nested static pages such as /trust/index.html or /Chestco-After-Dark/trust/
      if (/\/trust\/(?:index\.html)?$/i.test(pathname)) {
        return new URL('../?screensaver=1', window.location.href).href;
      }
      return new URL('./?screensaver=1', window.location.href).href;
    } catch (_) {
      return '/?screensaver=1';
    }
  }

  function mountControls() {
    if (document.getElementById('chestco-night-vision-fab')) return;

    var style = document.createElement('style');
    style.id = 'chestco-night-vision-style';
    style.textContent =
      '#chestco-night-vision-veil{' +
      'pointer-events:none;position:fixed;inset:0;z-index:9985;display:none;' +
      'background:radial-gradient(circle at 50% 35%,rgba(120,0,0,0.22),rgba(55,0,0,0.46));' +
      'mix-blend-mode:multiply;}' +
      'html.night-vision-mode #chestco-night-vision-veil{display:block;}' +
      'html.night-vision-mode,html.night-vision-mode body{' +
      'background-color:#060102 !important;color:#e25555 !important;}' +
      'html.night-vision-mode img,html.night-vision-mode video,html.night-vision-mode canvas{' +
      'filter:sepia(1) hue-rotate(-52deg) saturate(3.2) brightness(0.68) contrast(1.08);}' +
      '#chestco-night-vision-fab,#chestco-screensaver-fab{' +
      'position:fixed;right:16px;z-index:9992;' +
      'width:44px;height:44px;border-radius:9999px;padding:0;' +
      'display:inline-flex;align-items:center;justify-content:center;cursor:pointer;' +
      'backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);' +
      'background:rgba(13,15,20,0.72);border:1px solid rgba(192,163,106,0.55);color:#e4d5b4;' +
      'box-shadow:0 6px 20px rgba(0,0,0,0.65);transition:all 200ms ease;}' +
      '#chestco-night-vision-fab{top:max(16px,env(safe-area-inset-top,0px));}' +
      '#chestco-screensaver-fab{top:calc(max(16px,env(safe-area-inset-top,0px)) + 52px);}' +
      '#chestco-night-vision-fab:hover,#chestco-night-vision-fab:focus-visible{' +
      'background:rgba(26,21,14,0.92);border-color:rgba(255,94,94,0.75);color:#ff6b6b;' +
      'outline:2px solid #d8c7a3;outline-offset:2px;}' +
      '#chestco-screensaver-fab:hover,#chestco-screensaver-fab:focus-visible{' +
      'background:rgba(26,21,14,0.92);border-color:rgba(228,213,180,0.88);color:#ffffff;' +
      'outline:2px solid #d8c7a3;outline-offset:2px;}' +
      '#chestco-night-vision-fab[aria-pressed="true"]{' +
      'background:rgba(42,5,7,0.88);border-color:rgba(255,77,77,0.85);color:#ff5e5e;' +
      'box-shadow:0 6px 22px rgba(0,0,0,0.7),0 0 18px rgba(255,60,60,0.34);}' +
      '@media (min-width:768px){' +
      '#chestco-night-vision-fab{top:20px;right:20px;}' +
      '#chestco-screensaver-fab{top:72px;right:20px;}}' +
      '@media print{#chestco-night-vision-veil,#chestco-night-vision-fab,#chestco-screensaver-fab{display:none !important;}}';
    document.head.appendChild(style);

    var veil = document.createElement('div');
    veil.id = 'chestco-night-vision-veil';
    veil.setAttribute('aria-hidden', 'true');
    document.body.appendChild(veil);

    var btn = document.createElement('button');
    btn.id = 'chestco-night-vision-fab';
    btn.type = 'button';
    btn.innerHTML = EYE_SVG;

    var saverBtn = document.createElement('button');
    saverBtn.id = 'chestco-screensaver-fab';
    saverBtn.type = 'button';
    saverBtn.setAttribute('aria-label', 'Enter Screen Saver Mode');
    saverBtn.title = 'Screen Saver Mode (Ambient Splash Screen)';
    saverBtn.innerHTML = MONITOR_SVG;
    saverBtn.addEventListener('click', function () {
      window.location.assign(resolveSplashScreenSaverUrl());
    });

    var enabled = readPref();

    function applyState(on) {
      enabled = Boolean(on);
      document.documentElement.classList.toggle('night-vision-mode', enabled);
      btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        enabled ? 'Disable Night-Vision Red-Light Mode' : 'Enable Night-Vision Red-Light Mode'
      );
      btn.title = enabled ? 'Night-Vision Red-Light: ON' : 'Night-Vision Red-Light Mode';
    }

    btn.addEventListener('click', function () {
      var next = !enabled;
      writePref(next);
      applyState(next);
    });

    window.addEventListener('storage', function (ev) {
      if (ev.key === STORAGE_KEY) {
        applyState(ev.newValue === '1');
      }
    });

    document.body.appendChild(btn);
    document.body.appendChild(saverBtn);
    applyState(enabled);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountControls);
  } else {
    mountControls();
  }
})();
