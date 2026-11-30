"use client";

import { useId, useState } from "react";
import { Archive, ArchiveRestore, ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { reglasTrabajo } from "@/lib/especificaciones-trabajo";
import type { Publicacion, Tarea } from "@/lib/types";
import { Boton } from "./ui/Boton";
import { Campo } from "./ui/Campo";
import { Modal } from "./ui/Modal";
import { EnlaceExterno } from "./ui/EnlaceExterno";
import { useAviso } from "./ui/Aviso";
import styles from "./FlujoTrabajo.module.css";

export function trabajoDeVideo(t: Tarea) {
  return reglasTrabajo(t.tipo).permite_enlaces_publicacion;
}

export function enlacesDeTexto(texto: string) {
  return texto.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
}

export function CampoPublicaciones({ valor, onCambio, disabled, requerido }: { valor: string; onCambio(v: string): void; disabled?: boolean; requerido?: boolean }) {
  const ayuda = useId();
  return <div className={styles.lista}>
    <Campo etiqueta={requerido ? "Enlaces de publicación (obligatorio)" : "Enlaces de publicación (opcional)"} como="textarea" filas={3} maxLength={15010}
      placeholder="https://www.instagram.com/…" aria-describedby={ayuda} value={valor} disabled={disabled}
      onChange={e => onCambio(e.target.value)} />
    <p id={ayuda} className={styles.ayuda}>Pega un enlace por línea, hasta 10. Se detecta la red automáticamente.</p>
  </div>;
}

export function ListaPublicaciones({ enlaces }: { enlaces: Publicacion[] }) {
  return enlaces.length ? <ul className={styles.publicaciones}>{enlaces.map(p => <li key={p.url}>
    <EnlaceExterno href={p.url} title={p.url} className={styles.publicacion}><strong>{p.red}</strong><span>{p.url}</span><ExternalLink size={15} aria-hidden="true" /></EnlaceExterno>
  </li>)}</ul> : <p className={styles.ayuda}>Sin publicaciones.</p>;
}

export function PublicacionesTrabajo({ tarea, editable, onGuardado }: { tarea: Tarea; editable: boolean; onGuardado(enlaces: Publicacion[]): void }) {
  const [edicion, setEdicion] = useState(false);
  const [texto,setTexto] = useState("");
  const [ocupado,setOcupado] = useState(false);
  const [error,setError] = useState("");
  const form = useId();
  const enlaces = tarea.publicaciones ?? [];
  if (!enlaces.length && (!trabajoDeVideo(tarea) || (tarea.estado !== "hecha" && tarea.estado !== "aceptada"))) return null;
  return <section className={styles.panel} aria-label="Publicaciones">
    <h2>Publicaciones</h2>
    <ListaPublicaciones enlaces={enlaces} />
    {editable && trabajoDeVideo(tarea) && ["hecha", "aceptada"].includes(tarea.estado) && <Boton tamano="sm" variante="secundario" onClick={() => { setTexto(enlaces.map(e => e.url).join("\n")); setError(""); setEdicion(true); }}>{enlaces.length ? "Editar enlaces" : "Añadir enlaces"}</Boton>}
    {edicion && <Modal titulo="Enlaces de publicación" descripcion="Guardar reemplaza la lista actual de enlaces." onCerrar={() => { if (!ocupado) setEdicion(false); }}
      accionSecundaria={<Boton variante="secundario" disabled={ocupado} onClick={() => setEdicion(false)}>Cancelar</Boton>}
      accionPrimaria={<Boton variante="guardar" form={form} type="submit" cargando={ocupado}>Guardar enlaces</Boton>}>
      <form id={form} className={styles.form} onSubmit={async e => {
        e.preventDefault(); if (ocupado) return; setOcupado(true); setError("");
        try { onGuardado(await api.guardarPublicaciones(tarea.id, enlacesDeTexto(texto))); setEdicion(false); }
        catch(e) { setError(e instanceof Error ? e.message : "No pudimos guardar los enlaces."); }
        finally { setOcupado(false); }
      }}><CampoPublicaciones valor={texto} onCambio={setTexto} disabled={ocupado} />
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </form>
    </Modal>}
  </section>;
}

export function BotonArchivoTrabajo({
  tarea,
  admin,
  onCambio,
  onDeshacer,
}: {
  tarea: Tarea;
  admin: boolean;
  onCambio(archivado: boolean): void;
  onDeshacer?: () => void;
}) {
  const { mostrarAviso } = useAviso();
  const [ocupado, setOcupado] = useState(false);
  if (!(tarea.estado === "aceptada" || tarea.estado === "hecha" || (admin && tarea.estado === "cancelada"))) return null;
  const archivado = Boolean(admin ? tarea.archivado_en : tarea.archivado_asignado_en);
  const Icon = archivado ? ArchiveRestore : Archive;
  return (
    <Boton
      variante="secundario"
      tamano="sm"
      cargando={ocupado}
      onClick={async () => {
        setOcupado(true);
        try {
          const destino = !archivado;
          await api.archivarTarea(tarea.id, destino);
          onCambio(destino);
          if (destino) {
            mostrarAviso({
              tipo: "info",
              titulo: "Trabajo archivado",
              texto: tarea.titulo,
              duracionMs: 6000,
              accion: {
                etiqueta: "Deshacer",
                onClick: async () => {
                  try {
                    await api.archivarTarea(tarea.id, false);
                    if (onDeshacer) onDeshacer();
                    else onCambio(false);
                    mostrarAviso({ tipo: "exito", titulo: "Trabajo restaurado", texto: tarea.titulo });
                  } catch (e) {
                    mostrarAviso({
                      tipo: "error",
                      titulo: "No pudimos deshacer el archivo",
                      texto: e instanceof Error ? e.message : undefined,
                    });
                  }
                },
              },
            });
          } else {
            mostrarAviso({ tipo: "exito", titulo: "Trabajo restaurado", texto: tarea.titulo });
          }
        } catch (e) {
          mostrarAviso({
            tipo: "error",
            titulo: "No pudimos cambiar el archivo",
            texto: e instanceof Error ? e.message : undefined,
          });
        } finally {
          setOcupado(false);
        }
      }}
    >
      <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
      {archivado ? "Desarchivar" : "Archivar"}
    </Boton>
  );
}
