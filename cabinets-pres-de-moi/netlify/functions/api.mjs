// API "Cabinets près de moi" — Netlify Functions (v2) + Netlify Blobs
// Routes : /api/cabinets, /api/photo/:id, /api/slots, /api/rdv, /api/login, /api/me
import { getStore } from "@netlify/blobs";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const config = { path: "/api/*" };

const SEED = [
  { id: "c1", nom: "Chaima", spec: "Kinésithérapeute", lat: 36.808804, lng: 10.086641, tel: "22568584", adr: "Rue Ibn Abi Dhiaf, Manouba", photo: "" },
  { id: "c2", nom: "Alibeji", spec: "Infirmier", lat: 36.812293, lng: 10.085907, tel: "58468558", adr: "Rue Ibn Abi Salem, Cité Ettahrir", photo: "" },
  { id: "c3", nom: "Feten", spec: "Infirmier", lat: 36.812976, lng: 10.087604, tel: "85256854", adr: "Rue Ibn Abi Ali, Manouba", photo: "" },
  { id: "c4", nom: "Mouhib", spec: "Kinésithérapeute", lat: 36.814041, lng: 10.090984, tel: "22568887", adr: "Rue Hattab, Manouba", photo: "" },
  { id: "c5", nom: "Chaima", spec: "Opticien", lat: 36.814041, lng: 10.090975, tel: "33601022", adr: "Rue Ibn Fehim, Manouba", photo: "" },
];
const SLOTS = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00"];
const ID_RE = /^[a-zA-Z0-9-]{1,40}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
const fail = (status, error) => json({ error }, status);

// ---------- Authentification administrateur ----------
const secret = () => process.env.AUTH_SECRET || process.env.ADMIN_PASSWORD || "";
const sign = (p) => createHmac("sha256", secret()).update(p).digest("base64url");
const sha = (s) => createHash("sha256").update(String(s)).digest();

function makeToken() {
  const p = Buffer.from(JSON.stringify({ exp: Date.now() + 7 * 24 * 3600 * 1000 })).toString("base64url");
  return p + "." + sign(p);
}
function checkToken(t) {
  if (!t || !secret()) return false;
  const [p, sig] = String(t).split(".");
  if (!p || !sig) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(p));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(p, "base64url").toString()).exp > Date.now(); } catch { return false; }
}
const isAdmin = (req) => checkToken((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));

// ---------- Données ----------
const cabStore = () => getStore("cabinets");
const photoStore = () => getStore("photos");
const rdvStore = () => getStore("rdv");

async function readCabs() {
  const st = cabStore();
  let list = await st.get("list", { type: "json" });
  if (!Array.isArray(list)) {
    list = SEED;
    await st.setJSON("list", list);
  }
  return list;
}

function cleanCab(b, id) {
  if (!b || typeof b !== "object") return null;
  const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const num = (v, min, max) => (v === null || v === "" || v === undefined ? null : Number.isFinite(+v) && +v >= min && +v <= max ? +v : NaN);
  const c = {
    id,
    nom: str(b.nom, 80),
    spec: str(b.spec, 40),
    tel: str(b.tel, 8),
    adr: str(b.adr, 160),
    lat: num(b.lat, -90, 90),
    lng: num(b.lng, -180, 180),
    photo: str(b.photo, 120),
  };
  if (!c.nom || !c.spec || !/^\d{8}$/.test(c.tel) || !c.adr) return null;
  if (Number.isNaN(c.lat) || Number.isNaN(c.lng) || (c.lat === null) !== (c.lng === null)) return null;
  if (c.photo && !c.photo.startsWith("/api/photo/")) c.photo = "";
  return c;
}

const slotKey = (cab, date, slot) => `s_${cab}_${date}_${slot.replace(":", "")}`;
const tunisToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Tunis" });

// ---------- Routeur ----------
export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
  const seg = path.split("/");
  const m = req.method;
  let body = null;
  if (m === "POST" || m === "PUT" || m === "DELETE") {
    try { body = await req.json(); } catch { body = null; }
  }

  try {
    // --- Login / session ---
    if (path === "login" && m === "POST") {
      if (!secret()) return fail(503, "ADMIN_PASSWORD non configuré");
      await new Promise((r) => setTimeout(r, 400));
      const ok = process.env.ADMIN_PASSWORD && body && typeof body.password === "string" &&
        timingSafeEqual(sha(body.password), sha(process.env.ADMIN_PASSWORD));
      return ok ? json({ token: makeToken() }) : fail(401, "Mot de passe incorrect");
    }
    if (path === "me" && m === "GET") return isAdmin(req) ? json({ ok: true }) : fail(401, "Non autorisé");

    // --- Cabinets ---
    if (path === "cabinets" && m === "GET") return json({ cabs: await readCabs() });
    if (seg[0] === "cabinets" && seg[1] && ID_RE.test(seg[1])) {
      if (!isAdmin(req)) return fail(401, "Non autorisé");
      const id = seg[1];
      if (m === "PUT") {
        const c = cleanCab(body, id);
        if (!c) return fail(400, "Données invalides");
        const list = await readCabs();
        const i = list.findIndex((x) => x.id === id);
        if (i >= 0) list[i] = c; else list.push(c);
        await cabStore().setJSON("list", list);
        return json({ ok: true, cab: c });
      }
      if (m === "DELETE") {
        const list = (await readCabs()).filter((x) => x.id !== id);
        await cabStore().setJSON("list", list);
        try { await photoStore().delete(id); } catch {}
        return json({ ok: true });
      }
    }

    // --- Photos ---
    if (seg[0] === "photo" && seg[1] && ID_RE.test(seg[1])) {
      const id = seg[1];
      if (m === "GET") {
        const raw = await photoStore().get(id, { type: "text" });
        const mt = raw && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(raw);
        if (!mt) return fail(404, "Photo introuvable");
        return new Response(Buffer.from(mt[2], "base64"), {
          headers: { "Content-Type": mt[1], "Cache-Control": "public, max-age=300" },
        });
      }
      if (m === "PUT") {
        if (!isAdmin(req)) return fail(401, "Non autorisé");
        const d = body && body.data;
        if (typeof d !== "string" || d.length > 400000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d))
          return fail(400, "Image invalide ou trop lourde");
        await photoStore().set(id, d);
        return json({ ok: true, url: `/api/photo/${id}?v=${Date.now()}` });
      }
    }

    // --- Créneaux pris (public, sans données personnelles) ---
    if (path === "slots" && m === "GET") {
      const cab = url.searchParams.get("cab") || "", date = url.searchParams.get("date") || "";
      if (!ID_RE.test(cab) || !DATE_RE.test(date)) return fail(400, "Paramètres invalides");
      const { blobs } = await rdvStore().list({ prefix: `s_${cab}_${date}_` });
      const taken = blobs.map((b) => b.key.slice(-4)).map((t) => t.slice(0, 2) + ":" + t.slice(2));
      return json({ taken });
    }

    // --- Rendez-vous ---
    if (path === "rdv") {
      if (m === "POST") {
        const { cab, date, slot, name, phone } = body || {};
        if (!ID_RE.test(String(cab)) || !DATE_RE.test(String(date)) || !SLOTS.includes(slot)) return fail(400, "Créneau invalide");
        const nm = typeof name === "string" ? name.trim().slice(0, 60) : "";
        if (nm.length < 2 || !/^\d{8}$/.test(String(phone))) return fail(400, "Nom ou téléphone invalide");
        const today = tunisToday();
        const max = new Date(Date.now() + 60 * 86400000).toLocaleDateString("en-CA", { timeZone: "Africa/Tunis" });
        if (date <= today || date > max) return fail(400, "Date non disponible");
        const c = (await readCabs()).find((x) => x.id === cab);
        if (!c) return fail(404, "Cabinet introuvable");
        const token = randomBytes(16).toString("hex");
        const key = slotKey(cab, date, slot);
        const r = await rdvStore().setJSON(
          key,
          { cab, cabNom: c.nom, spec: c.spec, date, slot, name: nm, phone: String(phone), tk: token, created: new Date().toISOString() },
          { onlyIfNew: true }
        );
        if (r && r.modified === false) return fail(409, "Créneau déjà pris");
        return json({ ok: true, key, token });
      }
      if (m === "DELETE") {
        const key = body && typeof body.key === "string" ? body.key : "";
        if (!/^s_[a-zA-Z0-9-]{1,40}_\d{4}-\d{2}-\d{2}_\d{4}$/.test(key)) return fail(400, "Clé invalide");
        const st = rdvStore();
        const cur = await st.get(key, { type: "json" });
        if (!cur) return fail(404, "Rendez-vous introuvable");
        const owner = typeof body.token === "string" && body.token.length === cur.tk.length &&
          timingSafeEqual(Buffer.from(body.token), Buffer.from(cur.tk));
        if (!owner && !isAdmin(req)) return fail(401, "Non autorisé");
        await st.delete(key);
        return json({ ok: true });
      }
      if (m === "GET") {
        if (!isAdmin(req)) return fail(401, "Non autorisé");
        const st = rdvStore();
        const { blobs } = await st.list({ prefix: "s_" });
        const items = (await Promise.all(blobs.map(async (b) => {
          const v = await st.get(b.key, { type: "json" });
          if (!v) return null;
          const { tk, ...rest } = v;
          return { key: b.key, ...rest };
        }))).filter(Boolean).sort((a, b) => (a.date + a.slot < b.date + b.slot ? -1 : 1));
        return json({ items });
      }
    }

    return fail(404, "Route inconnue");
  } catch (e) {
    console.error(e);
    return fail(500, "Erreur serveur");
  }
};
