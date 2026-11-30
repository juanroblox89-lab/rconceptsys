import assert from "node:assert/strict";
import { test } from "node:test";
import { fechaEntrega } from "../fecha-entrega";

test("plazo civil en Bogotá, incluso si el día UTC ya cambió", () => {
  const fecha = { fecha_limite: "2026-12-02" };
  const hoyAntes = fechaEntrega(fecha, new Date("2026-12-02T22:59:59Z"));
  assert.equal(hoyAntes?.relativa, "Entrega hoy a las 6:00 p.\u00A0m.");
  assert.equal(hoyAntes?.urgente, false);
  assert.equal(hoyAntes?.nivel, "hoy");
  assert.equal(hoyAntes?.incluyeAbsoluta, false);

  assert.equal(fechaEntrega(fecha, new Date("2026-12-02T23:00:00Z"))?.urgente, false);

  const vencida = fechaEntrega(fecha, new Date("2026-12-02T23:00:01Z"));
  assert.equal(vencida?.urgente, true);
  assert.equal(vencida?.nivel, "vencida");
  assert.match(vencida?.etiquetaVencida ?? "", /^Vencida hoy/);

  const manana = fechaEntrega({ fecha_limite: "2026-12-03", hora_limite: "10:00" }, new Date("2026-12-03T02:00:00Z"));
  assert.equal(manana?.relativa, "Mañana 10:00 a.\u00A0m.");
  assert.equal(manana?.nivel, "manana");

  const normal = fechaEntrega({ fecha_limite: "2026-12-10", hora_limite: "18:00" }, new Date("2026-12-02T15:00:00Z"));
  assert.equal(normal?.nivel, "normal");
  assert.equal(normal?.incluyeAbsoluta, true);
  assert.ok(normal?.relativa.includes("p.\u00A0m."));
});
