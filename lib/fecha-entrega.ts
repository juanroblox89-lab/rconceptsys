import type { Tarea } from "./types";

const zona = "America/Bogota";
export const HORA_PREDETERMINADA = "18:00";
const formatoDia = new Intl.DateTimeFormat("es-CO", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" });
const formatoHora = new Intl.DateTimeFormat("en-GB", { timeZone: zona, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function diaBogota(ahora = new Date()): string {
  const p = formatoDia.formatToParts(ahora);
  return ["year", "month", "day"].map(k => p.find(a => a.type === k)?.value).join("-");
}
export function plazoDeTarea(tarea: Pick<Tarea, "fecha_limite" | "hora_limite" | "entrega_limite_en">): Date | null {
  const valor = tarea.entrega_limite_en || (tarea.fecha_limite && `${tarea.fecha_limite}T${tarea.hora_limite?.slice(0,5) || HORA_PREDETERMINADA}:00-05:00`);
  if (!valor) return null;
  const fecha = new Date(valor);
  return Number.isFinite(fecha.getTime()) ? fecha : null;
}
export type NivelUrgencia = "vencida" | "hoy" | "manana" | "normal";

export function fechaEntrega(tarea: Pick<Tarea, "fecha_limite" | "hora_limite" | "entrega_limite_en">, ahora = new Date()) {
  const plazo = plazoDeTarea(tarea);
  if (!plazo) return null;
  const dia = diaBogota(plazo);
  const diferencia = (+new Date(`${dia}T00:00:00Z`) - +new Date(`${diaBogota(ahora)}T00:00:00Z`)) / 86400000;
  const [h, m] = formatoHora.format(plazo).split(":");
  const hora = `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "a.\u00A0m." : "p.\u00A0m."}`;
  const diffMs = plazo.getTime() - ahora.getTime();
  const urgente = diffMs < 0;
  const nivel: NivelUrgencia = urgente
    ? "vencida"
    : diferencia === 0 || diffMs <= 4 * 3600_000
      ? "hoy"
      : diferencia === 1 || diffMs <= 24 * 3600_000
        ? "manana"
        : "normal";
  const absoluta = plazo.toLocaleDateString("es-CO", { timeZone: zona, day: "numeric", month: "short", year: "numeric" });
  const relativa =
    diferencia === 0
      ? `Entrega hoy a las ${hora}`
      : diferencia === 1
        ? `Mañana ${hora}`
        : diferencia === 2
          ? `Pasado mañana ${hora}`
          : `${absoluta} · ${hora}`;
  const incluyeAbsoluta = diferencia < 0 || diferencia > 2;
  const diasAtraso = urgente ? Math.max(0, Math.round(-diferencia)) : 0;
  const etiquetaVencida = !urgente
    ? relativa
    : diasAtraso >= 1
      ? `Vencida hace ${diasAtraso} ${diasAtraso === 1 ? "día" : "días"}`
      : `Vencida hoy (${hora})`;
  return { relativa, urgente, nivel, absoluta, incluyeAbsoluta, etiquetaVencida, iso: plazo.toISOString() };
}

export function trabajoVencido(tarea: Tarea, ahora = new Date()) {
  if (tarea.estado !== "pendiente" && tarea.estado !== "rechazada") return false;
  return fechaEntrega(tarea, ahora)?.urgente ?? false;
}
