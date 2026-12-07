// Fonction serveur : reçoit l'audio du téléphone et le transmet à Voxtral (Mistral).
// La clé Mistral reste sur le serveur : elle n'est jamais envoyée au téléphone.
import { json, verifierCode } from "./_commun.js";

const TAILLE_MAX = 5 * 1024 * 1024; // 5 Mo, largement assez pour une phrase

export async function POST(request) {
  const refus = verifierCode(request);
  if (refus) return refus;

  const type = request.headers.get("content-type") || "audio/mp4";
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

  if (!rep.ok) {
    const detail = await rep.text();
    return json({ erreur: `Mistral a répondu ${rep.status}`, detail: detail.slice(0, 300) }, 502);
  }
  const data = await rep.json();
  return json({ texte: (data.text || "").trim() });
}
