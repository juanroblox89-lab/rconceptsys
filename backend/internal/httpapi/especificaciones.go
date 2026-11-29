package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"

	"rconceptsys/backend/internal/store"
)

func leerEspecificaciones(raw []byte, base store.EspecificacionesTrabajo) (store.EspecificacionesTrabajo, error) {
	var campos map[string]json.RawMessage
	if json.Unmarshal(raw, &campos) != nil || campos == nil {
		return base, fmt.Errorf("Las especificaciones deben ser un objeto.")
	}
	for _, v := range campos {
		if bytes.Equal(bytes.TrimSpace(v), []byte("null")) {
			return base, fmt.Errorf("Completa todos los valores de las especificaciones.")
		}
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&base); err != nil {
		return base, fmt.Errorf("Revisa los campos de especificaciones.")
	}
	return base, base.Validar()
}

func validarGuionTipo(e store.EspecificacionesTrabajo, guion string) *falloFlujo {
	if guion != "" && !e.PermiteGuion {
		return problemaFlujo(400, "guion_no_permitido", "Este tipo de trabajo no admite guion.")
	}
	if guion == "" && e.RequiereGuion {
		return problemaFlujo(400, "guion_requerido", "Agrega un guion para este tipo de trabajo.")
	}
	return nil
}
