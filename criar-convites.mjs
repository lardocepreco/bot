// Cria um link de convite do Telegram para cada origem de tráfego (TikTok, YouTube...).
// O Telegram registra por qual convite cada pessoa entrou, e o bot conta as entradas por origem.
// Os links são públicos (vão na página da bio) e ficam em config/convites.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { carregarEnv, exigir, PASTA_BOT } from "./lib/env.mjs";

carregarEnv();
const ORIGENS = { tt: "TikTok", yt: "YouTube", ig: "Instagram", pin: "Pinterest", kw: "Kwai", bio: "Bio direta", meta: "Meta Ads", wa: "WhatsApp" };
const arq = path.join(PASTA_BOT, "config", "convites.json");
const atuais = existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")) : {};
const config = JSON.parse(readFileSync(path.join(PASTA_BOT, "config", "bot.json"), "utf8"));

for (const [codigo, nome] of Object.entries(ORIGENS)) {
  if (atuais[codigo]) { console.log(`${codigo}: já existe`); continue; }
  const r = await fetch(`https://api.telegram.org/bot${exigir("TELEGRAM_BOT_TOKEN")}/createChatInviteLink`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: config.canal_telegram, name: `origem:${codigo} (${nome})` }),
  });
  const d = await r.json();
  if (!d.ok) { console.log(`${codigo}: falhou ${d.description}`); continue; }
  atuais[codigo] = { nome, link: d.result.invite_link };
  console.log(`${codigo}: ${d.result.invite_link}`);
}
writeFileSync(arq, JSON.stringify(atuais, null, 1));
