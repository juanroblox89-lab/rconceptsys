"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { usePerfilActual } from "@/components/AppShell";
import { agruparPagosPorMes, LineasFactura, montoFactura, PagoRegistrado } from "@/components/pagos/DetalleFactura";
import { Boton } from "@/components/ui/Boton";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import type { FacturaMiaRespuesta } from "@/lib/types";
import detalle from "@/components/pagos/pagos.module.css";
import styles from "./factura.module.css";

export default function MiFacturaPage() {
  const perfil = usePerfilActual();
  const admin = perfil?.es_admin === true && perfil.estado === "aprobado";
  const [datos, setDatos] = useState<FacturaMiaRespuesta | null>(null);
  const [estado, setEstado] = useState<"cargando" | "error" | "lista">("cargando");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    api.getFacturaMia().then(
      (res) => {
        if (!vigente) return;
        setDatos(res);
        setEstado("lista");
      },
      () => { if (vigente) setEstado("error"); },
    );
    return () => { vigente = false; };
  }, [intento]);

  const lineas = datos?.abierta?.lineas ?? [];
  const historial = agruparPagosPorMes(datos?.pagadas ?? []);

  return (
    <div className={styles.container}>
      <CabeceraPagina titulo="Pagos" acciones={admin && <Link className="rc-btn rc-btn--secundario rc-btn--sm" href="/admin?pestana=facturas">Ver facturas del equipo</Link>} />

      {estado === "cargando" && (
        <div role="status" aria-label="Cargando tus pagos"><Esqueleto filas={4} /></div>
      )}

      {estado === "error" && (
        <div className={detalle.panel}>
          <p role="alert">No pudimos cargar tus pagos. Revisa la conexión e inténtalo de nuevo.</p>
          <div className={detalle.acciones}>
            <Boton variante="secundario" onClick={() => { setEstado("cargando"); setIntento((n) => n + 1); }}>Volver a cargar</Boton>
          </div>
        </div>
      )}

      {estado === "lista" && datos && (
        <>
          <dl className={styles.statsRow}>
            <div className={styles.statCard}>
              <dt>Por cobrar</dt>
              <dd>{montoFactura(datos.total_pendiente)}</dd>
            </div>
            <div className={styles.statCard}>
              <dt>Cobrado este mes</dt>
              <dd>{datos.total_pagado_mes == null ? "Sin datos" : montoFactura(datos.total_pagado_mes)}</dd>
            </div>
          </dl>

          <section className={detalle.panel} aria-labelledby="factura-abierta">
            <h2 id="factura-abierta" className={detalle.titulo}>Factura abierta</h2>
            {lineas.length ? <LineasFactura lineas={lineas} /> : (
              <p className={detalle.secundario}>Todavía no tienes trabajos pendientes de pago.</p>
            )}
          </section>

          <section className={detalle.panel} aria-labelledby="historial-pagos">
            <h2 id="historial-pagos" className={detalle.titulo}>Historial de pagos</h2>
            {historial.size === 0 ? (
              <p className={detalle.secundario}>Todavía no hay pagos registrados.</p>
            ) : (
              Array.from(historial, ([mes, facturas]) => (
                <div key={mes} className={detalle.grupo}>
                  <h3 className={`${detalle.subtitulo} ${detalle.mes}`}>{mes}</h3>
                  {facturas.map((factura) => <PagoRegistrado key={factura.id} factura={factura} />)}
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
