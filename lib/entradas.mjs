// Conta quem entrou e saiu do canal, e por qual convite (origem: tt, yt, ig, pin, kw, bio, meta, wa).
// O Telegram guarda as atualizações por 24h; o bot lê a cada execução, então nada se perde.
import { atualizacoesDesde } from "./telegram.mjs";

const DENTRO = new Set(["member", "administrator", "creator", "restricted"]);

export async function registrarEntradas(estado, data) {
  estado.entradas ??= {};
  const ups = await atualizacoesDesde((estado.ultimoUpdate ?? 0) + 1);
  let novas = 0;
  for (const u of ups) {
    estado.ultimoUpdate = Math.max(estado.ultimoUpdate ?? 0, u.update_id);
    const cm = u.chat_member;
    if (!cm) continue;
    const antes = cm.old_chat_member?.status;
    const depois = cm.new_chat_member?.status;
    const entrou = !DENTRO.has(antes) && DENTRO.has(depois);
    const saiu = DENTRO.has(antes) && !DENTRO.has(depois);
    if (!entrou && !saiu) continue;
    const origem = cm.invite_link?.name?.match(/origem:(\w+)/)?.[1] ?? (entrou ? "outro" : "-");
    const dia = (estado.entradas[data] ??= {});
    const reg = (dia[origem] ??= { entrou: 0, saiu: 0 });
    if (entrou) { reg.entrou++; novas++; } else { (dia.saidas ??= 0); dia.saidas++; }
  }
  return novas;
}

/** Resumo de um dia: "tt +3 · yt +1 · saídas 1". */
export function textoEntradas(estado, data) {
  const dia = estado.entradas?.[data];
  if (!dia) return "nenhuma entrada registrada";
  const partes = Object.entries(dia).filter(([k]) => k !== "saidas").map(([k, v]) => `${k} +${v.entrou}`);
  if (dia.saidas) partes.push(`saídas ${dia.saidas}`);
  return partes.join(" · ") || "nenhuma entrada registrada";
}
