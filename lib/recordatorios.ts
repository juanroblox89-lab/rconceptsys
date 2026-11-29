import type { ConfigRecordatorios } from "./types";

export const TIPO_RECORDATORIO_NORMAL = "recordatorio-pendiente";
export const TIPO_RECORDATORIO_URGENTE = "recordatorio-urgente";

export const CONFIG_RECORDATORIOS_DEFECTO: ConfigRecordatorios = {
  activo: true,
  intervalo_normal_min: 60,
  umbral_urgente_min: 120,
  intervalo_urgente_min: 15,
  silencio_desde: "22:00",
  silencio_hasta: "07:00",
};

const HORA_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export function horasDesdeMinutos(minutos: number): string {
  if (!Number.isFinite(minutos) || minutos <= 0) return "";
  const horas = minutos / 60;
  return Number.isInteger(horas) ? String(horas) : String(Number(horas.toFixed(2)));
}

export function minutosDesdeHoras(texto: string): number {
  const limpio = texto.trim().replace(",", ".");
  if (!limpio) return NaN;
  const valor = Number(limpio);
  if (!Number.isFinite(valor)) return NaN;
  return Math.round(valor * 60);
}

export function validarConfigRecordatorios(cfg: ConfigRecordatorios): string | null {
  if (!Number.isInteger(cfg.intervalo_normal_min) || cfg.intervalo_normal_min < 5 || cfg.intervalo_normal_min > 720) {
    return "Indica un intervalo normal entre 5 y 720 minutos.";
  }
  if (!Number.isInteger(cfg.umbral_urgente_min) || cfg.umbral_urgente_min < 15 || cfg.umbral_urgente_min > 1440) {
    return "Indica un umbral urgente entre 15 minutos y 24 horas.";
  }
  if (!Number.isInteger(cfg.intervalo_urgente_min) || cfg.intervalo_urgente_min < 5 || cfg.intervalo_urgente_min > 120) {
    return "Indica un intervalo urgente entre 5 y 120 minutos.";
  }
  if (cfg.intervalo_urgente_min > cfg.umbral_urgente_min) {
    return "El intervalo urgente no puede ser mayor que el umbral urgente.";
  }
  const desde = cfg.silencio_desde.trim();
  const hasta = cfg.silencio_hasta.trim();
  if (desde || hasta) {
    if (!HORA_RE.test(desde) || !HORA_RE.test(hasta) || desde === hasta) {
      return "Indica dos horas distintas para el horario de silencio, o déjalo vacío.";
    }
  }
  return null;
}
