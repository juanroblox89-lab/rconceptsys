import assert from "node:assert/strict";
import { test } from "node:test";
import Module from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MAX_ADJUNTOS_RIA,
  MAX_BYTES_ADJUNTO_RIA,
  esArchivoPermitidoRIA,
  esImagenRIA,
  normalizarArchivoRIA,
  transmitirRIA,
  validarArchivoRIA,
  type MensajeRIA,
} from "../ria";
import type { ChatAdjunto } from "../types";

const cssProxy = new Proxy({}, { get: (_t, prop) => String(prop) });
const moduleConExtensiones = Module as unknown as {
  _extensions: Record<string, (m: { exports: unknown }) => void>;
};
moduleConExtensiones._extensions[".css"] = (mod) => {
  mod.exports = { __esModule: true, default: cssProxy };
};

test("validación cliente de tipos y límites en RIA", () => {
  assert.equal(MAX_ADJUNTOS_RIA, 5);
  assert.equal(MAX_BYTES_ADJUNTO_RIA, 10 * 1024 * 1024);

  for (const [nombre, type] of [
    ["foto.jpg", "image/jpeg"],
    ["captura.PNG", "image/png"],
    ["arte.webp", "image/webp"],
    ["brief.pdf", "application/pdf"],
    ["notas.txt", "text/plain"],
    ["guion.md", "text/markdown"],
    ["datos.csv", "text/csv"],
  ] as const) {
    assert.equal(esArchivoPermitidoRIA({ name: nombre, type }), true, nombre);
  }

  assert.equal(esImagenRIA({ name: "foto.webp", type: "image/webp" }), true);
  assert.equal(esImagenRIA({ name: "doc.pdf", type: "application/pdf" }), false);
  assert.equal(esArchivoPermitidoRIA({ name: "video.mp4", type: "video/mp4" }), false);
  assert.equal(esArchivoPermitidoRIA({ name: "archivo.zip", type: "application/zip" }), false);

  const pegado = normalizarArchivoRIA(new File([new Uint8Array([1, 2])], "image.png", { type: "image/png" }), 2);
  assert.equal(pegado.name, "imagen-pegada-2.png");

  const vacio = new File([], "vacio.txt", { type: "text/plain" });
  assert.match(validarArchivoRIA(vacio) ?? "", /vacío/);

  const grande = { name: "pesada.jpg", type: "image/jpeg", size: MAX_BYTES_ADJUNTO_RIA + 1 } as File;
  assert.match(validarArchivoRIA(grande) ?? "", /10 MB/);

  const valido = new File(["hola"], "notas.txt", { type: "text/plain" });
  assert.equal(validarArchivoRIA(valido), null);
});

test("MenuAdjuntos en modo RIA y AdjuntoVista con urlArchivo privado", async () => {
  const { MenuAdjuntos } = await import("../../components/chat/MenuAdjuntos");
  const { AdjuntoVista } = await import("../../components/chat/AdjuntoVista");

  const menuHtml = renderToStaticMarkup(
    React.createElement(MenuAdjuntos, {
      modo: "ria",
      onArchivos: () => {},
      onError: () => {},
    }),
  );
  assert.ok(menuHtml.includes('aria-label="Adjuntar"'));
  assert.ok(menuHtml.includes("data-rc-compositor-boton"));

  const adjPDF: ChatAdjunto = {
    id: 99,
    autor_id: "juan",
    tipo: "archivo",
    nombre: "brief.pdf",
    mime: "application/pdf",
    tamano: 2048,
    creado_en: "2026-11-30T12:00:00Z",
  };
  const pdfHtml = renderToStaticMarkup(
    React.createElement(AdjuntoVista, {
      adjunto: adjPDF,
      propio: true,
      urlArchivo: "/api/ria/adjuntos/99/archivo",
    }),
  );
  assert.ok(pdfHtml.includes('href="/api/ria/adjuntos/99/archivo"'));
  assert.ok(pdfHtml.includes("PDF · 2,0 kB"));
});

test("transmitirRIA envía adjuntos y devuelve adjuntos_pregunta en fin", async (t) => {
  const msg: MensajeRIA = {
    id: 12,
    pregunta_id: 11,
    rol: "assistant",
    cuerpo: "Veo una foto.",
    adjuntos_pregunta: [
      {
        id: 5,
        autor_id: "juan",
        tipo: "imagen",
        nombre: "captura.png",
        mime: "image/png",
        tamano: 100,
        creado_en: "2026-11-30T12:00:00Z",
      },
    ],
    creado_en: "2026-11-30T12:00:00Z",
  };
  let bodyRecibido = "";
  t.mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
    bodyRecibido = String(init?.body ?? "");
    const payload = `event: delta\ndata: ${JSON.stringify({ texto: "Veo una foto." })}\n\nevent: fin\ndata: ${JSON.stringify(msg)}\n\n`;
    return new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(payload));
        c.close();
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
  });
  const fin = await transmitirRIA<MensajeRIA>(
    { pregunta: "", adjuntos: [5] },
    () => {},
    new AbortController().signal,
  );
  assert.equal(bodyRecibido, JSON.stringify({ pregunta: "", adjuntos: [5] }));
  assert.equal(fin.adjuntos_pregunta?.[0]?.id, 5);
});
