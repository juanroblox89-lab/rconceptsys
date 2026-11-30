"use client";

import React, { forwardRef } from "react";

export type BotonVariante =
  | "primario"
  | "guardar"
  | "vidrio"
  | "secundario"
  | "fantasma"
  | "peligro"
  | "peligro-vidrio"
  | "pildora"
  | "icono";

export type BotonTamano = "sm" | "md";

export interface BotonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: BotonVariante;
  tamano?: BotonTamano;
  cargando?: boolean;
  /** Texto alternativo opcional mientras cargando={true}; por defecto se conserva children */
  textoCargando?: React.ReactNode;
  /** Clase forzada de estado para exhibición estática (hover/activo/deshabilitado) */
  estadoVisual?: "hover" | "activo" | "deshabilitado";
  envoltorioClassName?: string;
}

export const Boton = forwardRef<HTMLButtonElement, BotonProps>(function Boton(
  {
    variante = "primario",
    tamano = "md",
    cargando = false,
    textoCargando,
    estadoVisual,
    envoltorioClassName: _envoltorioClassName = "",
    className = "",
    disabled,
    children,
    type = "button",
    ...props
  },
  ref
) {
  void _envoltorioClassName;
  const clases: string[] = ["rc-btn"];

  if (variante === "primario" || variante === "vidrio") clases.push("rc-btn--primario");
  else if (variante === "guardar") clases.push("rc-btn--guardar");
  else if (variante === "secundario") clases.push("rc-btn--secundario");
  else if (variante === "fantasma") clases.push("rc-btn--fantasma");
  else if (variante === "peligro" || variante === "peligro-vidrio") clases.push("rc-btn--peligro");
  else if (variante === "pildora") clases.push("rc-btn--pildora");
  else if (variante === "icono") clases.push("rc-btn--icono");

  if (tamano === "sm") clases.push("rc-btn--sm");

  if (cargando) clases.push("rc-btn--cargando");
  if (estadoVisual === "hover") clases.push("rc-btn--hover");
  if (estadoVisual === "activo") clases.push("rc-btn--activo");
  if (estadoVisual === "deshabilitado" || disabled) clases.push("rc-btn--deshabilitado");

  if (className) clases.push(className);

  const contenidoCargando =
    variante === "icono" ? (
      <span className="rc-spinner" aria-hidden="true" />
    ) : (
      <>
        <span className="rc-spinner" aria-hidden="true" />
        {textoCargando ?? children}
      </>
    );

  return (
    <button
      ref={ref}
      type={type}
      className={clases.join(" ")}
      disabled={disabled || cargando || estadoVisual === "deshabilitado"}
      aria-busy={cargando ? "true" : undefined}
      {...props}
    >
      {cargando ? contenidoCargando : children}
    </button>
  );
});
