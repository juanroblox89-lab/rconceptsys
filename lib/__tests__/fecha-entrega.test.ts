import assert from "node:assert/strict";
import { test } from "node:test";
import { fechaEntrega } from "../fecha-entrega";

test("plazo civil en Bogotá, incluso si el día UTC ya cambió", () => {
  const fecha = { fecha_limite: "2026-12-02" };
  assert.equal(fechaEntrega(fecha, new Date("2026-12-02T22:59:59Z"))?.relativa, "Entrega hoy a las 6:00 p. m.");
  assert.equal(fechaEntrega(fecha, new Date("2026-12-02T23:00:00Z"))?.urgente, false);
  assert.equal(fechaEntrega(fecha, new Date("2026-12-02T23:00:01Z"))?.urgente, true);
  assert.equal(fechaEntrega({ fecha_limite: "2026-12-03", hora_limite: "10:00" }, new Date("2026-12-03T02:00:00Z"))?.relativa, "Mañana 10:00 a. m.");
});
