// Analisa ofertas reais (API Shopee) das palavras-chave do bot e resume por faixa de preço.
// Uso: node analise-mercado.mjs [--sem-ce]   (padrão: só ofertas com Comissão Extra)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { carregarEnv, PASTA_BOT } from "./lib/env.mjs";
import { buscarOfertas } from "./lib/shopee.mjs";
import { num } from "./lib/selecao.mjs";

carregarEnv();
const soCE = !process.argv.includes("--sem-ce");
const config = JSON.parse(readFileSync(path.join(PASTA_BOT, "config", "bot.json"), "utf8"));
const FAIXAS = [[0, 20], [20, 40], [40, 80], [80, 150], [150, 300], [300, 100000]];
const mediana = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

const itens = new Map();
const porPalavra = [];
for (const palavra of config.palavras_chave) {
  try {
    let r;
    for (let t = 1; ; t++) {
      try { r = await buscarOfertas({ palavra, ordem: 2, limite: 50, soComissaoExtra: soCE }); break; }
      catch (e) { if (t >= 3) throw e; await new Promise((ok) => setTimeout(ok, 5000 * t)); }
    }
    let bons = 0;
    for (const o of r.nodes) {
      itens.set(o.itemId, { ...o, palavra });
      if (num(o.sales) >= 300 && num(o.ratingStar) >= 4.6) bons++;
    }
    porPalavra.push({ palavra, total: r.nodes.length, bons, medComissao: mediana(r.nodes.map((o) => num(o.commissionRate))), medPreco: mediana(r.nodes.map((o) => num(o.priceMin))) });
    process.stdout.write(".");
  } catch (e) { console.log(`\n${palavra}: ${e.message}`); }
}
console.log(`\n${itens.size} ofertas únicas (${soCE ? "só Comissão Extra" : "todas"}), ordenadas por mais vendidas.\n`);

const todos = [...itens.values()];
const linhas = [];
linhas.push(`| Faixa de preço | Ofertas | Com qualidade* | Comissão mediana | R$/venda mediano | Vendas medianas | R$/venda (qualidade) |`);
linhas.push(`|---|---|---|---|---|---|---|`);
for (const [a, b] of FAIXAS) {
  const f = todos.filter((o) => num(o.priceMin) >= a && num(o.priceMin) < b);
  const q = f.filter((o) => num(o.sales) >= 300 && num(o.ratingStar) >= 4.6);
  const rot = b > 99999 ? `R$ ${a}+` : `R$ ${a}–${b}`;
  linhas.push(`| ${rot} | ${f.length} | ${q.length} | ${(mediana(f.map((o) => num(o.commissionRate))) * 100).toFixed(0)}% | R$ ${mediana(f.map((o) => num(o.commission))).toFixed(2)} | ${mediana(f.map((o) => num(o.sales)))} | R$ ${mediana(q.map((o) => num(o.commission))).toFixed(2)} |`);
}
const tabela = linhas.join("\n");
console.log(tabela);
console.log("\n* qualidade = 300+ vendas e nota 4,6+\n");

porPalavra.sort((x, y) => y.bons - x.bons);
const tabPal = ["| Palavra-chave | Ofertas | Com qualidade | Comissão mediana | Preço mediano |", "|---|---|---|---|---|",
  ...porPalavra.map((p) => `| ${p.palavra} | ${p.total} | ${p.bons} | ${(p.medComissao * 100).toFixed(0)}% | R$ ${p.medPreco.toFixed(2)} |`)].join("\n");
console.log(tabPal);

const saida = path.join(PASTA_BOT, "..", "research_notes", "Cérebro operacional Shopee casa", "analise_dados_api.md");
writeFileSync(saida, `# Análise de dados reais da API Shopee (${new Date().toISOString().slice(0, 10)})

Fonte: Open API de Afiliados da Shopee Brasil (productOfferV2), consultada pelo próprio projeto. Foram ${config.palavras_chave.length} palavras-chave do nicho casa, 50 ofertas por palavra, ordenadas por mais vendidas, ${soCE ? "só ofertas com Comissão Extra (isAMSOffer)" : "todas as ofertas"}. Total de ${itens.size} ofertas únicas. Dados próprios, não de terceiros.

"Comissão" = commissionRate (base 3% da Shopee + extra do vendedor). "R$/venda" = campo commission (estimativa da Shopee por venda).

## Por faixa de preço
${tabela}

\\* qualidade = 300+ vendas e nota 4,6+ (os filtros atuais do bot)

## Por palavra-chave (ordenado por nº de ofertas com qualidade)
${tabPal}
`);
console.log(`\nSalvo em ${path.relative(path.join(PASTA_BOT, ".."), saida)}`);
