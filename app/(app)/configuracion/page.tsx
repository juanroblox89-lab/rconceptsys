"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle } from "lucide-react";
import { api } from "@/lib/api";
import type { PreferenciasNotificaciones } from "@/lib/types";
import { TIPO_RECORDATORIO_NORMAL, TIPO_RECORDATORIO_URGENTE } from "@/lib/recordatorios";
import { FormularioCelular } from "@/components/Celular";
import { AvisosPush } from "@/components/AvisosPush";
import { ActualizacionesApp } from "@/components/ActualizacionesApp";
import { ArchivadosConfiguracion } from "@/components/ArchivadosConfiguracion";
import { RecordatoriosConfiguracion } from "@/components/RecordatoriosConfiguracion";
import { CampoHora } from "@/components/ui/CamposEspeciales";
import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import { Casilla } from "@/components/ui/Casilla";
import { Boton } from "@/components/ui/Boton";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useCambiosSinGuardar } from "@/components/CambiosSinGuardar";
import styles from "@/components/FlujoTrabajo.module.css";
import conf from "./configuracion.module.css";

import { tiposAviso } from "@/lib/tipos-aviso";

const tiposRecordatorio = new Set<string>([TIPO_RECORDATORIO_NORMAL, TIPO_RECORDATORIO_URGENTE]);
const tipos = Object.entries(tiposAviso).filter(([k]) => !tiposRecordatorio.has(k));

export default function ConfiguracionPage() {
  const [prefs, setPrefs] = useState<PreferenciasNotificaciones | null>(null);
  const [prefsGuardadas, setPrefsGuardadas] = useState<PreferenciasNotificaciones | null>(null);
  const [admin, setAdmin] = useState(false);
  const [estado, setEstado] = useState({ texto: "", error: false });
  const [ocupado, setOcupado] = useState(false);
  const [intento, setIntento] = useState(0);
  useCambiosSinGuardar(
    Boolean(prefs && prefsGuardadas) && JSON.stringify(prefs) !== JSON.stringify(prefsGuardadas),
  );
  useEffect(() => {
    let vigente = true;
    Promise.all([api.getYo(), api.getPreferenciasNotificaciones()]).then(([p, datos]) => {
      if (vigente) { setAdmin(p.es_admin); setPrefs(datos); setPrefsGuardadas(datos); }
    }).catch(() => { if (vigente) setEstado({ texto: "No pudimos cargar tus preferencias.", error: true }); });
    return () => { vigente = false; };
  }, [intento]);

  function alternarTipoSilenciado(tipo: string, silenciar: boolean) {
    if (!prefs) return;
    const actuales = prefs.tipos_silenciados.filter((t) => t !== tipo);
    setPrefs({ ...prefs, tipos_silenciados: silenciar ? [...actuales, tipo] : actuales });
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!prefs || ocupado) return;
    setOcupado(true); setEstado({ texto: "", error: false });
    try {
      const actualizadas = await api.guardarPreferenciasNotificaciones(prefs);
      setPrefs(actualizadas);
      setPrefsGuardadas(actualizadas);
      setEstado({ texto: "Preferencias guardadas.", error: false });
    }
    catch (e) { setEstado({ texto: e instanceof Error ? e.message : "No se pudieron guardar.", error: true }); }
    finally { setOcupado(false); }
  }

  const silenciaNormal = Boolean(prefs?.tipos_silenciados.includes(TIPO_RECORDATORIO_NORMAL));
  const silenciaUrgente = Boolean(prefs?.tipos_silenciados.includes(TIPO_RECORDATORIO_URGENTE));

  return <div className={`${styles.pagina} ${conf.pagina}`}>
    <CabeceraPagina titulo="Configuración" />
    {!prefs ? (estado.error ? <><p role="alert">{estado.texto}</p><Boton onClick={() => { setEstado({ texto: "", error: false }); setIntento(intento + 1); }}>Reintentar</Boton></> : <Esqueleto filas={5} />) :
      <form id="preferencias-avisos" className={styles.form} onSubmit={guardar}>
        <fieldset className={conf.tarjeta} disabled={ocupado} data-rc-panel>
          <legend>Notificaciones</legend>
          <p className={styles.ayuda}>Las menciones siempre llegan. El horario de silencio solo aplaza los avisos al dispositivo.</p>
          <Casilla contenedorClassName={conf.opcion} etiqueta="Silenciar chat del equipo" checked={prefs.silenciar_chat} onChange={e => setPrefs({ ...prefs, silenciar_chat: e.target.checked })} />
          <div className={conf.separador}>
            <Casilla
              contenedorClassName={conf.opcion}
              etiqueta="Silenciar recordatorios normales de trabajos pendientes"
              checked={silenciaNormal}
              onChange={(e) => alternarTipoSilenciado(TIPO_RECORDATORIO_NORMAL, e.target.checked)}
            />
            <Casilla
              contenedorClassName={conf.opcion}
              etiqueta="Silenciar recordatorios urgentes de trabajos próximos a vencer"
              checked={silenciaUrgente}
              onChange={(e) => alternarTipoSilenciado(TIPO_RECORDATORIO_URGENTE, e.target.checked)}
            />
            <p className={silenciaUrgente ? conf.avisoUrgente : conf.notaUrgente} role={silenciaUrgente ? "status" : undefined}>
              <AlertTriangle size={15} strokeWidth={1.8} aria-hidden="true" />
              <span>
                {silenciaUrgente
                  ? "No recomendamos silenciar los recordatorios urgentes: dejarás de recibir avisos cuando un trabajo esté próximo a vencer."
                  : "También puedes silenciar los recordatorios urgentes, aunque no recomendamos hacerlo."}
              </span>
            </p>
          </div>
        </fieldset>
        <fieldset className={conf.tarjeta} disabled={ocupado} data-rc-panel>
          <legend>Tipos de aviso</legend>
          <div className={conf.opciones}>{tipos.filter(([k]) => admin || !["entrega-hecha", "solicitud"].includes(k)).map(([k, texto]) => <Casilla key={k} contenedorClassName={conf.opcion} etiqueta={texto} checked={!prefs.tipos_silenciados.includes(k)} onChange={(e) => alternarTipoSilenciado(k, !e.target.checked)} />)}</div>
        </fieldset>
        <fieldset className={conf.tarjeta} disabled={ocupado} data-rc-panel>
          <legend>Horario de silencio (hora de Bogotá)</legend>
          <p className={styles.ayuda}>Las menciones y los recordatorios urgentes llegan incluso durante el horario de silencio.</p>
          <div className={conf.horario}><CampoHora etiqueta="Desde" valor={prefs.silencio_desde} onCambio={valor => setPrefs({ ...prefs, silencio_desde: valor })} disabled={ocupado} />
          <CampoHora etiqueta="Hasta" valor={prefs.silencio_hasta} onCambio={valor => setPrefs({ ...prefs, silencio_hasta: valor })} disabled={ocupado} /></div>
          <div><Boton variante="secundario" tamano="sm" disabled={ocupado || (!prefs.silencio_desde && !prefs.silencio_hasta)} onClick={() => setPrefs({ ...prefs, silencio_desde: "", silencio_hasta: "" })}>Quitar horario</Boton></div>
        </fieldset>
        <footer className={conf.acciones}>
          {estado.texto && <p role={estado.error ? "alert" : "status"}>{estado.texto}</p>}
          <Boton type="submit" variante="guardar" cargando={ocupado}>Guardar preferencias</Boton>
        </footer>
      </form>}
    {admin && <RecordatoriosConfiguracion />}
    <ArchivadosConfiguracion admin={admin} />
    <FormularioCelular />
    <AvisosPush />
    <ActualizacionesApp />
  </div>;
}
