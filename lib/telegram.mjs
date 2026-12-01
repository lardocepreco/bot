// Envio pela Bot API oficial do Telegram.
import { exigir } from "./env.mjs";

async function chamar(metodo, corpo) {
  const r = await fetch(`https://api.telegram.org/bot${exigir("TELEGRAM_BOT_TOKEN")}/${metodo}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const d = await r.json();
  if (!d.ok) throw new Error(`Telegram ${metodo}: ${d.error_code} ${d.description}`);
  return d.result;
}

export const quemSouEu = () => chamar("getMe", {});
export const infoDoChat = (chat_id) => chamar("getChat", { chat_id });
export const atualizacoes = () => chamar("getUpdates", { limit: 50 });

/** Atualizações novas (entradas/saídas do canal e mensagens), a partir de um offset. */
export const atualizacoesDesde = (offset) =>
  chamar("getUpdates", { offset, limit: 100, timeout: 0, allowed_updates: ["chat_member", "message"] });

export const totalDeMembros = (chat_id) => chamar("getChatMemberCount", { chat_id });

/** Posta foto + legenda + botão. Se a foto falhar, posta só o texto (o post nunca se perde por causa da imagem). */
export async function postarOferta(chat_id, { foto, legenda, link, silencioso = false }) {
  const reply_markup = { inline_keyboard: [[{ text: "🛒 Ver na Shopee", url: link }]] };
  try {
    return await chamar("sendPhoto", { chat_id, photo: foto, caption: legenda, parse_mode: "HTML", reply_markup, disable_notification: silencioso });
  } catch (e) {
    console.log(`Foto falhou (${e.message}); enviando só texto.`);
    return chamar("sendMessage", { chat_id, text: legenda, parse_mode: "HTML", reply_markup, disable_notification: silencioso, link_preview_options: { is_disabled: true } });
  }
}

export function mensagem(chat_id, text, { html = false, botao = null, semPrevia = true } = {}) {
  const corpo = { chat_id, text, link_preview_options: { is_disabled: semPrevia } };
  if (html) corpo.parse_mode = "HTML";
  if (botao) corpo.reply_markup = { inline_keyboard: [[botao]] };
  return chamar("sendMessage", corpo);
}
