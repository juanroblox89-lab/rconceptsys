"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, fetchApi } from "@/lib/api";
import { avatarCliente, opcionCliente } from "@/lib/avatar-identidad";
import { Avatar } from "@/components/ui/Avatar";
import type { Cliente, Tarea } from "@/lib/types";
import { Boton } from "@/components/ui/Boton";
import { Campo } from "@/components/ui/Campo";
import { Casilla } from "@/components/ui/Casilla";
import { Modal } from "@/components/ui/Modal";
import estilos from "./ArchivadosConfiguracion.module.css";

const zonaDia = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" });
const zonaVisible = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium" });
const fechaArchivo = (t: Tarea) => t.archivado_en ?? t.archivado_asignado_en ?? "";
const diaArchivado = (t: Tarea) => fechaArchivo(t) ? zonaDia.format(new Date(fechaArchivo(t))) : "";
const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const maxSeleccion = 30;

/** Todos los archivados viven aquí: el admin ve los de administración (y puede eliminar); el resto, sus tareas archivadas. */
export function ArchivadosConfiguracion({ admin }: { admin: boolean }) {
  const [lista, setLista] = useState<Tarea[] | null>(null);
  const [intento, setIntento] = useState(0);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [buscar, setBuscar] = useState("");
  const [cliente, setCliente] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [confirmacion, setConfirmacion] = useState<number[]>([]);
  const [frase, setFrase] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vigente = true;
    (admin ? fetchApi<{ tareas: Tarea[] }>("/api/admin/tareas?archivadas=1", { cache: "no-store" }).then(r => r.tareas) : api.getTareas(undefined, true))
      .then(r => { if (vigente) setLista(r); })
      .catch(() => { if (vigente) setError("No pudimos cargar los trabajos archivados."); });
    return () => { vigente = false; };
  }, [intento, admin]);

  const clientes = new Map<number, Cliente>();
  for (const t of lista ?? []) if (t.cliente_id && t.cliente) clientes.set(t.cliente_id, t.cliente);
  const visibles = (lista ?? []).filter(t => {
    const dia = diaArchivado(t);
    return (!cliente || (cliente === "sin" ? !t.cliente_id : String(t.cliente_id) === cliente)) &&
      (!desde || dia >= desde) && (!hasta || dia <= hasta) &&
      normalizar(`${t.titulo} ${t.descripcion ?? ""} ${t.cliente?.nombre ?? ""}`).includes(normalizar(buscar.trim()));
  }).toSorted((a, b) => fechaArchivo(b).localeCompare(fechaArchivo(a)));

  async function desarchivar() {
    setOcupado(true); setError(""); setAviso("");
    const resultados = await Promise.allSettled(seleccion.map(async id => {
      await api.archivarTarea(id, false);
      return id;
    }));
    const listos = resultados.flatMap(r => r.status === "fulfilled" ? [r.value] : []);
    setLista(v => v?.filter(t => !listos.includes(t.id)) ?? []);
    setSeleccion(v => v.filter(id => !listos.includes(id)));
    if (listos.length !== resultados.length) setError("No se pudieron desarchivar todos. Puedes reintentar los que siguen seleccionados.");
    if (listos.length) setAviso(`Trabajos desarchivados: ${listos.length}.`);
    setOcupado(false);
  }

  async function eliminar() {
    setOcupado(true); setAviso(""); setError("");
    try {
      const r = await fetchApi<{ eliminados: number; storage_pendiente: boolean }>("/api/admin/tareas/archivadas/borrar", {
        method: "POST", body: JSON.stringify({ ids: confirmacion, confirmacion: frase.trim() }),
      });
      setLista(v => v?.filter(t => !confirmacion.includes(t.id)) ?? []);
      setSeleccion(v => v.filter(id => !confirmacion.includes(id)));
      setConfirmacion([]);
      setAviso(`Trabajos eliminados: ${r.eliminados}.${r.storage_pendiente ? " La limpieza de archivos de la app continúa en segundo plano." : ""}`);
    } catch (e) { setError(e instanceof Error ? e.message : "No pudimos eliminar los trabajos."); }
    finally { setOcupado(false); }
  }

  return <section className={estilos.panel} data-rc-panel aria-labelledby="config-archivados">
    <h2 id="config-archivados">Archivados</h2>
    <p>{admin ? "Consulta y recupera los trabajos archivados." : "Consulta y recupera tus tareas archivadas."}</p>
    {!lista ? (error ? <Boton variante="secundario" onClick={() => { setError(""); setIntento(v => v + 1); }}>Reintentar</Boton> : <p role="status">Cargando trabajos…</p>) : <>
      <div className={estilos.filtros}>
        <Campo etiqueta="Buscar trabajos" placeholder="Nombre o descripción" type="search" value={buscar} onChange={e => setBuscar(e.target.value)} />
        <Campo etiqueta="Cliente" como="select" value={cliente} onChange={e => setCliente(e.target.value)}
          opciones={[{ valor: "", etiqueta: "Todos" }, { valor: "sin", etiqueta: "Sin cliente" }, ...[...clientes.values()].sort((a,b) => a.nombre.localeCompare(b.nombre,"es")).map(opcionCliente)]} />
        <Campo etiqueta="Archivado desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Campo etiqueta="Archivado hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
      </div>
      <div className={estilos.acciones}>
        <span>{seleccion.length} seleccionados</span>
        <Boton tamano="sm" variante="secundario" disabled={!seleccion.length || ocupado} onClick={() => void desarchivar()}>Desarchivar</Boton>
        {admin && <Boton tamano="sm" variante="peligro" disabled={!seleccion.length || ocupado} onClick={() => { setFrase(""); setError(""); setConfirmacion([...seleccion]); }}>Eliminar definitivamente</Boton>}
      </div>
      {visibles.length ? <ul className={estilos.lista}>{visibles.map(t => <li key={t.id}>
        <Casilla etiqueta={`Seleccionar ${t.titulo}`} aria-label={`Seleccionar ${t.titulo}`} checked={seleccion.includes(t.id)} disabled={ocupado || (!seleccion.includes(t.id) && seleccion.length >= maxSeleccion)}
          onChange={e => setSeleccion(s => e.target.checked ? [...s, t.id] : s.filter(id => id !== t.id))} />
        <div><Link href={`/trabajos/${t.id}`} title={t.titulo}>{t.titulo}</Link>
          <small>{t.cliente?.nombre ?? "Sin cliente"}{fechaArchivo(t) ? ` · ${zonaVisible.format(new Date(fechaArchivo(t)))}` : ""}</small></div>
      </li>)}</ul> : <p>{lista.length ? "No hay trabajos que coincidan con los filtros." : "Aún no hay trabajos archivados."}</p>}
    </>}
    {aviso && <p role="status">{aviso}</p>}
    {!confirmacion.length && error && <p role="alert">{error}</p>}
    <Modal abierto={confirmacion.length > 0} titulo="Eliminar definitivamente" onCerrar={() => { if (!ocupado) setConfirmacion([]); }}
      descripcion={`Se eliminarán ${confirmacion.length === 1 ? "1 trabajo y todos sus datos" : `${confirmacion.length} trabajos y todos sus datos`}. No se puede deshacer. Las carpetas y archivos de Google Drive no se tocarán.`}
      accionSecundaria={<Boton variante="secundario" disabled={ocupado} onClick={() => setConfirmacion([])}>Cancelar</Boton>}
      accionPrimaria={<Boton variante="peligro" cargando={ocupado} disabled={frase.trim() !== "ELIMINAR" && frase.trim() !== String(confirmacion.length)} onClick={() => void eliminar()}>Eliminar definitivamente</Boton>}>
      <Campo etiqueta={`Escribe ELIMINAR o ${confirmacion.length}`} value={frase} onChange={e => setFrase(e.target.value)} autoComplete="off" disabled={ocupado} />
      {error && <p role="alert">{error}</p>}
    </Modal>
  </section>;
}
