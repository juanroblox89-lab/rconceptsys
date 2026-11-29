package httpapi

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func (a *API) handleBorrarTrabajosArchivados(w http.ResponseWriter, r *http.Request) {
	var b struct {
		IDs          []int64 `json:"ids"`
		Confirmacion string  `json:"confirmacion"`
	}
	if leerJSONCuerpo(r, 4096, &b) != nil || len(b.IDs) < 1 || len(b.IDs) > 30 {
		ResponderError(w, 400, "lote_invalido", "Selecciona entre 1 y 30 trabajos archivados.")
		return
	}
	vistos := map[int64]bool{}
	for _, id := range b.IDs {
		if id < 1 || vistos[id] {
			ResponderError(w, 400, "lote_invalido", "Revisa la selección de trabajos.")
			return
		}
		vistos[id] = true
	}
	c := strings.TrimSpace(b.Confirmacion)
	if c != "ELIMINAR" && c != strconv.Itoa(len(b.IDs)) {
		ResponderError(w, 400, "confirmacion_invalida", "Escribe ELIMINAR o el número exacto de trabajos seleccionados.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	pendiente, err := a.Store.BorrarTrabajosArchivados(ctx, a.usuarioActual(r).ID, b.IDs)
	if err != nil {
		errorDiciembreTarea(w, err, "Solo se pueden eliminar definitivamente trabajos archivados por un administrador. No se eliminó ninguno.")
		return
	}
	ResponderJSON(w, 200, map[string]any{"eliminados": len(b.IDs), "storage_pendiente": pendiente})
}
