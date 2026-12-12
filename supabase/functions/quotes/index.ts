// Supabase Edge Function "quotes" (project "Meshari Applications", shared by Daily Compass and Portfolio)
// Returns the latest price for each ticker, from Yahoo Finance (free, no key, about 15 minutes delayed, unofficial).
// Request:  POST { "symbols": ["MSFT", "SPUS", "NBK.KW"] }
// Response: { "MSFT": { "price": 457.6, "currency": "USD", "time": 1791576000 }, ... }
// Kuwait stocks (".KW") come back in fils (currency "KWF"); the apps divide by 1000.
// Access: verify_jwt is on (a signed-in user's token is required), and the device must still be trusted
// (public.meshari_session_active()), so a signed-out device loses access at once.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function publishableKey(req: Request): string {
  const sent = req.headers.get("apikey");
  if (sent) return sent;
  try {
    return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default ?? "";
  } catch {
    return "";
  }
}

// true only for a signed-in user on a device that hasn't been signed out
async function trustedDevice(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization");
  if (!auth) return false;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/meshari_session_active`, {
    method: "POST",
    headers: { apikey: publishableKey(req), authorization: auth, "content-type": "application/json" },
    body: "{}",
  });
  return res.ok && (await res.json()) === true;
}

async function quote(symbol: string) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) return null;
  const meta = (await res.json())?.chart?.result?.[0]?.meta;
  if (!meta || typeof meta.regularMarketPrice !== "number") return null;
  return { price: meta.regularMarketPrice, currency: meta.currency, time: meta.regularMarketTime };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!(await trustedDevice(req).catch(() => false))) return json({ error: "Not signed in on a trusted device" }, 401);

  const body = await req.json().catch(() => ({}));
  const symbols: string[] = [...new Set<string>((Array.isArray(body.symbols) ? body.symbols : []).map(String))]
    .filter((s) => /^[A-Za-z0-9.=^-]{1,20}$/.test(s))
    .slice(0, 100);

  const out: Record<string, unknown> = {};
  // A few at a time, to stay polite to Yahoo.
  for (let i = 0; i < symbols.length; i += 5) {
    await Promise.all(symbols.slice(i, i + 5).map(async (s) => {
      try {
        const q = await quote(s);
        if (q) out[s] = q;
      } catch {
        // skip this symbol; the app keeps its last known price
      }
    }));
  }
  return json(out);
});
