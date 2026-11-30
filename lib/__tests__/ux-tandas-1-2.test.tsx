import assert from "node:assert/strict";
import Module from "node:module";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Boton } from "../../components/ui/Boton";
import { Interruptor } from "../../components/ui/Interruptor";
import { Aviso } from "../../components/ui/Aviso";
import { Avatar } from "../../components/ui/Avatar";
import { claveVisualRol, claseChipRol } from "../roles-estilo";
import type { Tarea } from "../types";

const cssProxy = new Proxy({}, { get: (_t, prop) => String(prop) });
const moduleConExtensiones = Module as unknown as {
  _extensions: Record<string, (m: { exports: unknown }) => void>;
};
moduleConExtensiones._extensions[".css"] = (mod) => {
  mod.exports = { __esModule: true, default: cssProxy };
};

test("claveVisualRol y claseChipRol asignan tokens semánticos por rol", () => {
  assert.equal(claveVisualRol({ clave: "camarografo", nombre: "Camarógrafo" }), "cam");
  assert.equal(claveVisualRol({ clave: "editor", nombre: "Editor" }), "ed");
  assert.equal(claveVisualRol({ clave: "subidor", nombre: "Subidor" }), "sub");
  assert.equal(claveVisualRol({ clave: "admin", nombre: "Administrador" }), "adm");
  assert.equal(claseChipRol("Edición de reel"), "rc-chip--rol-ed");
});

test("Boton conserva children durante cargando y retira rc-mancha de variantes vidrio", () => {
  const htmlCargando = renderToStaticMarkup(
    React.createElement(Boton, { variante: "primario", cargando: true }, "Guardar cambios"),
  );
  assert.ok(htmlCargando.includes("rc-spinner"));
  assert.ok(htmlCargando.includes("Guardar cambios"));

  const htmlVidrio = renderToStaticMarkup(
    React.createElement(Boton, { variante: "vidrio" }, "Entrar"),
  );
  assert.ok(!htmlVidrio.includes("rc-mancha"));
  assert.ok(htmlVidrio.includes("rc-btn--primario"));
});

test("Interruptor y Aviso no renderizan rc-mancha; Aviso soporta acción Deshacer", () => {
  const htmlSwitch = renderToStaticMarkup(
    React.createElement(Interruptor, { checked: false, etiqueta: "Activo" }),
  );
  assert.ok(!htmlSwitch.includes("rc-mancha"));
  assert.ok(htmlSwitch.includes("rc-switch__riel"));

  const htmlAviso = renderToStaticMarkup(
    React.createElement(Aviso, {
      tipo: "info",
      titulo: "Trabajo archivado",
      accion: { etiqueta: "Deshacer", onClick: () => {} },
    }),
  );
  assert.ok(!htmlAviso.includes("rc-mancha"));
  assert.ok(htmlAviso.includes("Deshacer"));
  assert.ok(htmlAviso.includes("rc-toast__accion"));
});

test("Avatar soporta tamano 72 con clase rc-avatar--72", () => {
  const html = renderToStaticMarkup(
    React.createElement(Avatar, { tamano: 72, nombre: "Eva Cámara" }),
  );
  assert.ok(html.includes("rc-avatar--72"));
  assert.ok(html.includes("EC"));
});

test("ESTADOS_TRABAJO usa glosario único y EstadoTrabajo no oculta Por corregir al vencer", async () => {
  const { ESTADOS_TRABAJO, EstadoTrabajo } = await import("../../components/FilaTrabajo");
  assert.deepEqual(ESTADOS_TRABAJO, {
    pendiente: "Pendiente",
    hecha: "Por revisar",
    aceptada: "Aceptada",
    rechazada: "Por corregir",
    cancelada: "Cancelada",
  });

  const rechazadaVencida: Tarea = {
    id: 1,
    tipo_id: 1,
    titulo: "Tomas norte",
    asignado_a: "u1",
    creado_por: "a1",
    estado: "rechazada",
    fecha_limite: "2020-01-01",
    hora_limite: "18:00",
    creada_en: "2020-01-01T10:00:00Z",
  };
  const htmlEstado = renderToStaticMarkup(React.createElement(EstadoTrabajo, { tarea: rechazadaVencida }));
  assert.ok(htmlEstado.includes("Por corregir"));
  assert.ok(!htmlEstado.includes("Vencido"));
});
