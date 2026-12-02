// Escolha das ofertas por faixa de preço, segundo o Cérebro.
// Lição dos dados reais (01/12/2026): as maiores % de Comissão Extra quase sempre estão em produtos sem vendas,
// então dentro de cada faixa ordenamos por R$ por venda × confiança (vendas) × qualidade (nota).
import { buscarOfertas } from "./shopee.mjs";

export const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));

export function pontuar(o) {
  const reais = num(o.commission);
  const vendas = num(o.sales);
  const nota = num(o.ratingStar);
  const desconto = Math.min(num(o.priceDiscountRate), 50);
  return Math.sqrt(reais) * Math.log10(vendas + 10) * Math.max(0.1, nota - 4.0) * (1 + desconto / 200);
}

/** A oferta serve para a faixa? `folga` aceita pequenas variações de preço entre a busca e o post. */
export function serveNaFaixa(o, faixa, comissaoMin, folga = 0) {
  const preco = num(o.priceMin);
  return (
    preco >= faixa.min * (1 - folga) && preco < faixa.max * (1 + folga) &&
    num(o.sales) >= faixa.vendas && num(o.ratingStar) >= faixa.nota &&
    num(o.commissionRate) >= comissaoMin
  );
}

/** Chave para não postar o "mesmo" produto de lojas diferentes. */
export function chaveParecida(nome) {
  return nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z ]/g, " ").replace(/\b(kit|de|da|do|com|para|e|o|a|un|unidades?|pcs|pecas?)\b/g, " ")
    .replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ");
}

/** Gira as palavras-chave por data, para variar os produtos dia a dia. */
export function palavrasDoDia(lista, quantas, data, deslocamento = 0) {
  const n = Number(data.replaceAll("-", "")) + deslocamento;
  const inicio = (n * 7) % lista.length;
  return Array.from({ length: Math.min(quantas, lista.length) }, (_, i) => lista[(inicio + i) % lista.length]);
}

/** Dados mínimos de uma oferta, para guardar na fila. */
export const resumir = (o) => ({
  itemId: o.itemId, productName: o.productName, priceMin: o.priceMin, priceMax: o.priceMax,
  priceDiscountRate: o.priceDiscountRate, commission: o.commission, commissionRate: o.commissionRate,
  sales: o.sales, ratingStar: o.ratingStar, imageUrl: o.imageUrl, productLink: o.productLink,
  palavra: o.palavra, pontos: o.pontos,
});

async function buscarComPaciencia(palavra) {
  for (let t = 1; ; t++) {
    try { return (await buscarOfertas({ palavra, ordem: 2, limite: 50, soComissaoExtra: true })).nodes; }
    catch (e) { if (t >= 3) { console.log(`  busca "${palavra}" falhou: ${e.message}`); return []; } await new Promise((r) => setTimeout(r, 4000 * t)); }
  }
}

const semAcento = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Junta ofertas de várias palavras-chave, sem repetir item e sem termos bloqueados. */
export async function montarPool(palavras, bloqueados = []) {
  const bloq = bloqueados.map(semAcento);
  const pool = new Map();
  const vistos = new Set();
  for (const palavra of palavras) {
    for (const o of await buscarComPaciencia(palavra)) {
      vistos.add(o.itemId);
      const nome = ` ${semAcento(o.productName).replace(/[^a-z0-9 ]/g, " ")} `;
      if (bloq.some((t) => nome.includes(` ${t}`))) continue;
      if (!pool.has(o.itemId)) pool.set(o.itemId, { ...o, palavra, pontos: pontuar(o) });
    }
  }
  const lista = [...pool.values()];
  lista.analisados = vistos.size; // tudo o que a busca trouxe, antes de tirar o que é fora do nicho
  return lista;
}

/** Funil do dia, para o vídeo "bastidor da curadoria": quantos produtos passaram em cada filtro. */
export function funilDoPool(pool, config) {
  const faixas = Object.values(config.faixas);
  const nota = pool.filter((o) => num(o.ratingStar) >= Math.min(...faixas.map((f) => f.nota)));
  const vendas = nota.filter((o) => faixas.some((f) => serveNaFaixa(o, f, 0)));
  const comissao = vendas.filter((o) => num(o.commissionRate) >= config.comissao_minima);
  return {
    analisados: pool.analisados ?? pool.length,
    casa: pool.length,
    nota: nota.length,
    vendas: vendas.length,
    comissao: comissao.length,
  };
}

/**
 * Monta a fila de um dia: para cada horário, 1 candidato e 1 reserva na faixa do horário.
 * Sem oferta boa na faixa, desce uma faixa (nunca sobe). Evita repetir item, produto parecido
 * e a mesma palavra-chave em horários seguidos.
 */
export async function montarFila(config, estado, data, slots, { aoMontarPool } = {}) {
  const precisaAlto = slots.some((s) => s.faixa === "A" || s.faixa === "P");
  const palavras = palavrasDoDia(config.palavras_chave, 14, data);
  if (precisaAlto) palavras.push(...palavrasDoDia(config.palavras_ticket_alto, 5, data));
  console.log(`Montando fila de ${data} com ${palavras.length} buscas...`);
  const pool = await montarPool(palavras, config.termos_bloqueados ?? []);
  if (aoMontarPool) aoMontarPool(pool);

  const limiteRepost = new Date(`${data}T12:00:00Z`).getTime() - config.repostar_depois_de_dias * 86400000;
  const usados = new Set();
  const chavesUsadas = new Set();
  let palavraAnterior = null;
  const palavrasDoDiaUsadas = new Set();
  const fila = [];

  for (const s of slots) {
    if (!s.faixa) { fila.push({ hora: s.hora, tipo: s.tipo }); continue; }
    const ordem = config.ordem_faixas;
    const escolhidos = [];
    let faixaUsada = null;
    for (let i = ordem.indexOf(s.faixa); i >= 0 && escolhidos.length < 2; i--) {
      const faixa = config.faixas[ordem[i]];
      const opcoes = pool
        .filter((o) => serveNaFaixa(o, faixa, config.comissao_minima))
        .filter((o) => !usados.has(o.itemId) && !chavesUsadas.has(chaveParecida(o.productName)))
        .filter((o) => { const p = estado.itens[o.itemId]; return !p || new Date(p.em).getTime() < limiteRepost; })
        .sort((a, b) => b.pontos - a.pontos);
      // prefere categorias ainda não usadas no dia; só repete se a faixa não tiver outra opção
      const novas = opcoes.filter((o) => !palavrasDoDiaUsadas.has(o.palavra) && o.palavra !== palavraAnterior);
      for (const o of [...novas, ...opcoes.filter((x) => !novas.includes(x))]) {
        if (escolhidos.length >= 2) break;
        if (escolhidos.some((e) => e.itemId === o.itemId || e.palavra === o.palavra)) continue;
        escolhidos.push(o);
        faixaUsada ??= ordem[i];
      }
    }
    for (const e of escolhidos) { usados.add(e.itemId); chavesUsadas.add(chaveParecida(e.productName)); }
    if (escolhidos[0]) palavrasDoDiaUsadas.add(escolhidos[0].palavra);
    palavraAnterior = escolhidos[0]?.palavra ?? palavraAnterior;
    fila.push({
      hora: s.hora, faixa: s.faixa, faixaUsada, destaque: !!s.destaque, silencioso: !!s.silencioso, chamada: s.chamada,
      candidato: escolhidos[0] ? resumir(escolhidos[0]) : null,
      reserva: escolhidos[1] ? resumir(escolhidos[1]) : null,
    });
  }
  return fila;
}
