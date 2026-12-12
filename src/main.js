import "./styles.css";
import { supabase } from "./supabase.js";
import { startApp } from "./app.js";

const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Sign in once per device with email + password (Supabase keeps the session).
// After that the app opens straight away on that device until you sign out there.

// The 4-digit passcode was removed (Dec 2026): clear what older versions left on this device.
try { ["dc-passcode", "dc-passcode-tries"].forEach((k) => localStorage.removeItem(k)); } catch {}

async function boot() {
  if (!supabase) return startApp({ supabase: null, userId: null }); // demo mode

  const { data } = await supabase.auth.getSession();
  let userId = data.session?.user.id;
  // Offline and the saved sign-in couldn't be refreshed: open with the data cached on this device.
  if (!userId && !navigator.onLine) userId = localStorage.getItem("dc-last-user");
  if (userId) return begin(userId);

  showLogin();
  const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
    if (event === "SIGNED_IN" && s) {
      sub.subscription.unsubscribe();
      begin(s.user.id);
    }
  });
}

function begin(userId) {
  localStorage.setItem("dc-last-user", userId);
  startApp({ supabase, userId });
}

function showLogin(email = localStorage.getItem("dc-email") || "", error = "") {
  app.innerHTML =
    '<header class="head"><div><div class="eyebrow">Daily Compass</div><h1>Sign in</h1></div></header>' +
    '<form class="card" id="login">' +
    '<div class="field"><label for="l-email">Email</label><input type="email" id="l-email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required value="' + esc(email) + '"></div>' +
    '<div class="field"><label for="l-pass">Password</label><input type="password" id="l-pass" autocomplete="current-password" required></div>' +
    '<button class="btn" id="l-go">Sign in</button>' +
    '<p class="muted" style="margin:0;font-size:13px">You only need this the first time on each device. After that the app opens straight away.</p>' +
    (error ? '<div class="notice" role="alert">' + esc(error) + "</div>" : "") +
    "</form>";

  const go = document.getElementById("l-go");
  document.getElementById(email ? "l-pass" : "l-email").focus();

  document.getElementById("login").addEventListener("submit", async (e) => {
    e.preventDefault();
    email = document.getElementById("l-email").value.trim().toLowerCase();
    const password = document.getElementById("l-pass").value;
    go.disabled = true;
    go.textContent = "Checking…";
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return showLogin(email, /invalid login/i.test(error.message) ? "Wrong email or password." : error.message);
    localStorage.setItem("dc-email", email);
    // On success, onAuthStateChange (above) opens the app.
  });
}

boot();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js");
}
