"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const SELECTOR_ENFOCABLE = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export interface ModalProps {
  abierto?: boolean;
  enLinea?: boolean; // Para renderizar directamente en el catálogo sin overlay
  titulo: React.ReactNode;
  descripcion?: React.ReactNode;
  onCerrar?: () => void;
  accionPrimaria?: React.ReactNode;
  accionSecundaria?: React.ReactNode;
  className?: string;
  veloStyle?: React.CSSProperties;
  children?: React.ReactNode;
}

export function Modal({
  abierto = true,
  enLinea = false,
  titulo,
  descripcion,
  onCerrar,
  accionPrimaria,
  accionSecundaria,
  className = "",
  veloStyle,
  children,
}: ModalProps) {
  const tituloId = useId();
  const cajaRef = useRef<HTMLDivElement>(null);
  const onCerrarRef = useRef(onCerrar);
  useEffect(() => {
    onCerrarRef.current = onCerrar;
  }, [onCerrar]);

  useEffect(() => {
    if (!abierto || enLinea) return;
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Bloqueo de scroll del fondo con contador de modales activos
    const abiertos = Number(document.body.dataset.rcModales ?? "0");
    document.body.dataset.rcModales = String(abiertos + 1);
    const prevOverflow = abiertos === 0 ? document.body.style.overflow : null;
    if (abiertos === 0) document.body.style.overflow = "hidden";

    const obtenerEnfocables = () => {
      if (!cajaRef.current) return [];
      return Array.from(cajaRef.current.querySelectorAll<HTMLElement>(SELECTOR_ENFOCABLE)).filter(
        (el) => el.offsetParent !== null && getComputedStyle(el).visibility !== "hidden",
      );
    };

    const frame = requestAnimationFrame(() => {
      if (!cajaRef.current || cajaRef.current.contains(document.activeElement)) return;
      // Enfocar el primer campo o control del contenido; si no hay, el diálogo silencioso (sin outline)
      const enfocable =
        cajaRef.current.querySelector<HTMLElement>(
          'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [role="combobox"]:not([disabled])',
        ) ?? null;
      if (enfocable && enfocable.offsetParent !== null) {
        enfocable.focus({ preventScroll: true });
      } else {
        cajaRef.current.focus({ preventScroll: true });
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // Si hay un diálogo nativo o Google Picker encima, dejar que ese maneje el teclado primero.
      if (document.querySelector("dialog[open], .picker-dialog")) return;

      if (e.key === "Escape") {
        e.preventDefault();
        onCerrarRef.current?.();
        return;
      }

      if (e.key === "Tab" && cajaRef.current) {
        const enfocables = obtenerEnfocables();
        if (enfocables.length === 0) {
          e.preventDefault();
          cajaRef.current.focus({ preventScroll: true });
          return;
        }
        const primero = enfocables[0];
        const ultimo = enfocables[enfocables.length - 1];
        const actual = document.activeElement;
        if (e.shiftKey) {
          if (actual === primero || !cajaRef.current.contains(actual)) {
            e.preventDefault();
            ultimo.focus();
          }
        } else if (actual === ultimo || !cajaRef.current.contains(actual)) {
          e.preventDefault();
          primero.focus();
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      const restantes = Math.max(0, Number(document.body.dataset.rcModales ?? "1") - 1);
      if (restantes === 0) {
        delete document.body.dataset.rcModales;
        if (prevOverflow !== null) document.body.style.overflow = prevOverflow;
      } else {
        document.body.dataset.rcModales = String(restantes);
      }
      if (previo && previo.isConnected) {
        requestAnimationFrame(() => previo.focus({ preventScroll: true }));
      }
    };
  }, [abierto, enLinea]);

  if (!abierto && !enLinea) return null;

  const contenidoModal = (
    <div
      ref={enLinea ? undefined : cajaRef}
      tabIndex={enLinea ? undefined : -1}
      className={`rc-modal ${enLinea ? "" : "rc-modal--dialogo"} ${className}`.trim()}
      role="dialog"
      aria-modal={enLinea ? "false" : "true"}
      aria-labelledby={tituloId}
    >
      <div className="rc-modal__cabecera">
        <h3 id={tituloId} className="rc-modal__titulo">
          {titulo}
        </h3>
        {onCerrar && (
          <button
            type="button"
            className="rc-toast__cerrar"
            aria-label="Cerrar modal"
            onClick={onCerrar}
          >
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {descripcion && <p className="rc-toast__texto">{descripcion}</p>}
      {children}

      {(accionPrimaria || accionSecundaria) && (
        <div className="rc-modal__acciones">
          {accionSecundaria}
          {accionPrimaria}
        </div>
      )}
    </div>
  );

  if (enLinea) {
    return contenidoModal;
  }

  const overlay = (
    <div
      className="rc-modal-velo"
      style={veloStyle}
      onClick={(e) => {
        if (e.target === e.currentTarget && onCerrar) onCerrar();
      }}
    >
      {contenidoModal}
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(overlay, document.body);
  }

  return overlay;
}
