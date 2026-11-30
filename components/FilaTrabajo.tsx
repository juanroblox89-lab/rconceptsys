import { avatarCliente, avatarPersona } from "@/lib/avatar-identidad";
import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, Ban, CalendarDays, ChevronRight, Clock, FolderOpen } from "lucide-react";
import type { EstadoTarea, Tarea } from "@/lib/types";
import { fechaEntrega } from "@/lib/fecha-entrega";
export { trabajoVencido } from "@/lib/fecha-entrega";
import { enlaceReferenciaDrive, elementosEntregaDrive } from "@/lib/referencias-trabajo";
import { Avatar } from "@/components/ui/Avatar";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import styles from "./FlujoTrabajo.module.css";

export const ESTADOS_TRABAJO: Record<EstadoTarea, string> = {
  pendiente: "Pendiente",
  hecha: "Por revisar",
  aceptada: "Aceptada",
  rechazada: "Por corregir",
  cancelada: "Cancelada",
};

export function fechaTrabajo(iso?: string | null) {
  if (!iso) return "Sin fecha";
  const fechaCivil = iso.length === 10;
  const fecha = new Date(fechaCivil ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(fecha.getTime())) return "Sin fecha";
  return fecha.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: fechaCivil ? "UTC" : "America/Bogota" });
}

export function fechaHoraTrabajo(iso?: string | null) {
  if (!iso) return "Sin fecha";
  if (iso.length === 10) return fechaTrabajo(iso);
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "Sin fecha";
  return fecha.toLocaleString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Bogota",
  });
}

export function EstadoTrabajo({ tarea }: { tarea: Tarea }) {
  return (
    <span className={styles.estadoTrabajo} data-estado={tarea.estado}>
      {tarea.estado === "cancelada" && <Ban size={13} strokeWidth={1.75} aria-hidden="true" />}
      {ESTADOS_TRABAJO[tarea.estado]}
    </span>
  );
}

function urlDriveRapida(tarea: Tarea): string | null {
  const entregas = elementosEntregaDrive(tarea);
  if (entregas[0]?.url && enlaceReferenciaDrive(entregas[0].url)) return entregas[0].url;
  if (tarea.drive_carpeta_url && enlaceReferenciaDrive(tarea.drive_carpeta_url)) return tarea.drive_carpeta_url;
  return null;
}

export function FilaTrabajo({ tarea, origen, id, novedad, resaltado, soloLectura, accion }: { tarea: Tarea; origen: string; id?: string; novedad?: boolean; resaltado?: boolean; soloLectura?: boolean; accion?: ReactNode }) {
  const persona = tarea.asignado?.nombre ?? "Sin asignar";
  const fecha = fechaEntrega(tarea);
  const activa = tarea.estado === "pendiente" || tarea.estado === "rechazada";
  const nivelPlazo = fecha ? (activa ? fecha.nivel : "normal") : "normal";
  const textoPlazo = !fecha
    ? "Sin fecha límite"
    : activa && fecha.nivel === "vencida"
      ? fecha.etiquetaVencida
      : fecha.relativa.replace(/^Entrega hoy a las /, "Hoy ");
  const driveUrl = urlDriveRapida(tarea);

  return (
    <li id={id} className={styles.filaTrabajo} data-resaltado={resaltado || undefined} data-acciones={accion || driveUrl ? true : undefined}>
      <div className={styles.trabajoTitulo}>
        <strong title={tarea.titulo}>
          {tarea.titulo}
          {novedad && <span className={styles.novedad} aria-label="Nuevo" />}
        </strong>
        <span className={styles.trabajoCliente} title={tarea.cliente?.nombre}>
          {tarea.cliente && <Avatar {...avatarCliente(tarea.cliente)} tamano={20} aria-hidden="true" />}
          <span className={styles.trabajoClienteNombre}>{tarea.cliente?.nombre ?? "Sin cliente"}</span>
        </span>
      </div>
      <div className={styles.trabajoPersona}>
        <Avatar {...avatarPersona({ id: tarea.asignado_a, nombre: persona, foto_path: tarea.asignado?.foto_path })} tamano={28} aria-hidden="true" />
        <span title={persona}>{persona}</span>
      </div>
      <div className={styles.trabajoMeta}>
        <span>{tarea.tipo?.nombre ?? "Trabajo"}</span>
        <small className={styles.plazoPill} data-nivel={nivelPlazo} title={fecha ? `${fecha.absoluta} · ${fecha.relativa}` : undefined}>
          {nivelPlazo === "vencida" ? (
            <AlertTriangle size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : nivelPlazo === "hoy" ? (
            <Clock size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <CalendarDays size={13} strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{textoPlazo}</span>
        </small>
      </div>
      <EstadoTrabajo tarea={tarea} />
      <div className={styles.filaAcciones}>
        {driveUrl && (
          <EnlaceExterno
            href={driveUrl}
            className="rc-btn rc-btn--secundario rc-btn--icono"
            aria-label={`Abrir carpeta o entrega en Drive de ${tarea.titulo}`}
            title="Abrir en Drive"
          >
            <FolderOpen size={15} strokeWidth={1.75} aria-hidden="true" />
          </EnlaceExterno>
        )}
        <Link
          className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.abrir}`}
          href={soloLectura ? `/tareas?tarea=${tarea.id}#tarea-${tarea.id}` : `/trabajos/${tarea.id}?desde=${encodeURIComponent(origen)}`}
          aria-label={`Abrir trabajo: ${tarea.titulo}`}
        >
          Abrir <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
        {accion}
      </div>
    </li>
  );
}
