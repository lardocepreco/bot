// Lê as visualizações de cada post na prévia pública do canal (t.me/s/<canal>).
// A Bot API não informa visualizações de posts; a página pública mostra.
export async function visualizacoesDoCanal(canal) {
  const nome = canal.replace(/^@/, "");
  const r = await fetch(`https://t.me/s/${nome}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; LarDocePrecoBot/1.0)" } });
  if (!r.ok) return {};
  const html = await r.text();
  const mapa = {};
  const re = /data-post="[^"/]+\/(\d+)"[\s\S]*?tgme_widget_message_views">([^<]+)</g;
  for (let m; (m = re.exec(html)); ) mapa[m[1]] = paraNumero(m[2].trim());
  return mapa;
}

function paraNumero(t) {
  const m = t.match(/^([\d.,]+)\s*([KM])?$/i);
  if (!m) return 0;
  const base = parseFloat(m[1].replace(",", "."));
  return Math.round(base * (m[2]?.toUpperCase() === "M" ? 1e6 : m[2] ? 1e3 : 1));
}
