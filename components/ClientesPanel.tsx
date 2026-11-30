"use client";

import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, FolderOpen, Plus, Search } from "lucide-react";
import { avatarCliente } from "@/lib/avatar-identidad";
import { api } from "@/lib/api";
import type { Cliente } from "@/lib/types";
import { usePerfilActual } from "./AppShell";
import { Avatar } from "@/components/ui/Avatar";
import { Boton } from "@/components/ui/Boton";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { Esqueleto } from "@/components/ui/Esqueleto";
import styles from "./FlujoTrabajo.module.css";

export function FotoCliente({ cliente, grande = false }: { cliente: Cliente; grande?: boolean }) {
  return <Avatar {...avatarCliente(cliente)} alt="" tamano={grande ? 40 : 28} className={grande ? styles.fotoGrande : undefined} />;
}

function normalizar(s: string) { return s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").trim(); }

export function ClientesPanel({ integrado = false }: { integrado?: boolean }) {
  const [datos, setDatos] = useState<Cliente[] | null>(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [filtro, setFiltro] = useState("");
  const puedeEditar = Boolean(usePerfilActual()?.es_admin);
  const origen = integrado ? "?desde=admin" : "";
  useEffect(() => {
    let vigente = true;
    (puedeEditar ? api.adminGetClientes() : api.getClientes()).then(clientes => { if (vigente) setDatos(clientes ?? []); })
      .catch((e: Error) => { if (vigente) setError(e.message || "No se pudieron cargar los clientes."); });
    return () => { vigente = false; };
  }, [intento, puedeEditar]);
  const clientes = datos?.filter(c => normalizar(c.nombre).includes(normalizar(filtro))) ?? [];
  const accion = puedeEditar && <Link className="rc-btn rc-btn--primario" href={`/clientes/nuevo${origen}`}><Plus size={16} aria-hidden="true" /> Nuevo cliente</Link>;
  return <section className={integrado ? styles.clientes : `${styles.pagina} ${styles.clientes}`}>
    {integrado ? <header className={styles.cabeceraClientes}><h2>Clientes</h2>{accion}</header> : <CabeceraPagina titulo="Clientes" acciones={accion} />}
    {!datos ? (error ? <><p className={styles.error} role="alert">{error}</p><Boton variante="secundario" onClick={() => { setError(""); setIntento(n => n + 1); }}>Reintentar</Boton></> : <Esqueleto filas={4} />) : <>
      <div className={styles.buscarCliente}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Buscar clientes" placeholder="Buscar clientes" value={filtro} onChange={e => setFiltro(e.target.value)} /></div>
      <p className={styles.ayuda} role="status">{clientes.length} {clientes.length === 1 ? "cliente" : "clientes"}</p>
      {!clientes.length ? <div className={styles.panel}><p>{filtro ? "No encontramos clientes con ese nombre." : "Sin clientes."}</p></div> :
        <ul className={styles.listaTrabajos}>{clientes.map(c => {
          const driveValido = Boolean(c.drive_url && /^https:\/\/(drive|docs)\.google\.com\//.test(c.drive_url));
          return <li className={styles.filaCliente} key={c.id}>
            <FotoCliente cliente={c} />
            <div>
              <div className={styles.clienteMetaFila}>
                <strong title={c.nombre}>{c.nombre}</strong>
                {!c.activo && <span className={styles.clienteInactivoBadge}>Inactivo</span>}
              </div>
              {c.notas?.trim() ? <small className={styles.notaCliente} title={c.notas.trim()}>{c.notas.trim()}</small> : <small>{c.activo ? "Activo" : "Sin actividad reciente"}</small>}
            </div>
            <div className={styles.filaClienteAcciones}>
              {driveValido && (
                <EnlaceExterno
                  href={c.drive_url!}
                  className="rc-btn rc-btn--secundario rc-btn--sm"
                  aria-label={`Abrir carpeta de Drive de ${c.nombre}`}
                  title="Carpeta de Drive"
                >
                  <FolderOpen size={14} strokeWidth={1.75} aria-hidden="true" /> Drive
                </EnlaceExterno>
              )}
              {puedeEditar && c.activo && (
                <Link
                  className="rc-btn rc-btn--secundario rc-btn--sm"
                  aria-label={`Asignar trabajo a ${c.nombre}`}
                  href={`/trabajos/nuevo?desde=cliente-${c.id}&cliente=${c.id}`}
                >
                  <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Asignar
                </Link>
              )}
              <Link className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.abrir}`} aria-label={`Ver cliente: ${c.nombre}`} href={`/clientes/${c.id}${origen}`}>
                Ver <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </li>;
        })}</ul>}
    </>}
  </section>;
}
