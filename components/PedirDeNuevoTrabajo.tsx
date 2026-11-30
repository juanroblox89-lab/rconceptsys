"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { Tarea } from "@/lib/types";
import { Boton } from "@/components/ui/Boton";
import { diaBogota } from "@/lib/fecha-entrega";
import { reglasTrabajo } from "@/lib/especificaciones-trabajo";
import { RelojEsfera } from "@/components/RelojEsfera";
import { CampoFecha } from "@/components/ui/CamposEspeciales";
import { Campo } from "@/components/ui/Campo";
import { Modal } from "@/components/ui/Modal";
import styles from "./FlujoTrabajo.module.css";

export function BotonPedirDeNuevo({ id, origen, persona, onClick }: {
  id: number; origen?: string; persona?: string; onClick?: () => void;
}) {
  const router = useRouter();
  return <Boton tamano="sm" variante="secundario" className={styles.botonPedirDeNuevo} onClick={onClick ?? (() => {
    const params = new URLSearchParams({ desde: origen ?? "tareas", pedir: "1" });
    if (persona) params.set("persona", persona);
    router.push(`/trabajos/${id}?${params}`);
  })}>Pedir de nuevo</Boton>;
}

export function ModalPedirDeNuevo({ tarea, onCerrar, onGuardado }: {
  tarea: Tarea; onCerrar(): void; onGuardado(actual: Tarea): void;
}) {
  const formId = useId();
  const ayudaId = useId();
  const [motivo, setMotivo] = useState("");
  const [fecha, setFecha] = useState(() => tarea.fecha_limite && tarea.fecha_limite >= diaBogota() ? tarea.fecha_limite : diaBogota());
  const reglas = reglasTrabajo(tarea.tipo);
  const [hora, setHora] = useState(tarea.hora_limite || (reglas.requiere_hora_limite ? reglas.hora_limite_defecto : ""));
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const pendiente = useRef(false);
  const longitud = Array.from(motivo).length;
  const excedido = longitud > 500;
  const cerrar = () => { if (!pendiente.current) onCerrar(); };

  return <Modal className={styles.dialogo} titulo="¿Pedir de nuevo este trabajo?"
    descripcion="El trabajo vuelve a pendiente con el plazo que elijas. Solo puedes hacerlo si aún no se pagó."
    onCerrar={cerrar}
    accionSecundaria={<Boton variante="secundario" disabled={guardando} onClick={cerrar}>Volver</Boton>}
    accionPrimaria={<Boton variante="primario" type="submit" form={formId} cargando={guardando} disabled={excedido} aria-label="Confirmar pedido">Pedir de nuevo</Boton>}>
    <form id={formId} className={styles.formPedirDeNuevo} aria-busy={guardando} onKeyDown={(e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !guardando && !excedido) {
        e.preventDefault();
        e.currentTarget.requestSubmit();
      }
    }} onSubmit={async (e) => {
      e.preventDefault();
      if (pendiente.current || excedido) return;
      pendiente.current = true;
      setGuardando(true);
      setError("");
      let actual: Tarea;
      try {
        actual = await api.adminPedirDeNuevoTarea(tarea.id, motivo.trim(), fecha, hora);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No pudimos volver a pedir el trabajo.");
        return;
      } finally {
        pendiente.current = false;
        setGuardando(false);
      }
      onGuardado(actual);
    }}>
      <div className={styles.camposPlazo}>
        <CampoFecha etiqueta="Fecha de entrega" valor={fecha} onCambio={setFecha} requerido disabled={guardando} />
        <RelojEsfera etiqueta="Hora límite (Bogotá)" valor={hora} onCambio={setHora} permiteVacio={!reglas.requiere_hora_limite} disabled={guardando} />
      </div>
      <Campo etiqueta="Motivo (opcional)" como="textarea" filas={4} value={motivo} disabled={guardando}
        aria-invalid={excedido || undefined} aria-describedby={ayudaId}
        onChange={e => { setMotivo(e.target.value); setError(""); }} />
      <span id={ayudaId} className={excedido ? styles.error : styles.ayuda}>
        {excedido ? "Escribe un motivo de hasta 500 caracteres." : `${longitud}/500 caracteres`}
      </span>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </form>
  </Modal>;
}
