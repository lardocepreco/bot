// Confere o token e o acesso ao canal, sem postar nada e sem imprimir o token.
import { readFileSync } from "node:fs";
import path from "node:path";
import { carregarEnv, PASTA_BOT } from "./lib/env.mjs";
import { infoDoChat, quemSouEu } from "./lib/telegram.mjs";

carregarEnv();
const config = JSON.parse(readFileSync(path.join(PASTA_BOT, "config", "bot.json"), "utf8"));
const eu = await quemSouEu();
console.log(`Bot: @${eu.username} (${eu.first_name})`);
const canal = await infoDoChat(config.canal_telegram);
console.log(`Canal: ${canal.title} · tipo ${canal.type} · id ${canal.id}`);
const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getChatMember`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ chat_id: config.canal_telegram, user_id: eu.id }),
});
const m = (await r.json()).result;
console.log(`Papel do bot no canal: ${m?.status} · pode postar: ${m?.can_post_messages ?? "?"} · pode editar: ${m?.can_edit_messages ?? "?"} · pode apagar: ${m?.can_delete_messages ?? "?"}`);
