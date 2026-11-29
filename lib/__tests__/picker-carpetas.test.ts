import assert from "node:assert/strict";
import { test } from "node:test";
import { vistasCarpetasDrive } from "../google-picker";

class DocsView {
  parent?: string;
  compartidas = false;
  incluir = false;
  seleccionar = false;
  etiqueta = "";
  setParent(id: string) { this.parent = id; this.compartidas = false; return this; }
  setEnableDrives(v: boolean) { this.compartidas = v; this.parent = undefined; return this; }
  setIncludeFolders(v: boolean) { this.incluir = v; return this; }
  setSelectFolderEnabled(v: boolean) { this.seleccionar = v; return this; }
  setLabel(v: string) { this.etiqueta = v; return this; }
}
const google = { picker: { DocsView, ViewId: { DOCS: "docs" } } };
const obtener = (carpeta?: string, raiz?: string, tieneCliente = true) => {
  const { vistas, aviso } = vistasCarpetasDrive(google.picker, carpeta, raiz, tieneCliente);
  return { filas: (vistas as DocsView[]).map(v => {
    assert.equal(v.incluir && v.seleccionar, true);
    return [v.etiqueta, v.parent, v.compartidas];
  }), aviso };
};

test("Picker: carpeta del cliente primero y del equipo después, sin perder setParent", () => {
  assert.deepEqual(obtener(" cliente ", "equipo"), { filas: [
    ["Carpeta del cliente", "cliente", false],
    ["Carpeta del equipo", "equipo", false],
    ["Unidades compartidas", undefined, true],
  ], aviso: "" });
});

test("Picker: avisa y abre el equipo si no hay carpeta propia o es la propia raíz", () => {
  for (const carpeta of [undefined, "", "equipo"]) {
    const resultado = obtener(carpeta, "equipo");
    assert.equal(resultado.filas.length, 2);
    assert.deepEqual(resultado.filas[0], ["Carpeta del equipo", "equipo", false]);
    assert.match(resultado.aviso, /no tiene una carpeta propia/);
  }
  assert.equal(obtener("equipo", undefined, false).aviso, "");
  assert.deepEqual(obtener("cliente").filas[0], ["Carpeta del cliente", "cliente", false]);
  assert.match(obtener().aviso, /ni hay una carpeta de equipo/);
});
