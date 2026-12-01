// Variáveis de ambiente: no GitHub vêm dos Secrets; no PC vêm do .env (na pasta do bot ou na raiz do projeto).
// Nunca imprime valores.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const PASTA_BOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function carregarEnv() {
  for (const arq of [path.join(PASTA_BOT, ".env"), path.join(PASTA_BOT, "..", ".env")]) {
    if (!existsSync(arq)) continue;
    for (const linha of readFileSync(arq, "utf8").split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "").trim();
    }
  }
}

export function exigir(nome) {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta ${nome} (no .env ou nos Secrets do GitHub)`);
  return v;
}
