package httpapi

import "net/http"

// falloFlujo conserva los mensajes humanos y códigos HTTP al compartir lógica de negocio con RIA.
type falloFlujo struct {
	status  int
	codigo  string
	mensaje string
}

func problemaFlujo(status int, codigo, mensaje string) *falloFlujo {
	return &falloFlujo{status: status, codigo: codigo, mensaje: mensaje}
}

func (e *falloFlujo) Error() string { return e.mensaje }

func (e *falloFlujo) responder(w http.ResponseWriter) {
	ResponderError(w, e.status, e.codigo, e.mensaje)
}
