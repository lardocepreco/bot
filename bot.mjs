// Bot de ofertas do Lar Doce Preço — segue o Cérebro (reports/Cérebro operacional Shopee casa.md).
// Roda a cada ~10 minutos e faz só o que estiver "na hora": posts do Telegram, rascunhos do WhatsApp
// para o dono e o resumo noturno (que também monta a fila do dia seguinte).
//
// Uso:
//   node bot.mjs                          simulação do momento atual (não posta, não grava histórico)
//   node bot.mjs --postar                 execução real (é o que o agendador roda)
//   node bot.mjs --agora "2026-12-02 20:30"   finge que é essa data/hora (para testar)
//   node bot.mjs --fila 2026-12-02        monta e mostra a fila de um dia
//   node bot.mjs --slot 20:30 [--postar]  executa um horário específico agora
//   node bot.mjs --resumo [--postar]      roda o resumo noturno agora
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { carregarEnv, PASTA_BOT } from "./lib/env.mjs";
import { gerarLink, ofertaPorId } from "./lib/shopee.mjs";
import { funilDoPool, montarFila, montarPool, num, palavrasDoDia, pontuar, resumir, serveNaFaixa } from "./lib/selecao.mjs";
import { nomeLimpo, postTelegram, postWhatsApp, subIds, textoAbertura, textoVespera } from "./lib/texto.mjs";
import { mensagem, postarOferta, totalDeMembros } from "./lib/telegram.mjs";
import { visualizacoesDoCanal } from "./lib/visualizacoes.mjs";
import { registrarEntradas, textoEntradas } from "./lib/entradas.mjs";
import { naHora, nomeCampanha, relogio, slotsDoDia, somarDias, tipoDoDia, whatsappDoDia } from "./lib/agenda.mjs";

carregarEnv();
const args = process.argv.slice(2);
const opcao = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : null; };
const POSTAR = args.includes("--postar");

const config = JSON.parse(readFileSync(path.join(PASTA_BOT, "config", "bot.json"), "utf8"));
const PASTA_ESTADO = path.join(PASTA_BOT, "estado");
const arqEstado = path.join(PASTA_ESTADO, "estado.json");
const estado = existsSync(arqEstado)
  ? JSON.parse(readFileSync(arqEstado, "utf8"))
  : { itens: {}, slots: {}, whatsapp: {}, resumos: {} };

const instante = opcao("--agora") ? new Date(`${opcao("--agora").replace(" ", "T")}:00-03:00`) : new Date();
const agora = relogio(instante, config.fuso);
const DONO = process.env.TELEGRAM_CHAT_DONO;
const brl = (v) => num(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/* ---------- estado e fila ---------- */

function salvarEstado() {
  if (!POSTAR) return;
  const limite = somarDias(agora.data, -30);
  for (const chave of ["slots", "whatsapp", "resumos"]) {
    for (const d of Object.keys(estado[chave])) if (d < limite) delete estado[chave][d];
  }
  // entradas por origem ficam 400 dias: são a base das decisões de crescimento
  const limiteEntradas = somarDias(agora.data, -400);
  for (const d of Object.keys(estado.entradas ?? {})) if (d < limiteEntradas) delete estado.entradas[d];
  mkdirSync(PASTA_ESTADO, { recursive: true });
  writeFileSync(arqEstado, JSON.stringify(estado, null, 1));
}

/* ---------- histórico de preços (base para os vídeos "Caiu o preço" com prova) ---------- */

const arqPrecos = path.join(PASTA_ESTADO, "precos.json");

/** Guarda o preço do dia dos 300 itens mais bem pontuados da busca. Mantém 60 registros por item
 *  e esquece itens que não aparecem há 45 dias. */
function registrarPrecos(pool, data) {
  const precos = existsSync(arqPrecos) ? JSON.parse(readFileSync(arqPrecos, "utf8")) : {};
  const dia = data.slice(2).replaceAll("-", "");
  for (const o of [...pool].sort((a, b) => b.pontos - a.pontos).slice(0, 300)) {
    const reg = (precos[o.itemId] ??= { n: nomeLimpo(o.productName, 50), h: [] });
    const ultimo = reg.h[reg.h.length - 1];
    if (ultimo?.[0] === dia) continue;
    reg.h.push([dia, num(o.priceMin)]);
    if (reg.h.length > 60) reg.h.shift();
  }
  const limite = somarDias(data, -45).slice(2).replaceAll("-", "");
  for (const [id, reg] of Object.entries(precos)) if (reg.h[reg.h.length - 1][0] < limite) delete precos[id];
  mkdirSync(PASTA_ESTADO, { recursive: true });
  writeFileSync(arqPrecos, JSON.stringify(precos));
}

async function filaDe(data) {
  const arq = path.join(PASTA_ESTADO, `fila-${data}.json`);
  if (existsSync(arq)) return JSON.parse(readFileSync(arq, "utf8"));
  const fila = await montarFila(config, estado, data, slotsDoDia(data, config), {
    aoMontarPool: (pool) => {
      registrarPrecos(pool, agora.data);
      const funil = { ...funilDoPool(pool, config), postados: slotsDoDia(data, config).filter((s) => s.faixa).length };
      mkdirSync(PASTA_ESTADO, { recursive: true });
      writeFileSync(path.join(PASTA_ESTADO, `funil-${data}.json`), JSON.stringify(funil));
    },
  });
  mkdirSync(PASTA_ESTADO, { recursive: true });
  writeFileSync(arq, JSON.stringify(fila, null, 1));
  return fila;
}

/* ---------- avisos para o dono ---------- */

async function paraDono(texto, opcoes) {
  if (!POSTAR) { console.log(`[privado do dono]\n${texto}\n`); return; }
  if (!DONO) { console.log("(TELEGRAM_CHAT_DONO não configurado: mensagem ao dono não enviada)"); return; }
  try { await mensagem(DONO, texto, opcoes); } catch (e) { console.log(`Falha ao avisar o dono: ${e.message}`); }
}

/* ---------- escolher a oferta de um horário ---------- */

/** Confere de novo (preço, faixa e comissão podem ter mudado) e devolve a oferta atualizada, ou null. */
async function conferir(o, codigoFaixa) {
  if (!o) return null;
  const atual = await ofertaPorId(o.itemId);
  if (!atual) return null;
  const faixa = config.faixas[codigoFaixa];
  return serveNaFaixa(atual, faixa, config.comissao_minima, 0.15) ? { ...atual, palavra: o.palavra } : null;
}

/** Busca na hora, se candidato e reserva não servirem mais. Desce de faixa se precisar. */
async function buscarNaHora(codigoFaixa, data, hora) {
  const extra = codigoFaixa === "A" || codigoFaixa === "P" ? config.palavras_ticket_alto : config.palavras_chave;
  const pool = await montarPool(palavrasDoDia(extra, 3, data, Number(hora.replace(":", ""))), config.termos_bloqueados ?? []);
  const ordem = config.ordem_faixas;
  for (let i = ordem.indexOf(codigoFaixa); i >= 0; i--) {
    const melhor = pool
      .filter((o) => serveNaFaixa(o, config.faixas[ordem[i]], config.comissao_minima) && !estado.itens[o.itemId])
      .sort((a, b) => pontuar(b) - pontuar(a))[0];
    if (melhor) return { oferta: melhor, faixa: ordem[i] };
  }
  return null;
}

async function escolherParaSlot(slot, data) {
  const faixa = slot.faixaUsada ?? slot.faixa;
  for (const opcao of [slot.candidato, slot.reserva]) {
    const ok = await conferir(opcao, faixa);
    if (ok) return { oferta: ok, faixa };
    if (opcao) console.log(`  mudou desde a fila, pulando: ${opcao.productName.slice(0, 50)}`);
  }
  return buscarNaHora(slot.faixa, data, slot.hora);
}

/* ---------- ações ---------- */

async function executarSlot(data, slot) {
  const registro = { em: new Date().toISOString(), hora: slot.hora };
  if (slot.tipo === "abertura") {
    const nome = nomeCampanha(data);
    const link = await gerarLink("https://shopee.com.br/", subIds("tg", data, "campanha", "C", slot.hora, 0));
    console.log(`[${slot.hora}] abertura do ${nome}\n${textoAbertura(nome)}\n[botão] ${link}`);
    if (POSTAR) registro.message_id = (await mensagem(config.canal_telegram, textoAbertura(nome), { html: true, botao: { text: "🎟️ Ver cupons na Shopee", url: link } })).message_id;
    return { ...registro, tipo: "abertura" };
  }
  if (slot.tipo === "aviso_campanha") {
    const nome = nomeCampanha(somarDias(data, 1));
    console.log(`[${slot.hora}] aviso de véspera\n${textoVespera(nome)}`);
    if (POSTAR) registro.message_id = (await mensagem(config.canal_telegram, textoVespera(nome), { html: true })).message_id;
    return { ...registro, tipo: "aviso" };
  }

  const escolha = await escolherParaSlot(slot, data);
  if (!escolha) {
    console.log(`[${slot.hora}] nenhuma oferta boa na faixa ${slot.faixa} ou abaixo.`);
    await paraDono(`⚠️ ${slot.hora}: nenhuma oferta boa na faixa ${slot.faixa}. Horário pulado.`);
    return { ...registro, vazio: true };
  }
  const { oferta: o, faixa } = escolha;
  const link = await gerarLink(o.productLink, subIds("tg", data, o.palavra, faixa, slot.hora, o.itemId));
  const legenda = postTelegram(o, { faixa, destaque: slot.destaque, chamada: slot.chamada }, instante);
  console.log(`[${slot.hora}] faixa ${slot.faixa}${faixa !== slot.faixa ? `→${faixa}` : ""}${slot.destaque ? " (destaque)" : ""}${slot.silencioso ? " (sem som)" : ""}`);
  console.log(legenda.replace(/<[^>]+>/g, ""));
  console.log(`[botão] 🛒 Ver na Shopee → ${link}`);
  console.log(`(≈ ${brl(o.commission)} por venda · comissão ${(num(o.commissionRate) * 100).toFixed(0)}% · busca "${o.palavra}")\n`);
  if (POSTAR) {
    const r = await postarOferta(config.canal_telegram, { foto: o.imageUrl, legenda, link, silencioso: !!slot.silencioso });
    registro.message_id = r.message_id;
    estado.itens[o.itemId] = { em: registro.em, preco: o.priceMin, comissao: o.commissionRate };
  }
  return { ...registro, itemId: o.itemId, nome: nomeLimpo(o.productName), faixa, preco: o.priceMin, reaisPorVenda: num(o.commission), palavra: o.palavra, link, oferta: resumir(o) };
}

async function executarWhatsApp(data, w, fila) {
  const postado = estado.slots[data]?.[w.usa_slot];
  const base = postado?.oferta ?? fila.find((s) => s.hora === w.usa_slot)?.candidato;
  const slotGrade = fila.find((s) => s.hora === w.usa_slot) ?? {};
  const faixa = postado?.faixa ?? slotGrade.faixaUsada ?? slotGrade.faixa ?? "MB";
  const o = (await conferir(base, faixa)) ?? (await buscarNaHora(faixa, data, w.hora))?.oferta;
  if (!o) { await paraDono(`⚠️ WhatsApp ${w.hora}: nenhuma oferta boa para o rascunho.`); return { vazio: true }; }
  const link = await gerarLink(o.productLink, subIds("wa", data, o.palavra, faixa, w.hora, o.itemId));
  const texto = postWhatsApp(o, link, { faixa, destaque: slotGrade.destaque });
  await paraDono(`📲 Rascunho do WhatsApp das ${w.hora}. Copie a próxima mensagem e cole no Canal:`);
  await paraDono(texto, { semPrevia: false });
  return { em: new Date().toISOString(), itemId: o.itemId, link };
}

async function resumoNoturno(data) {
  const posts = Object.values(estado.slots[data] ?? {});
  const views = await visualizacoesDoCanal(config.canal_telegram).catch(() => ({}));
  const linhas = [`🌙 Resumo de ${data.split("-").reverse().join("/")} (fase ${config.fase})`, ""];
  let totalViews = 0;
  for (const p of posts.sort((a, b) => a.hora.localeCompare(b.hora))) {
    const v = p.message_id ? views[p.message_id] ?? "?" : "-";
    if (typeof v === "number") totalViews += v;
    linhas.push(p.vazio ? `${p.hora} — pulado (sem oferta boa)` : p.tipo ? `${p.hora} — ${p.tipo}` :
      `${p.hora} [${p.faixa}] ${p.nome?.slice(0, 40)} — ${brl(p.preco)} · 👁 ${v}`);
  }
  if (!posts.length) linhas.push("Nenhum post hoje.");
  linhas.push("", `Visualizações somadas: ${totalViews}`);
  const membros = await totalDeMembros(config.canal_telegram).catch(() => "?");
  linhas.push(`👥 Membros no Telegram: ${membros}`);
  linhas.push(`Entradas hoje por origem: ${textoEntradas(estado, data)}`);

  const amanha = somarDias(data, 1);
  const fila = await filaDe(amanha);
  linhas.push("", `📋 Fila de amanhã (${tipoDoDia(amanha, config)}):`);
  for (const s of fila) {
    if (s.tipo) { linhas.push(`${s.hora} — ${s.tipo}`); continue; }
    const c = s.candidato;
    linhas.push(c ? `${s.hora} [${s.faixaUsada ?? s.faixa}] ${nomeLimpo(c.productName).slice(0, 40)} — ${brl(c.priceMin)} (≈${brl(c.commission)}/venda)` : `${s.hora} [${s.faixa}] — sem candidato, busca na hora`);
  }
  linhas.push("", "Quer trocar algum item? Me avise e eu ajusto a fila.");
  await paraDono(linhas.join("\n"));
  return { em: new Date().toISOString() };
}

/* ---------- principal ---------- */

async function principal() {
  console.log(`${POSTAR ? "EXECUÇÃO REAL" : "SIMULAÇÃO"} · ${agora.data} ${agora.hm} (Brasília) · dia ${tipoDoDia(agora.data, config)} · fase ${config.fase}\n`);

  if (opcao("--fila")) {
    const data = opcao("--fila");
    const fila = await filaDe(data);
    for (const s of fila) {
      if (s.tipo) { console.log(`${s.hora}  ${s.tipo}`); continue; }
      const c = s.candidato;
      console.log(`${s.hora}  [${s.faixa}${s.faixaUsada && s.faixaUsada !== s.faixa ? `→${s.faixaUsada}` : ""}]${s.destaque ? "★" : " "} ${c ? `${nomeLimpo(c.productName).slice(0, 48).padEnd(48)} ${brl(c.priceMin).padStart(11)}  ≈${brl(c.commission)}/venda  ${c.sales} vend.  (${c.palavra})` : "— sem candidato"}`);
    }
    return;
  }

  const hoje = agora.data;
  if (POSTAR) {
    try {
      const novas = await registrarEntradas(estado, hoje);
      if (novas) console.log(`Novos membros desde a última execução: ${novas} (${textoEntradas(estado, hoje)})`);
    } catch (e) { console.log(`Não consegui ler as entradas: ${e.message}`); }
  }
  estado.slots[hoje] ??= {};
  estado.whatsapp[hoje] ??= {};
  const fila = await filaDe(hoje);
  const forcar = opcao("--slot");

  // 1) Rascunhos do WhatsApp (10 min antes)
  for (const w of whatsappDoDia(hoje, config)) {
    if (estado.whatsapp[hoje][w.hora] || forcar) continue;
    if (!naHora(w.hora, agora.minutos, config.tolerancia_minutos, config.whatsapp.antecedencia_minutos)) continue;
    estado.whatsapp[hoje][w.hora] = await executarWhatsApp(hoje, w, fila);
  }

  // 2) Posts do Telegram
  for (const slot of fila) {
    if (forcar ? slot.hora !== forcar : estado.slots[hoje][slot.hora] || !naHora(slot.hora, agora.minutos, config.tolerancia_minutos)) continue;
    estado.slots[hoje][slot.hora] = await executarSlot(hoje, slot);
    salvarEstado();
  }

  // 3) Resumo noturno + fila de amanhã
  if ((args.includes("--resumo") || (!estado.resumos[hoje] && naHora(config.resumo_noturno, agora.minutos, config.tolerancia_minutos))) && !forcar) {
    estado.resumos[hoje] = await resumoNoturno(hoje);
  }
  salvarEstado();
}

try {
  await principal();
} catch (e) {
  console.error(`ERRO: ${e.message}`);
  await paraDono(`⚠️ Bot Lar Doce Preço: erro — ${e.message}`);
  process.exit(1);
}
