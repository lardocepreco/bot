// Envia para os Secrets do GitHub as 4 chaves que o bot usa, lendo do .env do projeto.
// Rode você mesmo: node bot/enviar-segredos.mjs   (os valores não aparecem na tela)
import { spawnSync } from "node:child_process";
import { carregarEnv, exigir } from "./lib/env.mjs";

carregarEnv();
const REPO = "lardocepreco/bot";
for (const nome of ["SHOPEE_APP_ID", "SHOPEE_APP_SECRET", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_DONO"]) {
  const r = spawnSync("gh", ["secret", "set", nome, "-R", REPO], { input: exigir(nome), encoding: "utf8" });
  console.log(`${nome}: ${r.status === 0 ? "enviado ✅" : "falhou ❌ " + (r.stderr || "").trim()}`);
}
