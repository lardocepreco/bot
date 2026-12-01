// Monta o texto dos posts. Regras da marca: nunca "eu uso"/"testei"; só dados reais; sempre #publi.
import { num } from "./selecao.mjs";

const brl = (v) => num(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function vendasCurtas(v) {
  const n = num(v);
  if (n >= 1000) {
    const mil = n / 1000;
    return `${(mil >= 10 ? Math.floor(mil) : Math.floor(mil * 10) / 10).toLocaleString("pt-BR")} mil`;
  }
  return n.toLocaleString("pt-BR");
}

const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "com", "para", "pra", "em", "no", "na", "a", "o", "ou", "p/"]);

/** Nomes da Shopee vêm cheios de palavras-chave; deixa curto e legível. */
export function nomeLimpo(nome, max = 60) {
  let n = nome
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, " ")
    .split(/\s[|\-–]\s/)[0]
    .replace(/[|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const palavras = n.split(" ").map((p, i) => {
    const b = p.toLowerCase();
    if (i > 0 && MINUSCULAS.has(b)) return b;
    if (/^[A-ZÀ-Ú0-9]{2,}$/.test(p) && p.length <= 4) return p; // siglas tipo LED, USB, 3D
    return b.charAt(0).toUpperCase() + b.slice(1);
  });
  n = palavras.join(" ");
  if (n.length > max) n = n.slice(0, max).replace(/\s+\S*$/, "");
  // não termina em "para", "de", "com"...
  let partes = n.replace(/[\s,;:/+-]+$/, "").split(" ");
  while (partes.length > 2 && MINUSCULAS.has(partes[partes.length - 1].toLowerCase())) partes.pop();
  return partes.join(" ").replace(/[\s,;:/+-]+$/, "");
}

const CHAMADAS = {
  comum: [
    "Bem avaliado e com preço bom hoje.",
    "Achado do dia pra deixar a casa mais prática.",
    "Bom de preço e bem falado por quem comprou.",
    "Preço de promoção muda rápido, vale conferir.",
    "Quem comprou aprovou: nota alta e muita venda.",
  ],
  barato: ["Simples, útil e cabe no bolso.", "Barato e resolve: daqueles que a gente se pergunta como vivia sem."],
  caro: ["Item de casa que vale o investimento.", "Compra pensada: muita venda e nota alta.", "Pra quem estava esperando baixar: tá com desconto."],
  natal: ["Boa ideia de presente pra casa 🎁"],
  natalBarato: ["Amigo secreto resolvido 🎁"],
};

export function chamada(agora = new Date(), semente = 0, faixa = "MB") {
  const barato = faixa === "I";
  const caro = faixa === "MA" || faixa === "A" || faixa === "P";
  const lista = [
    ...CHAMADAS.comum,
    ...(barato ? CHAMADAS.barato : []),
    ...(caro ? CHAMADAS.caro : []),
    ...(agora.getMonth() === 11 ? CHAMADAS.natal : []),
    ...(agora.getMonth() === 11 && barato ? CHAMADAS.natalBarato : []),
  ];
  return lista[(agora.getDate() * 7 + agora.getHours() + semente) % lista.length];
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Faixas com preço maior ganham a linha de pagamento. Sem promessa: a API não diz se o anúncio
// tem desconto no Pix nem quantas parcelas, então o texto manda conferir no app.
const LINHA_PAGAMENTO = "💳 Dá pra parcelar no cartão, e no Pix pode sair mais barato. Confira no app.";
const FAIXAS_COM_PAGAMENTO = new Set(["MA", "A", "P"]);

/** Legenda em HTML para o Telegram (máx. 1024 caracteres). */
export function postTelegram(o, { faixa, destaque, chamada: chamadaFixa } = {}, agora = new Date()) {
  const linhas = [];
  if (destaque) linhas.push("⭐ <b>DESTAQUE DO DIA</b>");
  linhas.push(`🏡 <b>${esc(nomeLimpo(o.productName))}</b>`, "");
  const desc = num(o.priceDiscountRate);
  const aPartir = num(o.priceMax) > num(o.priceMin) ? "a partir de " : "";
  linhas.push(`💰 <b>${aPartir}${brl(o.priceMin)}</b>${desc > 0 ? `   🔻 ${desc}% OFF` : ""}`);
  linhas.push(`⭐ ${num(o.ratingStar).toLocaleString("pt-BR")}  ·  ${vendasCurtas(o.sales)} vendidos`);
  if (FAIXAS_COM_PAGAMENTO.has(faixa)) linhas.push(LINHA_PAGAMENTO);
  linhas.push("", esc(chamadaFixa ?? chamada(agora, num(o.itemId) % 5, faixa)), "");
  linhas.push("<i>#publi · recebo comissão · preço sujeito a alteração</i>");
  return linhas.join("\n").slice(0, 1024);
}

/** Texto para o Canal do WhatsApp (negrito com *asteriscos*). O link gera a prévia com foto sozinho. */
export function postWhatsApp(o, link, { faixa, destaque } = {}) {
  const desc = num(o.priceDiscountRate);
  const aPartir = num(o.priceMax) > num(o.priceMin) ? "a partir de " : "";
  return [
    destaque ? "⭐ *DESTAQUE DO DIA*" : null,
    `🏡 *${nomeLimpo(o.productName)}*`,
    `💰 *${aPartir}${brl(o.priceMin)}*${desc > 0 ? `  🔻 ${desc}% OFF` : ""}`,
    `⭐ ${num(o.ratingStar).toLocaleString("pt-BR")} · ${vendasCurtas(o.sales)} vendidos`,
    FAIXAS_COM_PAGAMENTO.has(faixa) ? LINHA_PAGAMENTO : null,
    `👉 ${link}`,
    `_#publi · recebo comissão · preço sujeito a alteração_`,
  ].filter(Boolean).join("\n");
}

export function textoAbertura(nome) {
  return [
    `🔥 <b>Começou o ${esc(nome)} da Shopee!</b>`, "",
    "Os cupons do dia acabaram de sair. Corre antes que esgotem.",
    "Nos próximos posts: os achados de casa que valem a pena hoje 🏡", "",
    "<i>#publi · recebo comissão · regras dos cupons no app</i>",
  ].join("\n");
}

export function textoVespera(nome) {
  return [
    `⏰ <b>Amanhã tem ${esc(nome)} na Shopee!</b>`, "",
    "À meia-noite saem os cupons. Ative as notificações do canal 🔔 pra não perder.",
  ].join("\n");
}

/** Sub-IDs: [canal, AAMMDD, categoria, faixa+horário, id]. Só letras e números. */
export function subIds(canal, data, palavra, faixa, hora, itemId) {
  const limpa = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
  return [canal, data.slice(2).replaceAll("-", ""), limpa(palavra ?? "geral").slice(0, 20), `${faixa ?? "X"}${hora.replace(":", "")}`, String(itemId).slice(-6)];
}
