import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { ChevronRight, ExternalLink, FileText, FolderOpen } from "lucide-react";
import { enlaceReferenciaDrive, nombreReferenciaVisible, referenciasDelTrabajo } from "@/lib/referencias-trabajo";
import type { ReferenciaDriveTrabajo, Tarea } from "@/lib/types";
import styles from "../FlujoTrabajo.module.css";

export function AbrirReferenciaTrabajo({ referencia }: { referencia: ReferenciaDriveTrabajo }) {
  if (!enlaceReferenciaDrive(referencia.url)) return null;
  const nombre = nombreReferenciaVisible(referencia);
  return <EnlaceExterno className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.botonReferenciaTrabajo}`} href={referencia.url} aria-label={`Abrir ${nombre}`}>
    <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" /><span>Abrir</span>
  </EnlaceExterno>;
}

/** Trabajos de edición: sus referencias son el material a editar. */
export const esTrabajoEdicion = (tarea: Tarea) => /edici[oó]n/i.test(tarea.tipo?.nombre ?? "");

/** Ruta de Drive como jerarquía (sin «Mi unidad»), para ubicar de un vistazo dónde está cada medio. */
function RutaJerarquia({ ruta }: { ruta: string }) {
  const partes = ruta.split("/").map(p => p.trim()).filter(p => p && !/^mi unidad$/i.test(p));
  if (!partes.length) return null;
  return <span className={styles.rutaReferenciaTrabajo} title={ruta}>
    {partes.map((p, i) => <span key={i} className={styles.rutaPaso}>{i > 0 && <ChevronRight size={11} strokeWidth={2} aria-hidden="true" />}{p}</span>)}
  </span>;
}

export function ReferenciasDriveTrabajo({ tarea, panel = false }: { tarea: Tarea; panel?: boolean }) {
  const referencias = referenciasDelTrabajo(tarea).filter(r => enlaceReferenciaDrive(r.url));
  if (!referencias.length) return null;
  const titulo = esTrabajoEdicion(tarea) ? "Medios para edición" : "Referencias de Drive";
  return <section className={`${styles.referenciasTrabajo} ${panel ? styles.panel : ""}`} aria-label={titulo}>
    {panel ? <h2>{titulo}</h2> : <strong>{titulo}</strong>}
    <ul className={styles.referencias}>
      {referencias.map(ref => {
        const Icono = ref.tipo === "carpeta" ? FolderOpen : FileText;
        const nombre = nombreReferenciaVisible(ref);
        return <li className={styles.referenciaTrabajo} key={ref.id || ref.url}>
          <Icono size={17} strokeWidth={1.75} aria-hidden="true" />
          <div className={styles.referenciaTexto}>
            {ref.ruta && <RutaJerarquia ruta={ref.ruta} />}
            <span className={styles.nombreReferenciaTrabajo} title={nombre}>{nombre}</span>
          </div>
          <div className={styles.accionesReferenciaTrabajo}><AbrirReferenciaTrabajo referencia={{ ...ref, nombre }} /></div>
        </li>;
      })}
    </ul>
  </section>;
}
