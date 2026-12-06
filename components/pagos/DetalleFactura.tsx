import { ChevronDown, X } from "lucide-react";
import Link from "next/link";
import type { Factura, Tarea } from "@/lib/types";
import styles from "./pagos.module.css";

const zona = "America/Bogota";
const pesos = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const fechaCorta = new Intl.DateTimeFormat("es-CO", { timeZone: zona, dateStyle: "medium" });
const mesLargo = new Intl.DateTimeFormat("es-CO", { timeZone: zona, month: "long", year: "numeric" });

export function montoFactura(valor: number) {
  return pesos.format(valor);
}

function fechaValida(valor?: string | null) {
  if (!valor || valor.startsWith("0001-")) return null;
  const fecha = new Date(valor.length === 10 ? `${valor}T12:00:00Z` : valor);
  return Number.isFinite(fecha.getTime()) ? fecha : null;
}

export function fechaFactura(valor?: string | null) {
  const fecha = fechaValida(valor);
  return fecha ? fechaCorta.format(fecha) : null;
}

export function periodoFactura(factura: Factura, hasta = new Date().toISOString()) {
  const desde = fechaFactura(factura.creada_en);
  const fin = fechaFactura(hasta);
  if (!desde || !fin) return "Periodo sin fecha registrada";
  return desde === fin ? desde : `Del ${desde} al ${fin}`;
}

export function ordenarPagos(facturas: Factura[]) {
  return [...facturas].sort((a, b) => {
    const fecha = (f: Factura) => fechaValida(f.pagada_en)?.getTime() ?? -Infinity;
    return fecha(b) - fecha(a) || b.id - a.id;
  });
}

export function agruparPagosPorMes(facturas: Factura[]) {
  const meses = new Map<string, Factura[]>();
  for (const factura of ordenarPagos(facturas)) {
    const fecha = fechaValida(factura.pagada_en);
    const mes = fecha ? mesLargo.format(fecha) : "Sin fecha de pago";
    const grupo = meses.get(mes);
    if (grupo) grupo.push(factura);
    else meses.set(mes, [factura]);
  }
  return meses;
}

export function LineasFactura({
  lineas,
  persona,
  onQuitarLinea,
  quitandoLineaId,
}: {
  lineas: Tarea[];
  persona?: string;
  onQuitarLinea?: (linea: Tarea) => void;
  quitandoLineaId?: number | null;
}) {
  const buscarPersona = persona ? `&persona=${encodeURIComponent(persona)}` : "";
  return (
    <ul className={styles.lineas}>
      {lineas.map((linea) => {
        const fecha = fechaFactura(linea.resuelta_en);
        const datos = [linea.tipo?.nombre, linea.cliente?.nombre, fecha].filter(Boolean).join(" · ");
        const precio = linea.precio_congelado == null ? "Sin monto" : montoFactura(linea.precio_congelado);
        const minutos = linea.tipo?.unidad === "minuto" && linea.cantidad_aceptada != null && linea.precio_unitario_congelado != null
          ? `${linea.cantidad_aceptada} min × ${montoFactura(linea.precio_unitario_congelado)}`
          : null;
        return (
          <li key={linea.id} className={onQuitarLinea ? `${styles.linea} ${styles.lineaConAccion}` : styles.linea}>
            <div className={styles.datos}>
              {linea.asignado_a ? (
                <Link className={styles.enlace} href={`/trabajos/${linea.id}?origen=factura${buscarPersona}`}>{linea.titulo}</Link>
              ) : (
                <strong>{linea.titulo}</strong>
              )}
              {datos && <span className={styles.secundario}>{datos}</span>}
            </div>
            <div className={styles.importe}>
              <strong>{precio}</strong>
              {minutos && <span className={styles.secundario}>{minutos}</span>}
            </div>
            {onQuitarLinea && (
              <button
                type="button"
                className={styles.quitarLinea}
                aria-label={`Quitar "${linea.titulo}" de la factura`}
                title="Quitar de la factura"
                disabled={quitandoLineaId === linea.id}
                onClick={() => onQuitarLinea(linea)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PagoRegistrado({ factura, persona }: { factura: Factura; persona?: string }) {
  const fecha = fechaFactura(factura.pagada_en);
  const lineas = factura.lineas ?? [];
  return (
    <details className={styles.pago}>
      <summary className={styles.resumen}>
        <span className={styles.datos}>
          <strong>Factura #{factura.id}</strong>
          <span className={styles.secundario}>
            {fecha ? <>Pagada el <time dateTime={factura.pagada_en ?? undefined}>{fecha}</time></> : "Fecha de pago sin registrar"}
          </span>
        </span>
        <strong className={styles.importe}>{montoFactura(factura.total)}</strong>
        <ChevronDown className={styles.flecha} size={16} aria-hidden="true" />
      </summary>
      <div className={styles.detallePago}>
        {lineas.length ? <LineasFactura lineas={lineas} persona={persona} /> : (
          <p className={styles.secundario}>Esta factura no tiene un detalle de trabajos disponible.</p>
        )}
      </div>
    </details>
  );
}
