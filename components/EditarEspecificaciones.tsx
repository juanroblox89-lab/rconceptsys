"use client";

import { useState } from 'react';
import { api } from '@/lib/api';
import { reglasTrabajo } from '@/lib/especificaciones-trabajo';
import type { EspecificacionesTrabajo, TipoTrabajo } from '@/lib/types';
import { Boton } from './ui/Boton';
import { Campo } from './ui/Campo';
import { Casilla } from './ui/Casilla';
import { Modal } from './ui/Modal';
import { RelojEsfera } from './RelojEsfera';
import styles from './EditarEspecificaciones.module.css';

export function EditarEspecificaciones({ tipo, cerrar, onGuardado }: { tipo: TipoTrabajo; cerrar: () => void; onGuardado: (t: TipoTrabajo) => void }) {
  const [r, set] = useState(() => reglasTrabajo(tipo));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  function modo(v: EspecificacionesTrabajo['modo_entrega']) {
    set(x => ({ ...x, modo_entrega: v, requiere_entrega_drive: v === 'drive_y_enlace' || (v === 'drive' && x.requiere_entrega_drive), permite_enlaces_publicacion: v !== 'drive' || x.permite_enlaces_publicacion }));
  }
  async function guardar() {
    setOcupado(true); setError('');
    try { onGuardado(await api.adminPatchTrabajo(tipo.id, { especificaciones: r })); cerrar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron guardar las especificaciones.'); }
    finally { setOcupado(false); }
  }
  return <Modal titulo={`Especificaciones · ${tipo.nombre}`} onCerrar={() => { if (!ocupado) cerrar(); }}
    accionSecundaria={<Boton variante="secundario" disabled={ocupado} onClick={cerrar}>Cancelar</Boton>}
    accionPrimaria={<Boton variante="guardar" cargando={ocupado} onClick={() => void guardar()}>Guardar</Boton>}>
    <div className={styles.panel}>
      <Casilla role="switch" etiqueta={<><strong>Permite guion</strong><small>Muestra el guion en la asignación y el trabajo.</small></>} checked={r.permite_guion} disabled={ocupado} onChange={e => set({ ...r, permite_guion: e.target.checked, requiere_guion: e.target.checked && r.requiere_guion })} />
      <Casilla role="switch" etiqueta={<><strong>Requiere guion</strong><small>No se puede asignar sin guion.</small></>} checked={r.requiere_guion} disabled={ocupado || !r.permite_guion} onChange={e => set({ ...r, requiere_guion: e.target.checked })} />
      <Campo como="select" etiqueta="Modo de entrega" value={r.modo_entrega} disabled={ocupado} onChange={e => modo(e.target.value as EspecificacionesTrabajo['modo_entrega'])}>
        <option value="drive">Drive</option><option value="enlace">Enlace de publicación</option><option value="drive_y_enlace">Drive y enlace de publicación</option>
      </Campo>
      <Casilla role="switch" etiqueta={<><strong>Requiere entrega en Drive</strong><small>No admite reemplazarla por WhatsApp.</small></>} checked={r.requiere_entrega_drive} disabled={ocupado || r.modo_entrega !== 'drive'} onChange={e => set({ ...r, requiere_entrega_drive: e.target.checked })} />
      <Casilla role="switch" etiqueta={<><strong>Permite enlaces de publicación</strong><small>Acepta URLs http o https.</small></>} checked={r.permite_enlaces_publicacion} disabled={ocupado || r.modo_entrega !== 'drive'} onChange={e => set({ ...r, permite_enlaces_publicacion: e.target.checked })} />
      <Casilla role="switch" etiqueta={<><strong>Requiere hora límite</strong><small>Si está desactivado puedes elegir «Sin hora».</small></>} checked={r.requiere_hora_limite} disabled={ocupado} onChange={e => set({ ...r, requiere_hora_limite: e.target.checked })} />
      <div className={styles.dos}>
        <RelojEsfera etiqueta="Hora predeterminada (Bogotá)" valor={r.hora_limite_defecto} onCambio={v => set({ ...r, hora_limite_defecto: v })} disabled={ocupado} />
        <Campo etiqueta="Máximo de adjuntos" type="number" min={0} max={10} value={r.adjuntos_maximos} disabled={ocupado} onChange={e => set({ ...r, adjuntos_maximos: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  </Modal>;
}
