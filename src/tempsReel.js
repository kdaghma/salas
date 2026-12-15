// Temps réel : écoute le canal Supabase du restaurant (WebSocket, sans bibliothèque).
// Le canal ne transporte qu'un numéro de version (« il y a du nouveau ») : le téléphone relit
// alors le carnet par /api/carnet. Aucune donnée du service ne passe par ce canal.
// Si la connexion tombe, elle se rouvre seule (1 s, 2 s, 4 s… 30 s au plus).
export function ecouter({ url, cle, canal, surMaj, surEtat }) {
  let ws = null;
  let battement = null;
  let ref = 0;
  let essai = 0;
  let arrete = false;
  let relance = null;

  const envoyer = (topic, event, payload) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
  };

  const ouvrir = () => {
    if (arrete) return;
    const adresse = `${url.replace(/^https:/, "wss:")}/realtime/v1/websocket?apikey=${encodeURIComponent(cle)}&vsn=1.0.0`;
    try { ws = new WebSocket(adresse); } catch { surEtat(false); return; }
    ws.onopen = () => {
      essai = 0;
      envoyer(`realtime:${canal}`, "phx_join", {
        config: { broadcast: { self: false, ack: false }, presence: { key: "" }, postgres_changes: [], private: false },
        // Ancienne clé publique (JWT « anon ») : envoyée aussi comme jeton d'accès
        ...(cle.startsWith("eyJ") ? { access_token: cle } : {}),
      });
      battement = setInterval(() => envoyer("phoenix", "heartbeat", {}), 25000);
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m?.event === "phx_reply" && m.topic === `realtime:${canal}`) surEtat(m.payload?.status === "ok");
      if (m?.event === "broadcast" && m.payload?.event === "maj") surMaj();
    };
    ws.onclose = () => {
      clearInterval(battement);
      surEtat(false);
      if (!arrete) relance = setTimeout(ouvrir, Math.min(30000, 1000 * 2 ** essai++));
    };
    ws.onerror = () => ws.close();
  };

  ouvrir();
  return () => { arrete = true; clearTimeout(relance); clearInterval(battement); ws?.close(); };
}
