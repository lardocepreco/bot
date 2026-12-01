// Cliente mínimo da Open API de Afiliados da Shopee Brasil (GraphQL).
// Autenticação: SHA256(AppId + Timestamp + Payload + Secret), com o payload exatamente igual ao corpo enviado.
import { createHash } from "node:crypto";
import { exigir } from "./env.mjs";

const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** A API devolve "10000 System Error" de forma intermitente; tenta de novo com pausa crescente. */
export async function consultar(query, variables, tentativas = 5) {
  for (let i = 1; ; i++) {
    try {
      return await consultarUmaVez(query, variables);
    } catch (e) {
      const transitorio = /erro (10000|10030)/.test(e.message);
      if (!transitorio || i >= tentativas) throw e;
      await esperar(800 * i + Math.random() * 400);
    }
  }
}

async function consultarUmaVez(query, variables) {
  const appId = exigir("SHOPEE_APP_ID");
  const segredo = exigir("SHOPEE_APP_SECRET");
  const payload = JSON.stringify(variables ? { query, variables } : { query });
  const ts = Math.floor(Date.now() / 1000).toString();
  const assinatura = createHash("sha256").update(appId + ts + payload + segredo).digest("hex");
  const r = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${assinatura}`,
    },
    body: payload,
  });
  const texto = await r.text();
  let dados;
  try { dados = JSON.parse(texto); } catch { throw new Error(`Shopee HTTP ${r.status}: ${texto.slice(0, 300)}`); }
  if (dados.errors?.length) {
    const e = dados.errors[0];
    throw new Error(`Shopee erro ${e.extensions?.code ?? "?"}: ${e.message}`);
  }
  return dados.data;
}

export const CAMPOS_OFERTA = `
  itemId productName priceMin priceMax priceDiscountRate
  commissionRate sellerCommissionRate shopeeCommissionRate commission
  sales ratingStar shopName shopType imageUrl productLink offerLink periodEndTime`;

/** sortType: 1 relevância, 2 mais vendidos, 5 maior comissão (3/4 = preço, ordem a confirmar). */
export async function buscarOfertas({ palavra, ordem = 5, pagina = 1, limite = 20, soComissaoExtra = false }) {
  const q = `query ($keyword: String, $sortType: Int, $page: Int, $limit: Int, $isAMSOffer: Boolean) {
    productOfferV2(keyword: $keyword, sortType: $sortType, page: $page, limit: $limit, isAMSOffer: $isAMSOffer) {
      nodes { ${CAMPOS_OFERTA} }
      pageInfo { page limit hasNextPage }
    }
  }`;
  const vars = { keyword: palavra, sortType: ordem, page: pagina, limit: limite };
  if (soComissaoExtra) vars.isAMSOffer = true;
  const d = await consultar(q, vars);
  return d.productOfferV2;
}

/** Consulta um item específico de novo (para conferir a comissão na hora de postar). */
export async function ofertaPorId(itemId) {
  const q = `{ productOfferV2(itemId: ${Number(itemId)}, limit: 1) { nodes { ${CAMPOS_OFERTA} } } }`;
  const d = await consultar(q);
  return d.productOfferV2.nodes[0] ?? null;
}

export async function gerarLink(url, subIds = []) {
  const q = `mutation ($input: ShortLinkInput!) { generateShortLink(input: $input) { shortLink } }`;
  const d = await consultar(q, { input: { originUrl: url, subIds } });
  return d.generateShortLink.shortLink;
}
