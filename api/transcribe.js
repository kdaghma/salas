// Fonction serveur : reçoit l'audio du téléphone et le transmet à Voxtral (Mistral).
// La clé Mistral reste sur le serveur : elle n'est jamais envoyée au téléphone.
import { json, verifierCode, tropGros, erreurMistral, limiterDebit } from "./_commun.js";

const TAILLE_MAX = 5 * 1024 * 1024; // 5 Mo, largement assez pour une phrase

export async function POST(request) {
  const refus = verifierCode(request) || limiterDebit(request) || tropGros(request, TAILLE_MAX);
  if (refus) return refus;

  // Seuls les formats audio du micro sont acceptés
  const type = (request.headers.get("content-type") || "audio/mp4").split(";")[0].trim().toLowerCase();
  if (!["audio/mp4", "audio/webm", "audio/mpeg", "audio/x-m4a", "audio/aac"].includes(type)) return json({ erreur: "Format audio non accepté" }, 415);
  const audio = await request.arrayBuffer();
  if (audio.byteLength === 0) return json({ erreur: "Audio vide" }, 400);
  if (audio.byteLength > TAILLE_MAX) return json({ erreur: "Audio trop long" }, 413);

  const extension = type.includes("webm") ? "webm" : "m4a";
  const form = new FormData();
  form.append("model", "voxtral-mini-latest");
  form.append("language", "fr");
  form.append("file", new Blob([audio], { type }), `parole.${extension}`);

  const rep = await fetch("https://api.mistral.ai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.MISTRAL_API_KEY}` },
    body: form,
  });

  if (!rep.ok) return erreurMistral(rep);
  const data = await rep.json();
  return json({ texte: String(data.text || "").trim().slice(0, 500) });
}
