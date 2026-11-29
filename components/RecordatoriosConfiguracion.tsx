"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlarmClock } from "lucide-react";
import { api } from "@/lib/api";
import {
  horasDesdeMinutos,
  minutosDesdeHoras,
  validarConfigRecordatorios,
} from "@/lib/recordatorios";
import type { ConfigRecordatorios } from "@/lib/types";
import { Boton } from "@/components/ui/Boton";
import { Campo } from "@/components/ui/Campo";
import { CampoHora } from "@/components/ui/CamposEspeciales";
import { Casilla } from "@/components/ui/Casilla";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useCambiosSinGuardar } from "@/components/CambiosSinGuardar";
import estilos from "./RecordatoriosConfiguracion.module.css";

interface BorradorRecordatorios {
  activo: boolean;
  normalMin: string;
  umbralHoras: string;
  urgenteMin: string;
  silencioDesde: string;
  silencioHasta: string;
}

function borradorDesdeConfig(cfg: ConfigRecordatorios): BorradorRecordatorios {
  return {
    activo: cfg.activo,
    normalMin: String(cfg.intervalo_normal_min),
    umbralHoras: horasDesdeMinutos(cfg.umbral_urgente_min),
    urgenteMin: String(cfg.intervalo_urgente_min),
    silencioDesde: cfg.silencio_desde,
    silencioHasta: cfg.silencio_hasta,
  };
}

function configDesdeBorrador(b: BorradorRecordatorios): ConfigRecordatorios {
  const normal = b.normalMin.trim() ? Number(b.normalMin.trim()) : NaN;
  const urgente = b.urgenteMin.trim() ? Number(b.urgenteMin.trim()) : NaN;
  return {
    activo: b.activo,
    intervalo_normal_min: Number.isInteger(normal) ? normal : NaN,
    umbral_urgente_min: minutosDesdeHoras(b.umbralHoras),
    intervalo_urgente_min: Number.isInteger(urgente) ? urgente : NaN,
    silencio_desde: b.silencioDesde.trim(),
    silencio_hasta: b.silencioHasta.trim(),
  };
}

export function RecordatoriosConfiguracion() {
  const [borrador, setBorrador] = useState<BorradorRecordatorios | null>(null);
  const [guardado, setGuardado] = useState<BorradorRecordatorios | null>(null);
  const [estado, setEstado] = useState({ texto: "", error: false });
  const [ocupado, setOcupado] = useState(false);
  const [intento, setIntento] = useState(0);

  useCambiosSinGuardar(
    Boolean(borrador && guardado) && JSON.stringify(borrador) !== JSON.stringify(guardado),
  );

  useEffect(() => {
    let vigente = true;
    api
      .adminGetRecordatorios()
      .then((datos) => {
        if (!vigente) return;
        const inicial = borradorDesdeConfig(datos);
        setBorrador(inicial);
        setGuardado(inicial);
      })
      .catch(() => {
        if (vigente) {
          setEstado({ texto: "No pudimos cargar los ajustes de recordatorios.", error: true });
        }
      });
    return () => {
      vigente = false;
    };
  }, [intento]);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!borrador || ocupado) return;
    const payload = configDesdeBorrador(borrador);
    const errorLocal = validarConfigRecordatorios(payload);
    if (errorLocal) {
      setEstado({ texto: errorLocal, error: true });
      return;
    }
    setOcupado(true);
    setEstado({ texto: "", error: false });
    try {
      const actualizados = await api.adminGuardarRecordatorios(payload);
      const siguiente = borradorDesdeConfig(actualizados);
      setBorrador(siguiente);
      setGuardado(siguiente);
      setEstado({ texto: "Ajustes de recordatorios guardados.", error: false });
    } catch (err) {
      setEstado({
        texto: err instanceof Error ? err.message : "No pudimos guardar los ajustes de recordatorios.",
        error: true,
      });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={estilos.panel} data-rc-panel aria-labelledby="config-recordatorios">
      <div className={estilos.cabecera}>
        <span className={estilos.icono} aria-hidden="true">
          <AlarmClock size={16} strokeWidth={1.75} />
        </span>
        <div>
          <h2 id="config-recordatorios">Recordatorios de trabajos pendientes</h2>
          <p className={estilos.ayuda}>
            Avisa al equipo cuando tiene entregas pendientes y aumenta la frecuencia si el plazo está por vencer.
          </p>
        </div>
      </div>

      {!borrador ? (
        estado.error ? (
          <div className={estilos.reintento}>
            <p className={estilos.error} role="alert">{estado.texto}</p>
            <Boton
              variante="secundario"
              tamano="sm"
              onClick={() => {
                setEstado({ texto: "", error: false });
                setIntento((v) => v + 1);
              }}
            >
              Reintentar
            </Boton>
          </div>
        ) : (
          <Esqueleto filas={3} />
        )
      ) : (
        <form className={estilos.form} onSubmit={guardar} noValidate>
          <Casilla
            contenedorClassName={estilos.opcion}
            etiqueta="Activar recordatorios para el equipo"
            checked={borrador.activo}
            disabled={ocupado}
            onChange={(e) => setBorrador({ ...borrador, activo: e.target.checked })}
          />

          <fieldset className={estilos.campos} disabled={ocupado || !borrador.activo}>
            <legend className={estilos.soloLectores}>Frecuencia y horario de silencio de recordatorios</legend>
            <div className={estilos.cuadricula}>
              <Campo
                etiqueta="Intervalo normal (min)"
                type="number"
                inputMode="numeric"
                min={5}
                max={720}
                step={5}
                value={borrador.normalMin}
                onChange={(e) => setBorrador({ ...borrador, normalMin: e.target.value })}
              />
              <Campo
                etiqueta="Umbral urgente (horas)"
                type="number"
                inputMode="decimal"
                min={0.25}
                max={24}
                step={0.25}
                value={borrador.umbralHoras}
                onChange={(e) => setBorrador({ ...borrador, umbralHoras: e.target.value })}
              />
              <Campo
                etiqueta="Intervalo urgente (min)"
                type="number"
                inputMode="numeric"
                min={5}
                max={120}
                step={5}
                value={borrador.urgenteMin}
                onChange={(e) => setBorrador({ ...borrador, urgenteMin: e.target.value })}
              />
            </div>

            <div className={estilos.bloqueSilencio}>
              <span className={estilos.subtitulo}>Horario de silencio para recordatorios normales (hora de Bogotá)</span>
              <div className={estilos.horario}>
                <CampoHora
                  etiqueta="Silencio desde"
                  valor={borrador.silencioDesde}
                  onCambio={(v) => setBorrador({ ...borrador, silencioDesde: v })}
                  disabled={ocupado || !borrador.activo}
                />
                <CampoHora
                  etiqueta="Silencio hasta"
                  valor={borrador.silencioHasta}
                  onCambio={(v) => setBorrador({ ...borrador, silencioHasta: v })}
                  disabled={ocupado || !borrador.activo}
                />
              </div>
              <div className={estilos.filaSilencio}>
                <p className={estilos.ayuda}>
                  Durante estas horas no se envían recordatorios normales. Los urgentes se envían siempre.
                </p>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  disabled={ocupado || !borrador.activo || (!borrador.silencioDesde && !borrador.silencioHasta)}
                  onClick={() => setBorrador({ ...borrador, silencioDesde: "", silencioHasta: "" })}
                >
                  Quitar horario
                </Boton>
              </div>
            </div>
          </fieldset>

          <footer className={estilos.acciones}>
            {estado.texto && (
              <p
                role={estado.error ? "alert" : "status"}
                className={estado.error ? estilos.error : estilos.exito}
              >
                {estado.texto}
              </p>
            )}
            <Boton type="submit" variante="guardar" cargando={ocupado}>
              Guardar recordatorios
            </Boton>
          </footer>
        </form>
      )}
    </section>
  );
}
