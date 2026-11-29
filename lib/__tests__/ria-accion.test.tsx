import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import type { AccionRIA } from "../ria";

const cargar = createRequire(__filename);
cargar.extensions[".css"] = modulo => { modulo.exports = {}; };
const { TarjetaAccionRIA, ProgresoHerramientaRIA } = cargar("../../components/RIAAccion") as typeof import("../../components/RIAAccion");
delete cargar.extensions[".css"];

const pendiente: AccionRIA = {
  id: "00000000-0000-4000-8000-000000000001",
  resumen: "Crear tarea: Revisar reel · lunes 30 nov, 10:00 a. m. (Bogotá)",
  estado: "pendiente",
  vence_en: "2026-11-29T08:55:00-05:00",
};

function tarjeta(accion: AccionRIA, ocupada = false, error?: string) {
  const html = renderToStaticMarkup(createElement(TarjetaAccionRIA, { accion, ocupada, error, onDecidir: () => {} }));
  return parseHTML(`<body>${html}</body>`).document;
}

test("tarjeta RIA: decisiones nativas de teclado y bloqueo al confirmar", () => {
  const d = tarjeta(pendiente);
  const region = d.querySelector("section");
  assert.ok(region?.getAttribute("aria-labelledby"));
  assert.equal(d.getElementById(region!.getAttribute("aria-labelledby")!)?.textContent, "Confirma el cambio");
  assert.match(region?.textContent ?? "", /Bogotá/);
  assert.deepEqual([...d.querySelectorAll("button")].map(b => b.textContent), ["Cancelar", "Confirmar"]);
  assert.equal(d.querySelectorAll('button[type="button"]').length, 2);
  assert.equal(d.querySelectorAll("button[disabled]").length, 0);
  const cargando = tarjeta(pendiente, true);
  assert.equal(cargando.querySelectorAll("button[disabled]").length, 2);
  assert.match(cargando.querySelector('[role="status"]')?.textContent ?? "", /Procesando/);
});

test("tarjeta RIA: éxito con enlace local, error, vencimiento y cancelación", () => {
  const resultado = { mensaje: "Listo, creé la tarea.", enlace: "/trabajos/9?desde=tareas" };
  const d = tarjeta({ ...pendiente, estado: "hecha", resultado });
  assert.equal(d.querySelector("a")?.getAttribute("href"), resultado.enlace);
  assert.equal(d.querySelectorAll("button").length, 0);
  assert.match(d.querySelector('[role="status"]')?.textContent ?? "", /Listo/);
  for (const enlace of ["//ejemplo.invalid", "javascript:alert(1)", "/admin/roles"])
    assert.equal(tarjeta({ ...pendiente, estado: "hecha", resultado: { ...resultado, enlace } }).querySelector("a"), null);
  assert.match(tarjeta({ ...pendiente, estado: "vencida" }).querySelector('[role="alert"]')?.textContent ?? "", /de nuevo/);
  assert.match(tarjeta({ ...pendiente, estado: "cancelada" }).querySelector('[role="status"]')?.textContent ?? "", /No se hicieron cambios/);
  assert.equal(tarjeta(pendiente, false, "Inténtalo otra vez.").querySelector('[role="alert"]')?.textContent, "Inténtalo otra vez.");
});

test("progreso RIA: estado anunciado y un icono decorativo", () => {
  const html = renderToStaticMarkup(createElement(ProgresoHerramientaRIA, { texto: "Consultando tareas…" }));
  const d = parseHTML(`<body>${html}</body>`).document;
  assert.equal(d.querySelector('[role="status"]')?.textContent, "Consultando tareas…");
  assert.ok(d.querySelector('svg[aria-hidden="true"]'));
});
