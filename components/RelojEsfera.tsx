"use client";

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Clock, Keyboard } from "lucide-react";
import { Boton } from "./ui/Boton";
import styles from "./RelojEsfera.module.css";

const dos = (n: number) => String(n).padStart(2, "0");
const posiciones = Array.from({ length: 12 }, (_, i) => i);
const horaValida = /^([01]\d|2[0-3]):[0-5]\d$/;

export function RelojEsfera({ etiqueta, valor, onCambio, disabled, permiteVacio }: {
  etiqueta: string; valor: string; onCambio: (v: string) => void; disabled?: boolean; permiteVacio?: boolean;
}) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const esfera = useRef<HTMLDivElement>(null);
  const inicio = useRef<{ x: number; y: number; arrastre: boolean } | null>(null);
  const [hora, setHora] = useState(6);
  const [minuto, setMinuto] = useState(0);
  const [pm, setPM] = useState(true);
  const [minutos, setMinutos] = useState(false);
  const [manual, setManual] = useState(false);
  const [entrada, setEntrada] = useState("");
  const [moviendo, setMoviendo] = useState(false);
  const hhmm = `${dos(hora % 12 + (pm ? 12 : 0))}:${dos(minuto)}`;

  function abrir() {
    const [h, m] = (horaValida.test(valor) ? valor : "18:00").split(":").map(Number);
    setHora(h % 12 || 12); setMinuto(m); setPM(h >= 12); setMinutos(false); setManual(false); setMoviendo(false);
    dialogo.current?.showModal();
    requestAnimationFrame(() => esfera.current?.focus());
  }
  function aceptar() {
    if (manual && !horaValida.test(entrada)) return;
    onCambio(manual ? entrada : hhmm);
    dialogo.current?.close();
  }
  function leer(e: PointerEvent<HTMLDivElement>, preciso: boolean) {
    const b = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - b.left - b.width / 2;
    const y = e.clientY - b.top - b.height / 2;
    if (Math.hypot(x, y) < b.width * .10) return false;
    const vuelta = ((Math.atan2(x, -y) / (2 * Math.PI)) + 1) % 1;
    if (!minutos) setHora(Math.round(vuelta * 12) % 12 || 12);
    else setMinuto(preciso ? Math.round(vuelta * 60) % 60 : (Math.round(vuelta * 12) % 12) * 5);
    return true;
  }
  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    const delta = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (delta) {
      e.preventDefault();
      if (minutos) setMinuto((minuto + (e.shiftKey ? 5 : 1) * delta + 60) % 60);
      else setHora((hora + delta + 12) % 12 || 12);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (minutos) aceptar(); else setMinutos(true);
    }
  }
  const giro = minutos ? minuto * 6 : (hora % 12) * 30;
  const [h, m] = valor.split(":").map(Number);
  const legible = horaValida.test(valor) ? `${h % 12 || 12}:${dos(m)} ${h >= 12 ? "p. m." : "a. m."}` : "Elegir hora";
  return <div className={styles.campo}>
    <span id={`${id}-etiqueta`} className="rc-campo-etiqueta">{etiqueta}</span>
    <Boton variante="secundario" disabled={disabled} aria-haspopup="dialog" aria-labelledby={`${id}-etiqueta ${id}-valor`} onClick={abrir}>
      <Clock size={16} aria-hidden="true" /> <span id={`${id}-valor`}>{legible}</span>
    </Boton>
    <dialog ref={dialogo} className={styles.dialogo} aria-labelledby={`${id}-titulo`} onCancel={e => e.stopPropagation()}>
      <div className={styles.cuerpo}>
        <h2 id={`${id}-titulo`}>{etiqueta}</h2>
        {manual ? <label className={styles.manual}>Hora (formato de 24 horas)
          <input aria-label="Hora manual" type="time" value={entrada} onChange={e => setEntrada(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); aceptar(); } }} />
        </label> : <>
          <div className={styles.cabecera}>
            <div className={styles.digitos}>
              <button type="button" aria-pressed={!minutos} aria-label={`Elegir horas: ${hora}`} onClick={() => { setMinutos(false); esfera.current?.focus(); }}>{dos(hora)}</button>
              <span aria-hidden="true">:</span>
              <button type="button" aria-pressed={minutos} aria-label={`Elegir minutos: ${dos(minuto)}`} onClick={() => { setMinutos(true); esfera.current?.focus(); }}>{dos(minuto)}</button>
            </div>
            <div className={styles.periodo} role="group" aria-label="Período"><button type="button" aria-pressed={!pm} onClick={() => setPM(false)}>a. m.</button><button type="button" aria-pressed={pm} onClick={() => setPM(true)}>p. m.</button></div>
          </div>
          <div ref={esfera} tabIndex={0} role="slider" aria-label={minutos ? "Minutos del reloj" : "Horas del reloj"}
            aria-valuemin={minutos ? 0 : 1} aria-valuemax={minutos ? 59 : 12} aria-valuenow={minutos ? minuto : hora}
            data-arrastre={moviendo || undefined} className={styles.esfera} onKeyDown={teclas}
            onPointerDown={e => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); inicio.current = { x: e.clientX, y: e.clientY, arrastre: false }; leer(e, false); }}
            onPointerMove={e => { const i = inicio.current; if (!i) return; if (Math.hypot(e.clientX - i.x, e.clientY - i.y) > 4) { i.arrastre = true; setMoviendo(true); } if (i.arrastre) leer(e, true); }}
            onPointerUp={e => { const i = inicio.current; inicio.current = null; setMoviendo(false); if (i && leer(e, i.arrastre) && !minutos) setMinutos(true); }}
            onPointerCancel={() => { inicio.current = null; setMoviendo(false); }}>
            <div className={styles.aguja} style={{ transform: `rotate(${giro}deg)` }} aria-hidden="true" />
            {posiciones.map(i => <span key={i} aria-hidden="true" data-elegido={minutos ? minuto === i * 5 : hora === (i || 12)}
              style={{ left: `${50 + Math.sin(i * Math.PI / 6) * 38}%`, top: `${50 - Math.cos(i * Math.PI / 6) * 38}%` }}>
              {minutos ? dos(i * 5) : (i || 12)}
            </span>)}
          </div>
        </>}
        <div className={styles.acciones}>
          <Boton variante="fantasma" tamano="sm" aria-label={manual ? "Usar reloj de esfera" : "Escribir hora a mano"} title={manual ? "Usar reloj de esfera" : "Escribir hora a mano"} onClick={() => {
            if (!manual) setEntrada(hhmm);
            else if (horaValida.test(entrada)) { const [h, m] = entrada.split(":").map(Number); setHora(h % 12 || 12); setMinuto(m); setPM(h >= 12); }
            setManual(!manual);
          }}>{manual ? <Clock size={17} /> : <Keyboard size={17} />}</Boton>
          {permiteVacio && <Boton variante="fantasma" tamano="sm" onClick={() => { onCambio(""); dialogo.current?.close(); }}>Sin hora</Boton>}
          <Boton variante="secundario" tamano="sm" onClick={() => dialogo.current?.close()}>Cancelar</Boton>
          <Boton variante="primario" tamano="sm" onClick={aceptar} disabled={manual && !horaValida.test(entrada)}>Aceptar</Boton>
        </div>
      </div>
    </dialog>
  </div>;
}
