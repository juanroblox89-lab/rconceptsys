"use client";

import { ArrowUpRight, Check, CircleAlert, ClipboardCheck, Search } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import type { AccionRIA } from "@/lib/ria";
import { Boton } from "./ui/Boton";
import styles from "./RIAAccion.module.css";

type Props = {
  accion: AccionRIA;
  ocupada?: boolean;
  error?: string;
  onDecidir: (confirmar: boolean) => void;
};

export function TarjetaAccionRIA({ accion, ocupada, error, onDecidir }: Props) {
  const etiqueta = useId();
  const { estado, resultado } = accion;
  const pendiente = estado === "pendiente";
  const esperando = estado === "ejecutando";
  const fallo = estado === "fallida" || estado === "vencida";
  const Icono = estado === "hecha" ? Check : fallo ? CircleAlert : ClipboardCheck;
  const titulo = pendiente ? "Confirma el cambio" : esperando ? "Acción en curso" : estado === "hecha" ? "Acción completada" : estado === "cancelada" ? "Acción cancelada" : estado === "vencida" ? "La solicitud venció" : "No se pudo completar";
  const destino = resultado?.enlace ?? "";
  const enlace = /^\/(?:trabajos|clientes)\/\d+(?:\?desde=tareas)?$/.test(destino) ? destino : "";
  return <section className={styles.tarjeta} aria-labelledby={etiqueta} aria-busy={ocupada || esperando}>
    <div className={styles.encabezado}>
      <Icono size={17} strokeWidth={1.5} aria-hidden="true" />
      <h2 id={etiqueta}>{titulo}</h2>
    </div>
    {pendiente ? <>
      <p className={styles.resumen} tabIndex={accion.resumen.length > 340 ? 0 : undefined}>{accion.resumen}</p>
      <p className={styles.secundario}>Tienes hasta 15 minutos para confirmarlo.</p>
      <div className={styles.botones}>
        <Boton variante="secundario" tamano="sm" disabled={ocupada} onClick={() => onDecidir(false)}>Cancelar</Boton>
        <Boton tamano="sm" disabled={ocupada} onClick={() => onDecidir(true)}>Confirmar</Boton>
      </div>
      {ocupada && <p role="status" className={styles.secundario}>Procesando tu decisión…</p>}
    </> : <p role={fallo ? "alert" : "status"} className={styles.resumen}>
      {resultado?.mensaje || (esperando ? "RIA está aplicando el cambio. No vuelvas a solicitarlo." : estado === "cancelada" ? "No se hicieron cambios." : estado === "vencida" ? "Pídele a RIA que prepare el cambio de nuevo." : "No pudimos guardar el cambio.")}
    </p>}
    {estado === "hecha" && enlace && <Link className={styles.enlace} href={enlace}>
      {enlace.startsWith("/clientes/") ? "Abrir ficha" : "Abrir tarea"}<ArrowUpRight size={15} aria-hidden="true" />
    </Link>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {esperando && <Boton variante="secundario" tamano="sm" disabled={ocupada} onClick={() => onDecidir(true)}>Comprobar estado</Boton>}
  </section>;
}

export function ProgresoHerramientaRIA({ texto }: { texto: string }) {
  return <p role="status" className={styles.progreso}>
    <Search size={15} strokeWidth={1.5} aria-hidden="true" />
    <span>{texto}</span>
  </p>;
}
