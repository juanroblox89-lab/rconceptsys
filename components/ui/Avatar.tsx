"use client";

import React, { useState } from "react";

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  tamano?: 20 | 24 | 28 | 32 | 40 | 72;
  identidad?: string | number;
  nombre?: string;
  iniciales?: string;
  src?: string;
  iconoSimbolo?: string;
  presencia?: boolean;
  fondoAzul?: boolean;
  alt?: string;
}

export function Avatar({
  tamano = 32,
  iniciales,
  identidad,
  nombre,
  src,
  iconoSimbolo,
  presencia = false,
  fondoAzul = false,
  alt = "",
  className = "",
  children,
  ...props
}: AvatarProps) {
  const [fallo, setFallo] = useState<string>();
  const tamanoSvg = tamano - 2;
  const inicial = iniciales ?? nombre?.trim().split(/\s+/).slice(0, 2).map(p => [...p][0]).join("").toLocaleUpperCase("es");
  let hash = 0;
  for (const c of String(identidad ?? nombre ?? "")) hash = (Math.imul(31, hash) + c.charCodeAt(0)) | 0;
  const tono = [205, 252, 330, 15, 143, 180][(hash >>> 0) % 6];
  const fondo = !fondoAzul && (identidad !== undefined || nombre) ? { backgroundColor: `hsl(${tono} 45% 35%)`, color: "white" } : undefined;

  return (
    <div className={`rc-avatar rc-avatar--${tamano} ${className}`.trim()} {...props}>
      <div
        className={`rc-avatar__interior ${
          fondoAzul ? "rc-avatar__interior--azul" : ""
        }`.trim()} style={fondo}
      >
        {src && src !== fallo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} width={tamano} height={tamano} loading="lazy" decoding="async" onError={() => setFallo(src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : iconoSimbolo ? (
          <svg width={tamanoSvg} height={tamanoSvg} aria-hidden="true">
            <use href={iconoSimbolo} />
          </svg>
        ) : inicial ? (
          inicial
        ) : (
          children
        )}
      </div>
      {presencia && <span className="rc-avatar__estado" aria-hidden="true" />}
    </div>
  );
}
