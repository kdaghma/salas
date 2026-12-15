// Codes PIN : PBKDF2 avec sel aléatoire (jamais stockés en clair), et blocage après 5 échecs.
import { changer, lireMagasin } from "./magasin.js";

const ITERATIONS = 150000;
const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deB64 = (texte) => Uint8Array.from(atob(texte), (c) => c.charCodeAt(0));

async function deriver(pin, sel, iterations) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations }, cle, 256);
}

export async function hacherPin(pin) {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(sel)}$${b64(await deriver(pin, sel, ITERATIONS))}`;
}

// Comparaison en temps constant
export async function verifierPin(pin, stocke) {
  const [algo, iterations, sel, attendu] = String(stocke || "").split("$");
  if (algo !== "pbkdf2") return false;
  const obtenu = new Uint8Array(await deriver(pin, deB64(sel), Number(iterations)));
  const ref = deB64(attendu);
  let diff = obtenu.length ^ ref.length;
  for (let i = 0; i < Math.min(obtenu.length, ref.length); i++) diff |= obtenu[i] ^ ref[i];
  return diff === 0;
}

// Après 5 échecs : attente de 30 s, doublée à chaque nouvel échec (15 min au plus)
export const attenteRestante = (id) => Math.max(0, (lireMagasin().verrous[id]?.jusqua || 0) - Date.now());
export function noterEchec(id) {
  const v = { echecs: 0, jusqua: 0, ...(lireMagasin().verrous[id] || {}) };
  v.echecs += 1;
  if (v.echecs >= 5) v.jusqua = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (v.echecs - 5));
  changer((m) => ({ verrous: { ...m.verrous, [id]: v } }));
  return v.echecs;
}
export function effacerEchecs(id) {
  changer((m) => { const verrous = { ...m.verrous }; delete verrous[id]; return { verrous }; });
}
