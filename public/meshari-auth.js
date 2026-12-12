/*!
 * meshari-auth.js — shared sign-in and trusted devices for all meshari.app apps
 * v1.1.0 · Dec 2026
 *
 * Rule: a new device asks for email + password once. After that it opens without a password
 * until you sign it out (from any app: Devices panel), or sign out on the device itself.
 * On *.meshari.app the sign-in is shared by every app, so one sign-in per device covers them all.
 * iPhone/iPad Home Screen apps keep their sign-in in their own storage instead (v1.1), so a
 * Home Screen icon left unopened for 7+ days no longer asks for the password again.
 *
 * Use in each app:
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
  var SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.min.js';
  var STORAGE_KEY = 'meshari-auth';
  var OLD_KEY = 'sb-owrcahkigdriklkgvqha-auth-token'; // supabase-js default key used before v1
  var COOKIE_DOMAIN = 'meshari.app';
  var COOKIE_MAX_AGE = 400 * 24 * 60 * 60; // 400 days (browser maximum)
  var CHUNK = 3000; // cookie chunk size (browsers allow ~4 KB per cookie)
  var RECHECK_MS = 60 * 1000; // re-check device trust when the app comes back to the screen
  var TZ = 'Asia/Kuwait';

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
    '.ma-screen{position:fixed;inset:0;z-index:2147483000;background:var(--ma-bg);display:flex;align-items:center;justify-content:center;',
    'padding:24px 16px calc(24px + env(safe-area-inset-bottom));overflow:auto}',
    '.ma-card{width:100%;max-width:380px;background:var(--ma-card);border:1px solid var(--ma-line);border-radius:16px;padding:28px 22px}',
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
    '.ma-foot .ma-sm{padding:11px 12px}'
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
    ensureStyles();
    return new Promise(function (resolve) {
      var scr = node('ma-root ma-screen',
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
      document.body.appendChild(scr);
      var prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';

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
          return touch().then(function () {
            scr.remove();
            document.documentElement.style.overflow = prevOverflow;
            resolve(r.data.session);
          });
        }).catch(function () {
          btn.disabled = false; btn.textContent = 'Sign in';
          err.textContent = 'No connection. Try again.';
        });
      });
      setTimeout(function () { email.focus(); }, 50);
    });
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
      return sb.auth.getSession();
    }).then(function (r) {
      var session = r.data && r.data.session;
      if (!session) return null;
      return touch().then(function (ok) {
        if (ok === false) return localSignOut().then(function () { return null; });
        return session;
      });
    }).then(function (session) {
      return session || showSignIn();
    }).then(function (session) {
      api.user = session.user;
      watch();
      return { sb: sb, user: session.user };
    });
    return started;
  }

  var api = {
    version: '1.1.0',
    storageMode: storageMode, // 'shared-cookie' | 'home-screen' | 'local'
    start: start,
    openDevices: openDevices,
    signOut: signOut,
    client: null,
    user: null
  };
  window.MeshariAuth = api;
})();
