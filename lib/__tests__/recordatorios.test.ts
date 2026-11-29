import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONFIG_RECORDATORIOS_DEFECTO,
  horasDesdeMinutos,
  minutosDesdeHoras,
  validarConfigRecordatorios,
} from "../recordatorios";

describe("recordatorios de pendientes", () => {
  it("convierte horas y minutos de umbral urgente", () => {
    assert.equal(horasDesdeMinutos(120), "2");
    assert.equal(horasDesdeMinutos(90), "1.5");
    assert.equal(horasDesdeMinutos(45), "0.75");
    assert.equal(minutosDesdeHoras("2"), 120);
    assert.equal(minutosDesdeHoras("1,5"), 90);
    assert.ok(Number.isNaN(minutosDesdeHoras("")));
  });

  it("valida la configuración por defecto y rechaza rangos inválidos", () => {
    assert.equal(validarConfigRecordatorios(CONFIG_RECORDATORIOS_DEFECTO), null);
    assert.equal(
      validarConfigRecordatorios({
        ...CONFIG_RECORDATORIOS_DEFECTO,
        silencio_desde: "",
        silencio_hasta: "",
      }),
      null,
    );
    assert.ok(
      validarConfigRecordatorios({ ...CONFIG_RECORDATORIOS_DEFECTO, intervalo_normal_min: 3 }),
    );
    assert.ok(
      validarConfigRecordatorios({
        ...CONFIG_RECORDATORIOS_DEFECTO,
        umbral_urgente_min: 30,
        intervalo_urgente_min: 45,
      }),
    );
    assert.ok(
      validarConfigRecordatorios({
        ...CONFIG_RECORDATORIOS_DEFECTO,
        silencio_desde: "22:00",
        silencio_hasta: "22:00",
      }),
    );
    assert.ok(
      validarConfigRecordatorios({
        ...CONFIG_RECORDATORIOS_DEFECTO,
        silencio_desde: "22:00",
        silencio_hasta: "",
      }),
    );
  });
});
