/*!
 * meshari-auth.js — shared sign-in and trusted devices for all meshari.app apps
 * v1.2.2 · Dec 2026
 *
 * Rule: a new device asks for email + password and then a 6-digit code from the authenticator
 * app, once. After that it opens without a password or a code until you sign it out (from any
 * app: Devices panel), or sign out on the device itself.
 * On *.meshari.app the sign-in is shared by every app, so one sign-in per device covers them all.
 * iPhone/iPad Home Screen apps keep their sign-in in their own storage instead (v1.1), so a
 * Home Screen icon left unopened for 7+ days no longer asks for the password again.
 *
 * v1.2: authenticator code (Supabase MFA, time-based 6-digit codes; any authenticator app works).
 * While no authenticator is set up, the one-time setup is shown after sign-in: a QR code, a link
 * that opens the authenticator on the same device, and the setup key. The database decides
 * whether the code is required (public.meshari_session_active()); this file only asks for it.
 * v1.2.1: a setup screen whose QR code was replaced by a newer one (two screens open) no longer shows
 * "Factor not found": a code from the newer key is accepted, otherwise a fresh QR code appears with a
 * plain sentence. A code screen whose authenticator was removed re-checks the account.
 * v1.2.2: the Supabase library is this app's own file (vendor/supabase-js-2.120.0.js, beside this
 * file) and no longer comes from an outside server. Same library version; nothing else changed.
 *
 * Use in each app (keep the vendor folder beside this file):
 *   <script src="meshari-auth.js"></script>
 *   <script>
 *     MeshariAuth.start({ app: 'Beizat', accent: '#0B6E4F' }).then(({ sb, user }) => {
 *       // signed in: start the app with `sb` (Supabase client)
 *     });
 *   </script>
 *   Settings / More tab:  MeshariAuth.openDevices()   ·   MeshariAuth.signOut()
 */
(function () {
  'use strict';

  // ---------- Config ----------
  var SUPABASE_URL = 'https://owrcahkigdriklkgvqha.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_NHUfzS_wXv4dL6Qe4OGAYQ_cWsuKjN8';
  // The Supabase library is one of this app's own files, kept beside this one. It is dist/umd/supabase.js
  // from the npm package @supabase/supabase-js@2.120.0, unchanged (222,811 bytes,
  // sha256 41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474).
  var SUPABASE_FILE = 'vendor/supabase-js-2.120.0.js';
  var SUPABASE_JS = (function () {
    var self = document.currentScript && document.currentScript.src; // where this file was loaded from
    try { return new URL(SUPABASE_FILE, self || document.baseURI).href; } catch (e) { return SUPABASE_FILE; }
  })();
  var STORAGE_KEY = 'meshari-auth';
  var OLD_KEY = 'sb-owrcahkigdriklkgvqha-auth-token'; // supabase-js default key used before v1
  var COOKIE_DOMAIN = 'meshari.app';
  var COOKIE_MAX_AGE = 400 * 24 * 60 * 60; // 400 days (browser maximum)
  var CHUNK = 3000; // cookie chunk size (browsers allow ~4 KB per cookie)
  var RECHECK_MS = 60 * 1000; // re-check device trust when the app comes back to the screen
  var TZ = 'Asia/Kuwait';
  var ISSUER = 'meshari.app'; // the name the authenticator app shows for the code
  var SETUP_KEY = 'meshari-auth-setup'; // an unfinished authenticator setup on this device (its id only, never the key)
  var SETUP_KEEP_MS = 30 * 60 * 1000;

  var host = location.hostname;
  var onMeshari = host === COOKIE_DOMAIN || host.slice(-(COOKIE_DOMAIN.length + 1)) === '.' + COOKIE_DOMAIN;

  // ---------- Session storage ----------
  // Safari tab on meshari.app: a cookie on .meshari.app, shared by every app (subdomain or folder).
  // iPhone/iPad Home Screen app: that app's own localStorage (see below).
  // Elsewhere (github.io, localhost): this site's localStorage.
  // Only the sign-in token is stored here. App data stays in Supabase.
  function readJar() {
    var jar = {};
    document.cookie.split(';').forEach(function (p) {
      var i = p.indexOf('=');
      if (i > 0) jar[p.slice(0, i).trim()] = p.slice(i + 1).trim();
    });
    return jar;
  }
  function writeCookie(name, value, maxAge) {
    document.cookie = name + '=' + value + '; Domain=' + COOKIE_DOMAIN + '; Path=/; Max-Age=' + maxAge + '; Secure; SameSite=Lax';
  }
  var cookieStorage = {
    getItem: function (key) {
      var jar = readJar(), out = '', i = 0;
      while (jar[key + '.' + i] !== undefined) { out += jar[key + '.' + i]; i++; }
      if (!i) return null;
      try { return decodeURIComponent(out); } catch (e) { return null; }
    },
    setItem: function (key, value) {
      var enc = encodeURIComponent(value);
      var n = Math.max(1, Math.ceil(enc.length / CHUNK));
      for (var i = 0; i < n; i++) writeCookie(key + '.' + i, enc.slice(i * CHUNK, (i + 1) * CHUNK), COOKIE_MAX_AGE);
      var jar = readJar();
      for (var j = n; jar[key + '.' + j] !== undefined; j++) writeCookie(key + '.' + j, '', 0);
    },
    removeItem: function (key) {
      var jar = readJar();
      for (var i = 0; jar[key + '.' + i] !== undefined; i++) writeCookie(key + '.' + i, '', 0);
    }
  };
  // iPhone/iPad Home Screen app (navigator.standalone): Safari caps cookies written by script at
  // 7 days even there, but leaves a Home Screen app's own localStorage alone. Each Home Screen icon
  // has its own storage anyway (nothing is shared with Safari or other icons), so nothing is lost.
  var homeScreen = window.navigator.standalone === true;
  var storage = (onMeshari && !homeScreen) ? cookieStorage : window.localStorage;
  var storageMode = !onMeshari ? 'local' : homeScreen ? 'home-screen' : 'shared-cookie';

  function migrateOldSession() {
    try {
      // v1.1: a Home Screen app signed in under v1.0 keeps its session in a cookie. Move it across
      // (once), and always drop the cookie copy so only one copy of the session exists.
      if (onMeshari && homeScreen) {
        var fromCookie = cookieStorage.getItem(STORAGE_KEY);
        if (fromCookie) {
          if (!storage.getItem(STORAGE_KEY)) storage.setItem(STORAGE_KEY, fromCookie);
          cookieStorage.removeItem(STORAGE_KEY);
        }
      }
      if (storage.getItem(STORAGE_KEY)) return;
      var old = window.localStorage.getItem(OLD_KEY);
      if (old) { storage.setItem(STORAGE_KEY, old); window.localStorage.removeItem(OLD_KEY); }
    } catch (e) { /* ignore */ }
  }

  // ---------- Helpers ----------
  function loadSupabase() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = SUPABASE_JS;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Could not load Supabase.')); };
      document.head.appendChild(s);
    });
  }
  function domReady() {
    if (document.readyState !== 'loading') return Promise.resolve();
    return new Promise(function (r) { document.addEventListener('DOMContentLoaded', r, { once: true }); });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true
  });
  function fmt(ts) { return ts ? dtf.format(new Date(ts)) : '—'; }

  function deviceName() {
    var ua = navigator.userAgent;
    var os = /iPhone/.test(ua) ? 'iPhone'
      : /iPad/.test(ua) ? 'iPad'
      : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
      : /Macintosh/.test(ua) ? (navigator.maxTouchPoints > 1 ? 'iPad' : 'Mac')
      : /Windows/.test(ua) ? 'Windows PC'
      : /CrOS/.test(ua) ? 'Chromebook'
      : /Linux/.test(ua) ? 'Linux PC' : 'Device';
    var br = /Edg\//.test(ua) ? 'Edge'
      : /OPR\//.test(ua) ? 'Opera'
      : /CriOS|Chrome\//.test(ua) ? 'Chrome'
      : /FxiOS|Firefox\//.test(ua) ? 'Firefox'
      : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    return os + ' · ' + (standalone ? 'Home Screen app' : br);
  }

  // ---------- Styles ----------
  var CSS = [
    '.ma-root{--ma-accent:#1d4ed8;--ma-bg:#f5f5f4;--ma-card:#fff;--ma-text:#1c1917;--ma-muted:#78716c;--ma-line:#e7e5e4;--ma-danger:#b91c1c;',
    'font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ma-text);-webkit-font-smoothing:antialiased;line-height:1.4}',
    '@media (prefers-color-scheme:dark){.ma-root{--ma-bg:#0c0a09;--ma-card:#1c1917;--ma-text:#f5f5f4;--ma-muted:#a8a29e;--ma-line:#33302e;--ma-danger:#f87171}}',
    '.ma-root *{box-sizing:border-box}',
    // The card centres itself with margin:auto, so a card taller than the screen scrolls from its top.
    '.ma-screen{position:fixed;inset:0;z-index:2147483000;background:var(--ma-bg);display:flex;',
    'padding:24px 16px calc(24px + env(safe-area-inset-bottom));overflow:auto}',
    '.ma-card{width:100%;max-width:380px;margin:auto;background:var(--ma-card);border:1px solid var(--ma-line);border-radius:16px;padding:28px 22px}',
    '.ma-app{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ma-accent);margin:0 0 6px}',
    '.ma-h{font-size:24px;font-weight:700;margin:0 0 6px}',
    '.ma-sub{font-size:14px;line-height:1.45;color:var(--ma-muted);margin:0 0 22px}',
    '.ma-label{display:block;font-size:13px;font-weight:600;margin:0 0 6px}',
    '.ma-input{display:block;width:100%;font:inherit;font-size:16px;padding:12px 14px;border:1px solid var(--ma-line);border-radius:10px;',
    'background:transparent;color:inherit;margin:0 0 16px;outline:none}',
    '.ma-input:focus{border-color:var(--ma-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--ma-accent) 22%,transparent)}',
    '.ma-btn{display:block;width:100%;font:inherit;font-size:16px;font-weight:600;padding:13px;border:0;border-radius:10px;background:var(--ma-accent);color:#fff;cursor:pointer}',
    '.ma-btn[disabled]{opacity:.6;cursor:default}',
    '.ma-err{min-height:20px;font-size:14px;color:var(--ma-danger);margin:12px 0 0}',
    '.ma-sheet{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}',
    '.ma-panel{width:100%;max-width:520px;max-height:88vh;overflow:auto;background:var(--ma-card);border-radius:18px 18px 0 0;',
    'padding:20px 18px calc(20px + env(safe-area-inset-bottom))}',
    '@media (min-width:640px){.ma-sheet{align-items:center}.ma-panel{border-radius:18px}}',
    '.ma-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}',
    '.ma-x{font:inherit;font-size:16px;font-weight:600;border:0;background:none;color:var(--ma-accent);cursor:pointer;padding:6px 2px}',
    '.ma-dev{border-top:1px solid var(--ma-line);padding:14px 0}',
    '.ma-dev-name{font-size:16px;font-weight:600;display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
    '.ma-chip{font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,var(--ma-accent) 14%,transparent);color:var(--ma-accent)}',
    '.ma-meta{font-size:13px;color:var(--ma-muted);margin-top:4px;line-height:1.5}',
    '.ma-acts{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}',
    '.ma-sm{font:inherit;font-size:14px;font-weight:600;padding:8px 12px;border-radius:8px;border:1px solid var(--ma-line);background:transparent;color:var(--ma-text);cursor:pointer}',
    '.ma-sm.ma-danger{color:var(--ma-danger)}',
    '.ma-sm.ma-armed{background:var(--ma-danger);border-color:var(--ma-danger);color:#fff}',
    '.ma-sm[disabled]{opacity:.6;cursor:default}',
    '.ma-foot{border-top:1px solid var(--ma-line);padding-top:16px;display:grid;gap:10px}',
    '.ma-foot .ma-sm{padding:11px 12px}',
    // v1.2: authenticator setup and code screens
    '.ma-step{font-size:14px;font-weight:700;margin:0 0 10px}',
    '.ma-hint{font-size:13px;line-height:1.45;color:var(--ma-muted);margin:0 0 8px}',
    '.ma-qr{display:block;width:232px;max-width:100%;height:auto;aspect-ratio:1;margin:0 auto 14px;padding:8px;background:#fff;border:1px solid var(--ma-line);border-radius:12px}',
    '.ma-alt{display:block;width:100%;font:inherit;font-size:15px;font-weight:600;line-height:1.3;text-align:center;text-decoration:none;padding:12px;',
    'border:1px solid var(--ma-line);border-radius:10px;background:transparent;color:var(--ma-text);cursor:pointer;margin:0 0 14px}',
    '.ma-key{display:flex;gap:8px;align-items:stretch;margin:0 0 22px}',
    '.ma-key code{flex:1;min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.5;',
    'overflow-wrap:anywhere;padding:8px 10px;border:1px dashed var(--ma-line);border-radius:8px;-webkit-user-select:all;user-select:all}',
    '.ma-code{text-align:center;font-size:24px;font-weight:600;letter-spacing:.3em;font-variant-numeric:tabular-nums;padding-left:calc(14px + .3em)}',
    '.ma-link{display:block;width:100%;font:inherit;font-size:14px;font-weight:600;text-align:center;border:0;background:none;color:var(--ma-muted);cursor:pointer;padding:14px 0 0}',
    '.ma-link[disabled]{opacity:.6;cursor:default}',
    '.ma-note{font-size:13px;line-height:1.45;margin:0 0 16px;padding:10px 12px;border-radius:10px;border:1px solid var(--ma-line);',
    'background:color-mix(in srgb,var(--ma-accent) 9%,transparent)}'
  ].join('');
  function ensureStyles() {
    if (document.getElementById('ma-styles')) return;
    var st = document.createElement('style');
    st.id = 'ma-styles';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  function node(cls, html) {
    var d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    if (opts.accent) d.style.setProperty('--ma-accent', opts.accent);
    return d;
  }
  // A full-screen card (sign-in, authenticator setup, code). done() removes it.
  function openScreen(html) {
    ensureStyles();
    var scr = node('ma-root ma-screen', html);
    document.body.appendChild(scr);
    var prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    scr.done = function () {
      scr.remove();
      document.documentElement.style.overflow = prevOverflow;
    };
    return scr;
  }

  // ---------- State ----------
  var sb = null, opts = {}, lastCheck = 0, leaving = false;

  // Registers this device and confirms it is still trusted.
  // true = trusted, false = signed out remotely, null = could not check (offline) -> keep going.
  function touch() {
    return sb.rpc('meshari_touch_device', { p_name: deviceName(), p_app: opts.app || null })
      .then(function (r) {
        if (r.error) return null;
        lastCheck = Date.now();
        return r.data === true;
      })
      .catch(function () { return null; });
  }

  function localSignOut() {
    return sb.auth.signOut({ scope: 'local' })
      .catch(function () {})
      .then(function () { try { storage.removeItem(STORAGE_KEY); } catch (e) {} });
  }
  function reload() {
    if (leaving) return;
    leaving = true;
    location.reload();
  }

  // ---------- Sign-in screen (new device only) ----------
  function showSignIn() {
    return new Promise(function (resolve) {
      var scr = openScreen(
        '<form class="ma-card" novalidate>' +
          '<p class="ma-app">' + esc(opts.app || 'meshari.app') + '</p>' +
          '<h1 class="ma-h">Sign in</h1>' +
          '<p class="ma-sub">New device. After this, it opens without a password.</p>' +
          '<label class="ma-label" for="ma-email">Email</label>' +
          '<input class="ma-input" id="ma-email" name="username" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required>' +
          '<label class="ma-label" for="ma-pass">Password</label>' +
          '<input class="ma-input" id="ma-pass" name="password" type="password" autocomplete="current-password" required>' +
          '<button class="ma-btn" type="submit">Sign in</button>' +
          '<p class="ma-err" role="alert"></p>' +
        '</form>');

      var form = scr.querySelector('form');
      var email = form.elements.username, pass = form.elements.password;
      var btn = form.querySelector('.ma-btn'), err = form.querySelector('.ma-err');

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (btn.disabled) return;
        var em = email.value.trim(), pw = pass.value;
        if (!em || !pw) { err.textContent = 'Enter your email and password.'; return; }
        btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
        sb.auth.signInWithPassword({ email: em, password: pw }).then(function (r) {
          if (r.error || !r.data.session) {
            btn.disabled = false; btn.textContent = 'Sign in';
            var m = r.error ? r.error.message : '';
            err.textContent = /invalid/i.test(m) ? 'Email or password is incorrect.'
              : /fetch|network/i.test(m) ? 'No connection. Try again.'
              : (m || 'Sign-in failed.');
            pass.select();
            return;
          }
          scr.done();
          resolve(r.data.session);
        }).catch(function () {
          btn.disabled = false; btn.textContent = 'Sign in';
          err.textContent = 'No connection. Try again.';
        });
      });
      setTimeout(function () { email.focus(); }, 50);
    });
  }

  // ---------- Authenticator code (second step, v1.2) ----------
  // What Supabase says about a failed call.
  function sessionGone(e) {
    if (!e) return false;
    return e.name === 'AuthSessionMissingError' || e.status === 401 ||
      /^(session_not_found|session_expired|user_not_found|bad_jwt|no_authorization|refresh_token_not_found)$/.test(e.code || '') ||
      /session.*(does not exist|not found|missing|expired)|user.*not found/i.test(e.message || '');
  }
  // Matches Supabase's error code, or its wording when the code is not passed on to the browser.
  function isErr(e, code, words) {
    return !!e && (e.code === code || words.test(e.message || ''));
  }
  function wrongCode(e) { return isErr(e, 'mfa_verification_failed', /invalid totp/i); }
  // The authenticator this code was checked against no longer exists (replaced by a newer setup, or removed).
  function factorGone(e) { return isErr(e, 'mfa_factor_not_found', /factor not found|challenge id not found/i); }
  var WRONG = 'That code didn’t match. Enter the newest code.';
  // 'out' = the sign-in is gone; otherwise the sentence to show under the code box.
  function codeProblem(e) {
    if (sessionGone(e)) return 'out';
    if (wrongCode(e)) return WRONG;
    if (e && e.status === 429) return 'Too many tries. Wait a minute, then try again.';
    var m = (e && e.message) || '';
    if (!e || e.name === 'AuthRetryableFetchError' || /fetch|network/i.test(m)) return 'No connection. Try again.';
    if (isErr(e, 'mfa_challenge_expired', /has expired/i) || isErr(e, 'mfa_ip_address_mismatch', /ip addresses mismatch/i)) return 'That took too long. Enter the newest code.';
    return m || 'Could not check the code.';
  }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  var CODE_INPUT =
    '<input class="ma-input ma-code" id="ma-code" name="code" type="text" inputmode="numeric" pattern="[0-9]*" ' +
    'autocomplete="one-time-code" autocapitalize="off" spellcheck="false" maxlength="9" placeholder="••••••" aria-label="6-digit code" required>';

  // Checks a code against each of the given authenticators in turn (normally one).
  // 'ok', 'out', 'missing' (none of them exists any more), or the sentence to show.
  function verifyCode(ids, code, i, live) {
    i = i || 0;
    if (!ids.length) return Promise.resolve('missing');
    return sb.auth.mfa.challengeAndVerify({ factorId: ids[i], code: code }).then(function (r) {
      if (!r.error) return 'ok';
      if (sessionGone(r.error)) return 'out';
      var gone = factorGone(r.error);
      if (!gone) live = true;
      if ((gone || wrongCode(r.error)) && i + 1 < ids.length) return verifyCode(ids, code, i + 1, live);
      if (gone) return live ? WRONG : 'missing';
      return codeProblem(r.error);
    }).catch(function () { return codeProblem(null); });
  }

  // Wires a code box + button inside `scr`. `check(code)` resolves to 'ok', 'out', 'missing', 'again' or a sentence;
  // the first four go to `finish`, a sentence is shown under the box.
  // `focus`: put the cursor in the code box straight away (not on the setup screen, where step 1 comes first).
  function wireCode(scr, check, label, finish, focus) {
    var form = scr.querySelector('form');
    var input = form.querySelector('.ma-code'), btn = form.querySelector('.ma-btn'), err = form.querySelector('.ma-err');
    var busy = false;
    function submit() {
      if (busy) return;
      var code = digits(input.value);
      if (code.length !== 6) { err.textContent = 'Enter the 6-digit code.'; input.focus(); return; }
      busy = true; btn.disabled = true; btn.textContent = 'Checking…'; err.textContent = '';
      check(code).then(function (res) {
        if (res === 'ok' || res === 'out' || res === 'missing' || res === 'again') return finish(res);
        busy = false; btn.disabled = false; btn.textContent = label;
        err.textContent = res;
        input.value = '';
        input.focus();
      });
    }
    form.onsubmit = function (e) { e.preventDefault(); submit(); };
    input.addEventListener('input', function () {
      var d = digits(input.value).slice(0, 6);
      if (input.value !== d) input.value = d;
      if (d.length === 6) setTimeout(submit, 0); // typed, pasted or filled in by the device: no extra tap
    });
    if (focus) setTimeout(function () { input.focus(); }, 50);
  }

  // Code screen: this device has passed the password but not yet the code.
  function showCode(factors) {
    return new Promise(function (resolve) {
      var scr = openScreen(
        '<form class="ma-card" novalidate>' +
          '<p class="ma-app">' + esc(opts.app || 'meshari.app') + '</p>' +
          '<h1 class="ma-h">Enter your code</h1>' +
          '<p class="ma-sub">Open your authenticator and enter the 6-digit code for ' + esc(ISSUER) + '. This device is asked once.</p>' +
          CODE_INPUT +
          '<button class="ma-btn" type="submit">Continue</button>' +
          '<p class="ma-err" role="alert"></p>' +
          '<button class="ma-link" type="button" data-act="out">Sign out</button>' +
        '</form>');
      function finish(res) { scr.done(); resolve(res); }
      scr.querySelector('[data-act="out"]').onclick = function () { finish('out'); };
      wireCode(scr, function (code) { return verifyCode(factors.map(function (f) { return f.id; }), code); }, 'Continue',
        function (res) { finish(res === 'missing' ? 'again' : res); }, true); // authenticator removed meanwhile: look again
    });
  }

  // An unfinished setup on this device: only the authenticator's id is kept, so the code can still be
  // confirmed if the page reloads while you are in the authenticator app. The key itself is never stored.
  function pendingSetup(all) {
    try {
      var p = JSON.parse(window.localStorage.getItem(SETUP_KEY) || 'null');
      if (!p || !p.id || Date.now() - p.at > SETUP_KEEP_MS) return null;
      for (var i = 0; i < all.length; i++) if (all[i].id === p.id && all[i].status !== 'verified') return p.id;
    } catch (e) { /* ignore */ }
    return null;
  }
  function rememberSetup(id) {
    try {
      if (id) window.localStorage.setItem(SETUP_KEY, JSON.stringify({ id: id, at: Date.now() }));
      else window.localStorage.removeItem(SETUP_KEY);
    } catch (e) { /* ignore */ }
  }
  // Removes setups that were started and never finished (a finished one can only be removed after its code).
  function dropUnfinished(all) {
    var p = Promise.resolve();
    all.forEach(function (f) {
      if (f.status === 'verified') return;
      p = p.then(function () { return sb.auth.mfa.unenroll({ factorId: f.id }); }).catch(function () {});
    });
    return p;
  }
  function enroll(retry) {
    var name = 'Authenticator · ' + fmt(Date.now()) + (retry ? ' · ' + Math.random().toString(36).slice(2, 5) : '');
    return sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: name, issuer: ISSUER }).then(function (r) {
      if (!retry && isErr(r.error, 'mfa_factor_name_conflict', /friendly name/i)) return enroll(true);
      return r;
    });
  }

  // Setup screen: no authenticator on the account yet.
  // 'ok' = set up and this device confirmed, 'skip' = "Not now", 'out' = sign out, 'again' = check the account again.
  function showSetup(all, canSkip) {
    return new Promise(function (resolve) {
      var scr = openScreen(
        '<form class="ma-card" novalidate>' +
          '<p class="ma-app">' + esc(opts.app || 'meshari.app') + '</p>' +
          '<h1 class="ma-h">Set up your authenticator</h1>' +
          '<p class="ma-sub">One time only. After this, a new device needs your password and a 6-digit code from your authenticator.</p>' +
          '<div class="ma-setup"><p class="ma-hint">Preparing…</p></div>' +
          '<p class="ma-err" role="alert"></p>' +
          (canSkip ? '<button class="ma-link" type="button" data-act="skip">Not now</button>' : '') +
          '<button class="ma-link" type="button" data-act="out">Sign out</button>' +
        '</form>');
      var form = scr.querySelector('form'), box = scr.querySelector('.ma-setup'), err = scr.querySelector('.ma-err');
      var factorId = null, secret = '', closed = false;
      var ua = navigator.userAgent;
      var apple = /iPhone|iPad|Macintosh/.test(ua);
      // On a phone or tablet the QR code can't be scanned from its own screen, so the link comes first there.
      var handheld = /iPhone|iPad|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

      function finish(res) {
        if (closed) return;
        closed = true;
        var tidy = Promise.resolve();
        if (res === 'ok') rememberSetup(null);
        else if (factorId && res !== 'again') { // left unfinished: remove it so the next setup starts clean
          rememberSetup(null);
          tidy = sb.auth.mfa.unenroll({ factorId: factorId }).catch(function () {});
        }
        tidy.then(function () { scr.done(); resolve(res); });
      }

      function fail(e) {
        if (sessionGone(e)) return finish('out');
        if (isErr(e, 'insufficient_aal', /aal2 required/i)) return finish('again'); // an authenticator was set up meanwhile
        var m = (e && e.message) || '';
        box.innerHTML = '<button class="ma-alt" type="button" data-act="fresh">Try again</button>';
        err.textContent = (!e || e.name === 'AuthRetryableFetchError' || /fetch|network/i.test(m)) ? 'No connection. Try again.'
          : isErr(e, 'mfa_totp_enroll_not_enabled', /enroll is disabled/i) ? 'Authenticator setup is switched off in Supabase.'
          : (m || 'Could not start the setup.');
      }

      // Checks the code against this screen's key first. If that isn't it, the code may come from a key made on
      // another open setup screen of the same account (the newest one replaces the others), so those are tried too.
      // 'missing' = this screen's key no longer exists and nothing else took the code: show a fresh QR code.
      function check(code) {
        return verifyCode(factorId ? [factorId] : [], code).then(function (res) {
          if (res === 'ok' || res === 'out') return res;
          return sb.auth.mfa.listFactors().then(function (f) {
            if (f.error) return sessionGone(f.error) ? 'out' : (res === 'missing' ? codeProblem(null) : res);
            var now = (f.data && f.data.all) || [];
            var mine = now.some(function (x) { return x.id === factorId; });
            var others = now.filter(function (x) { return x.factor_type === 'totp' && x.id !== factorId; })
              .map(function (x) { return x.id; });
            var set = ((f.data && f.data.totp) || []).length > 0; // an authenticator was finished on another screen
            if (!others.length) return mine ? hint(res) : 'missing';
            return verifyCode(others, code).then(function (r2) {
              if (r2 === 'ok' || r2 === 'out') return r2;
              if (set) return 'again';
              return mine ? hint(res === 'missing' ? r2 : res) : 'missing';
            });
          }, function () { return res === 'missing' ? codeProblem(null) : res; });
        });
      }
      function hint(res) {
        return res === WRONG ? 'That code didn’t match. Check your authenticator has the code from this screen, not an earlier one.' : res;
      }
      function done(res) {
        if (res === 'missing') return fresh(true);
        finish(res);
      }

      // Step 2 only: the authenticator was already added before the page reloaded.
      function resume(id) {
        factorId = id;
        box.innerHTML =
          '<p class="ma-step">Already added ' + esc(ISSUER) + ' to your authenticator?</p>' +
          '<p class="ma-hint">Enter the 6-digit code it shows now.</p>' +
          CODE_INPUT +
          '<button class="ma-btn" type="submit">Turn on</button>' +
          '<button class="ma-alt" type="button" data-act="fresh" style="margin:14px 0 0">Start again with a new QR code</button>';
        wireCode(scr, check, 'Turn on', done, true);
      }

      // `replaced`: this screen's QR code stopped working because a newer one was made; say so above the new one.
      function fresh(replaced) {
        factorId = null; secret = '';
        rememberSetup(null);
        err.textContent = '';
        box.innerHTML = '<p class="ma-hint">Preparing…</p>';
        var note = replaced === true
          ? '<p class="ma-note">That QR code was replaced by a newer one, so it stopped working. Here is a new one: add it to your ' +
            'authenticator in place of the earlier one, then enter its code.</p>'
          : '';
        // The half-made setups to clear are read fresh when this screen has been open for a while.
        (replaced === true ? sb.auth.mfa.listFactors().then(function (f) { all = (f.data && f.data.all) || all; }, function () {}) : Promise.resolve())
        .then(function () { return dropUnfinished(all); }).then(function () { all = []; return enroll(); }).then(function (r) {
          if (closed) return;
          if (r.error || !r.data || !r.data.totp) return fail(r.error);
          factorId = r.data.id;
          secret = r.data.totp.secret || '';
          rememberSetup(factorId);
          all = [{ id: factorId, status: 'unverified' }];
          // Supabase sends the QR code as SVG text behind a data-URL prefix; encode it so every browser draws it.
          var qr = String(r.data.totp.qr_code || ''), cut = qr.indexOf('<');
          var img = cut >= 0 ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qr.slice(cut)) : '';
          var uri = r.data.totp.uri || '';
          var pic = img ? '<img class="ma-qr" alt="QR code to scan with your authenticator app" src="' + esc(img) + '">' : '';
          var link = /^otpauth:\/\//.test(uri)
            ? '<a class="ma-alt" data-act="open" href="' + esc(uri) + '">' + (apple ? 'Add to Passwords on this device' : 'Open in the authenticator on this device') + '</a>'
            : '';
          box.innerHTML = note +
            '<p class="ma-step">1 · Add ' + esc(ISSUER) + ' to your authenticator</p>' +
            (handheld && link
              ? link + (pic ? '<p class="ma-hint">Or scan this QR code from another device:</p>' + pic : '') +
                '<p class="ma-hint">Or enter this setup key by hand:</p>'
              : pic + link + '<p class="ma-hint">Scan the QR code with your phone, or enter this setup key by hand:</p>') +
            '<div class="ma-key"><code>' + esc(secret.replace(/(.{4})(?=.)/g, '$1 ')) + '</code>' +
              '<button class="ma-sm" type="button" data-act="copy">Copy</button></div>' +
            '<p class="ma-step">2 · Enter the 6-digit code it shows</p>' +
            CODE_INPUT +
            '<button class="ma-btn" type="submit">Turn on</button>';
          wireCode(scr, check, 'Turn on', done, false);
        }).catch(function () { if (!closed) fail(null); });
      }

      form.onsubmit = function (e) { e.preventDefault(); };
      scr.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'skip') return finish('skip');
        if (act === 'out') return finish('out');
        if (act === 'fresh') return fresh();
        if (act === 'copy') {
          var done = function () { b.textContent = 'Copied'; setTimeout(function () { if (b.isConnected) b.textContent = 'Copy'; }, 2000); };
          try { navigator.clipboard.writeText(secret).then(done, function () {}); } catch (x) { /* select it by hand */ }
        }
      });

      var pending = pendingSetup(all);
      if (pending) resume(pending); else fresh();
    });
  }

  // Makes sure this device has passed the code.
  // 'ok'      = passed (now or earlier)
  // 'skip'    = no authenticator set up yet and "Not now" was chosen (offered only while the database does not require the code)
  // 'offline' = could not check; the app starts and shows its own offline screen
  // 'out'     = the sign-in is gone or "Sign out" was chosen: back to the sign-in screen
  function secondStep() {
    return sb.auth.mfa.getAuthenticatorAssuranceLevel().then(function (r) {
      if (r.data && r.data.currentLevel === 'aal2') return 'ok';
      return sb.auth.mfa.listFactors().then(function (f) {
        if (f.error) return sessionGone(f.error) ? 'out' : 'offline';
        var totp = (f.data && f.data.totp) || [];
        var all = (f.data && f.data.all) || [];
        // false here = the session is fine but the database already insists on the code, so the setup can't be skipped.
        var screen = totp.length ? showCode(totp)
          : sb.rpc('meshari_session_active').then(function (a) { return a.data === false; }, function () { return false; })
              .then(function (required) { return showSetup(all, !required); });
        return screen.then(function (res) { return res === 'again' ? secondStep() : res; });
      });
    }).catch(function () { return 'offline'; });
  }

  // ---------- Devices panel ----------
  function openDevices() {
    if (!sb) return;
    ensureStyles();
    var sheet = node('ma-root ma-sheet',
      '<div class="ma-panel" role="dialog" aria-modal="true" aria-label="Devices">' +
        '<div class="ma-top"><h2 class="ma-h" style="margin:0">Devices</h2><button class="ma-x" data-act="close">Done</button></div>' +
        '<p class="ma-sub" style="margin-bottom:10px">These devices open your apps without a password. Sign out any you don’t recognise.</p>' +
        '<div class="ma-list"><p class="ma-meta">Loading…</p></div>' +
        '<div class="ma-foot">' +
          '<button class="ma-sm ma-danger" data-act="others">Sign out all other devices</button>' +
          '<button class="ma-sm" data-act="self">Sign out this device</button>' +
        '</div>' +
      '</div>');
    document.body.appendChild(sheet);
    var list = sheet.querySelector('.ma-list');

    function render() {
      return sb.rpc('meshari_devices_list').then(function (r) {
        if (r.error) { list.innerHTML = '<p class="ma-err">' + esc(r.error.message) + '</p>'; return; }
        var rows = r.data || [];
        if (!rows.length) { list.innerHTML = '<p class="ma-meta">No devices found.</p>'; return; }
        list.innerHTML = rows.map(function (d) {
          return '<div class="ma-dev" data-sid="' + esc(d.session_id) + '">' +
            '<div class="ma-dev-name"><span class="ma-n">' + esc(d.name) + '</span>' +
              (d.is_current ? '<span class="ma-chip">This device</span>' : '') + '</div>' +
            '<div class="ma-meta">Last active ' + esc(fmt(d.last_active_at)) + (d.last_app ? ' · ' + esc(d.last_app) : '') +
              '<br>Signed in ' + esc(fmt(d.signed_in_at)) + (d.ip ? ' · IP ' + esc(d.ip) : '') + '</div>' +
            '<div class="ma-acts"><button class="ma-sm" data-act="rename">Rename</button>' +
              (d.is_current ? '' : '<button class="ma-sm ma-danger" data-act="revoke">Sign out</button>') + '</div>' +
          '</div>';
        }).join('');
      });
    }

    function close() {
      sheet.remove();
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);

    // Two taps to confirm anything destructive (no browser pop-ups)
    function confirmed(btn, label) {
      if (btn.classList.contains('ma-armed')) return true;
      var orig = btn.textContent;
      btn.classList.add('ma-armed');
      btn.textContent = label;
      setTimeout(function () {
        if (btn.isConnected && !btn.disabled) { btn.classList.remove('ma-armed'); btn.textContent = orig; }
      }, 3500);
      return false;
    }

    sheet.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.matches('.ma-dev .ma-input')) {
        e.preventDefault();
        var save = e.target.closest('.ma-dev').querySelector('[data-act="save"]');
        if (save) save.click();
      }
    });

    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) return close();
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var row = btn.closest('.ma-dev');
      var sid = row ? row.getAttribute('data-sid') : null;

      if (act === 'close') return close();

      if (act === 'rename') {
        var input = document.createElement('input');
        input.className = 'ma-input';
        input.maxLength = 60;
        input.value = row.querySelector('.ma-n').textContent;
        input.style.margin = '10px 0 0';
        var acts = row.querySelector('.ma-acts');
        acts.innerHTML = '<button class="ma-sm" data-act="save">Save</button><button class="ma-sm" data-act="cancel">Cancel</button>';
        row.insertBefore(input, acts);
        input.focus();
        input.select();
        return;
      }
      if (act === 'cancel') return render();
      if (act === 'save') {
        var v = row.querySelector('.ma-input').value.trim();
        if (!v) return;
        btn.disabled = true;
        return sb.rpc('meshari_rename_device', { p_session: sid, p_name: v }).then(render);
      }
      if (act === 'revoke') {
        if (!confirmed(btn, 'Tap again to sign out')) return;
        btn.disabled = true;
        return sb.rpc('meshari_revoke_device', { p_session: sid }).then(render);
      }
      if (act === 'others') {
        if (!confirmed(btn, 'Tap again to sign out all others')) return;
        btn.disabled = true;
        return sb.auth.signOut({ scope: 'others' }).then(function () {
          btn.disabled = false;
          btn.classList.remove('ma-armed');
          btn.textContent = 'Sign out all other devices';
          return render();
        });
      }
      if (act === 'self') {
        if (!confirmed(btn, 'Tap again to sign out here')) return;
        btn.disabled = true;
        return signOut();
      }
    });

    render();
  }

  // ---------- Sign out this device only ----------
  function signOut() {
    if (!sb) return Promise.resolve();
    leaving = true;
    return localSignOut().then(function () { location.reload(); });
  }

  // ---------- Keep watching ----------
  function watch() {
    sb.auth.onAuthStateChange(function (event) {
      if (event === 'SIGNED_OUT') setTimeout(reload, 0);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < RECHECK_MS) return;
      sb.auth.getSession().then(function (r) {
        if (!r.data.session) return reload();
        return touch().then(function (ok) {
          if (ok === false) return localSignOut().then(reload);
        });
      });
    });
  }

  // ---------- Start ----------
  // Password (new device) -> authenticator code (once per device) -> device check. Returns the session.
  function gate() {
    return sb.auth.getSession().then(function (r) {
      return (r.data && r.data.session) || showSignIn();
    }).then(function () {
      return secondStep();
    }).then(function (step) {
      if (step === 'out') return localSignOut().then(gate);
      api.code = step;
      return touch().then(function (ok) {
        if (ok === false) return localSignOut().then(gate); // signed out from another device
        return sb.auth.getSession().then(function (r) {
          return (r.data && r.data.session) || gate();
        });
      });
    });
  }

  var started = null;
  function start(options) {
    if (started) return started;
    opts = options || {};
    started = Promise.all([domReady(), loadSupabase()]).then(function () {
      migrateOldSession();
      sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: {
          storage: storage,
          storageKey: STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });
      api.client = sb;
      return gate();
    }).then(function (session) {
      api.user = session.user;
      watch();
      return { sb: sb, user: session.user };
    });
    return started;
  }

  var api = {
    version: '1.2.2',
    storageMode: storageMode, // 'shared-cookie' | 'home-screen' | 'local'
    code: null, // after start(): 'ok' (this device passed the authenticator code) | 'skip' | 'offline'
    start: start,
    openDevices: openDevices,
    signOut: signOut,
    client: null,
    user: null
  };
  window.MeshariAuth = api;
})();
