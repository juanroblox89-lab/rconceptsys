import type { Rol } from "./types";

export type TonoRol = "cam" | "ed" | "sub" | "adm";

/** Mapea un rol a su clave visual semántica para garantizar contraste AA/AAA en todos los temas. */
export function claveVisualRol(rol?: Partial<Pick<Rol, "clave" | "nombre">> | string | null): TonoRol {
  const texto = (typeof rol === "string" ? rol : `${rol?.clave ?? ""} ${rol?.nombre ?? ""}`)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  if (texto.includes("camar") || texto.includes("grab")) return "cam";
  if (texto.includes("edit") || texto.includes("edic")) return "ed";
  if (texto.includes("subid") || texto.includes("publi")) return "sub";
  if (texto.includes("admin")) return "adm";
  return "cam";
}

export function claseChipRol(rol?: Partial<Pick<Rol, "clave" | "nombre">> | string | null): string {
  return `rc-chip--rol-${claveVisualRol(rol)}`;
}
