// Descobre o chat privado do dono (depois que ele manda "oi" para o bot) e grava TELEGRAM_CHAT_DONO no .env.
// Não imprime o token. Mostra só o primeiro nome de quem falou com o bot, para conferência.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { carregarEnv, PASTA_BOT } from "./lib/env.mjs";
import { atualizacoes, mensagem } from "./lib/telegram.mjs";

carregarEnv();
const arqEnv = path.join(PASTA_BOT, "..", ".env");
const msgs = (await atualizacoes()).map((u) => u.message).filter((m) => m?.chat?.type === "private");
if (!msgs.length) {
  console.log('Nenhuma mensagem privada encontrada. Mande "oi" para o bot no Telegram e rode de novo.');
  process.exit(1);
}
const ultima = msgs[msgs.length - 1];
console.log(`Mensagem privada de: ${ultima.from.first_name}`);
const jaTem = existsSync(arqEnv) && /^TELEGRAM_CHAT_DONO=/m.test(readFileSync(arqEnv, "utf8"));
if (jaTem) {
  console.log("TELEGRAM_CHAT_DONO já existe no .env; não alterei.");
} else {
  appendFileSync(arqEnv, `\nTELEGRAM_CHAT_DONO=${ultima.chat.id}\n`);
  console.log("TELEGRAM_CHAT_DONO gravado no .env.");
}
await mensagem(ultima.chat.id, "✅ Pronto! A partir de agora eu te mando aqui os rascunhos do WhatsApp, o resumo da noite e os alertas do Lar Doce Preço.");
console.log("Mensagem de confirmação enviada.");
