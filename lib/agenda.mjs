// Calendário do bot: que tipo de dia é hoje, quais horários valem e o que está "na hora" agora.

/** Data e hora de Brasília a partir de um instante. */
export function relogio(instante, fuso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  }).formatToParts(instante).map((x) => [x.type, x.value]));
  const hora = p.hour === "24" ? "00" : p.hour;
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    hm: `${hora}:${p.minute}`,
    minutos: Number(hora) * 60 + Number(p.minute),
    fds: p.weekday === "Sat" || p.weekday === "Sun",
  };
}

export const minutosDe = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

export function somarDias(data, n) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diaDaSemana = (data) => new Date(`${data}T12:00:00Z`).getUTCDay(); // 0 domingo … 6 sábado

export function tipoDoDia(data, config) {
  if (config.datas_campanha.includes(data)) return "campanha";
  const d = diaDaSemana(data);
  return d === 0 || d === 6 ? "fds" : "util";
}

export const NOMES_CAMPANHA = {
  "12-12": "12.12", "01-01": "1.1", "02-02": "2.2", "03-03": "3.3", "03-15": "Dia do Consumidor",
};
export const nomeCampanha = (data) => NOMES_CAMPANHA[data.slice(5)] ?? "campanha";

/** Horários de post do Telegram para a data, já filtrados pela fase. */
export function slotsDoDia(data, config) {
  const tipo = tipoDoDia(data, config);
  const fase = config.fase;
  const lista = config.grade[tipo].filter((s) => s.fases.includes(fase)).map((s) => ({ ...s }));
  if (config.datas_campanha.includes(somarDias(data, 1)) && tipo !== "campanha") {
    for (const s of config.grade.vespera_campanha) if (s.fases.includes(fase)) lista.push({ ...s });
  }
  return lista.sort((a, b) => minutosDe(a.hora) - minutosDe(b.hora));
}

/** Horários de rascunho do WhatsApp para a data. */
export function whatsappDoDia(data, config) {
  const tipo = tipoDoDia(data, config);
  return (config.whatsapp[tipo] ?? []).filter((s) => s.fases.includes(config.fase));
}

/** Está na hora? (entre o horário e o horário + tolerância) */
export function naHora(hm, agoraMin, toleranciaMin, antecedenciaMin = 0) {
  const alvo = minutosDe(hm) - antecedenciaMin;
  return agoraMin >= alvo && agoraMin <= alvo + toleranciaMin;
}
