import "./styles.css";
import { startApp, showOffline } from "./app.js";

// Sign-in goes through the shared meshari.app module (public/meshari-auth.js, loaded in index.html):
// a new device asks for email + password once, then opens straight away until that device is signed out.
// On *.meshari.app one sign-in per device covers every app.

// The 4-digit passcode was removed (Dec 2026): clear what older versions left on this device.
try { ["dc-passcode", "dc-passcode-tries"].forEach((k) => localStorage.removeItem(k)); } catch {}

async function boot() {
  let r;
  try {
    r = await window.MeshariAuth.start({ app: "Daily Compass", accent: "#1D3461" });
  } catch (e) {
    console.error(e);
    return showOffline(); // e.g. offline at start; "Try again" reloads the page
  }
  startApp({ supabase: r.sb, userId: r.user.id });
}

boot();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js");
}
