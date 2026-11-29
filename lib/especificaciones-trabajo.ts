import type { EspecificacionesTrabajo, TipoTrabajo } from './types';

export function reglasTrabajo(tipo?: TipoTrabajo | null): EspecificacionesTrabajo {
  if (tipo?.especificaciones) return tipo.especificaciones;
  const sube = /subir[-_ ]?video/i.test(tipo?.clave ?? '') || /^subir video$/i.test(tipo?.nombre?.trim() ?? '');
  return { permite_guion: !sube, requiere_guion: false, requiere_entrega_drive: false,
    permite_enlaces_publicacion: /video/i.test(`${tipo?.clave ?? ''} ${tipo?.nombre ?? ''}`), requiere_hora_limite: true,
    hora_limite_defecto: '18:00', adjuntos_maximos: 10, modo_entrega: sube ? 'enlace' : 'drive' };
}
