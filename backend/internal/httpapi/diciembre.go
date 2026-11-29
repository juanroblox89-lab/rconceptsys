package httpapi

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"rconceptsys/backend/internal/store"
)

func (a *API) handleAdminEliminarCliente(w http.ResponseWriter, r *http.Request) {
	id, e := strconv.Atoi(r.PathValue("id"))
	var body struct {
		Nombre string `json:"nombre"`
	}
	if e != nil || id <= 0 || leerJSONCuerpo(r, 2048, &body) != nil || strings.TrimSpace(body.Nombre) == "" {
		ResponderError(w, 400, "confirmacion_invalida", "Escribe el nombre exacto del cliente para confirmar.")
		return
	}
	err := a.Store.EliminarCliente(r.Context(), id, strings.TrimSpace(body.Nombre))
	switch {
	case errors.Is(err, store.ErrValidation):
		ResponderError(w, 400, "confirmacion_invalida", "El nombre escrito no coincide con el cliente.")
	case errors.Is(err, store.ErrConflict):
		ResponderError(w, 409, "cliente_con_trabajos", "Este cliente tiene trabajos pendientes o devueltos. Termínalos o cancélalos antes de eliminarlo.")
	case errors.Is(err, store.ErrNotFound):
		ResponderError(w, 404, "cliente_no_encontrado", "No encontramos ese cliente.")
	case err != nil:
		ResponderError(w, 500, "error_cliente", "No pudimos eliminar el cliente.")
	default:
		ResponderJSON(w, 200, map[string]bool{"eliminado": true})
	}
}

func (a *API) handleArchivarTarea(w http.ResponseWriter, r *http.Request) {
	id, e := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var b struct {
		Archivar *bool `json:"archivar"`
	}
	if e != nil || id <= 0 || leerJSONCuerpo(r, 1024, &b) != nil || b.Archivar == nil {
		ResponderError(w, 400, "datos_invalidos", "Indica si quieres archivar o desarchivar el trabajo.")
		return
	}
	if err := a.Store.ArchivarTarea(r.Context(), id, a.usuarioActual(r).ID, *b.Archivar); err != nil {
		errorDiciembreTarea(w, err, "Solo puedes archivar trabajos terminados.")
		return
	}
	ResponderJSON(w, 200, map[string]bool{"archivado": *b.Archivar})
}

func (a *API) handleGuardarPublicaciones(w http.ResponseWriter, r *http.Request) {
	id, e := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var b struct {
		Enlaces *[]string `json:"enlaces"`
	}
	if e != nil || id <= 0 || leerJSONCuerpo(r, 32*1024, &b) != nil || b.Enlaces == nil {
		ResponderError(w, 400, "enlaces_invalidos", "Envía una lista de enlaces de publicación.")
		return
	}
	enlaces, e := store.NormalizarPublicaciones(*b.Enlaces)
	if e != nil {
		ResponderError(w, 400, "enlaces_invalidos", "Revisa que cada enlace comience por http:// o https://. Puedes guardar hasta 10.")
		return
	}
	resultado, err := a.Store.GuardarPublicaciones(r.Context(), id, a.usuarioActual(r).ID, enlaces)
	if err != nil {
		errorDiciembreTarea(w, err, "Los enlaces se pueden guardar al entregar o después de aprobar un trabajo de video.")
		return
	}
	ResponderJSON(w, 200, resultado)
}

func errorDiciembreTarea(w http.ResponseWriter, err error, conflicto string) {
	switch {
	case errors.Is(err, store.ErrForbidden):
		ResponderError(w, 403, "no_autorizado", "No tienes permiso para cambiar este trabajo.")
	case errors.Is(err, store.ErrNotFound):
		ResponderError(w, 404, "tarea_no_encontrada", "No encontramos ese trabajo.")
	case errors.Is(err, store.ErrConflict):
		ResponderError(w, 409, "estado_invalido", conflicto)
	case errors.Is(err, store.ErrValidation):
		ResponderError(w, 400, "datos_invalidos", "Revisa los datos del trabajo.")
	default:
		ResponderError(w, 500, "error_trabajo", "No pudimos guardar los cambios.")
	}
}
