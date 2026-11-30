package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"

	"rconceptsys/backend/internal/store"
)

// handleTareaWhatsApp resuelve únicamente el contacto pertinente para esta tarea.
func (a *API) handleTareaWhatsApp(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Vary", "Cookie, Authorization")
	yo := UsuarioDesdeContexto(r.Context())
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, 400, "id_invalido", "No encontramos ese trabajo.")
		return
	}
	t, err := a.Store.ObtenerTareaPorID(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) || (err == nil && !yo.EsAdmin && t.AsignadoA != yo.ID) {
		ResponderError(w, 404, "tarea_no_encontrada", "No encontramos ese trabajo.")
		return
	}
	if err != nil {
		ResponderError(w, 503, "contacto_no_disponible", "No pudimos consultar el contacto de WhatsApp.")
		return
	}
	var contacto string
	avisoAsignacion := r.URL.Query().Get("para") == "asignacion"
	avisoRevision := r.URL.Query().Get("para") == "revision"
	if avisoRevision {
		// La persona asignada avisa a quien le asignó que ya entregó.
		if t.AsignadoA != yo.ID || t.Estado != store.EstadoTareaHecha || t.AsignadorID == nil {
			ResponderError(w, 409, "sin_entrega", "Solo puedes avisar sobre un trabajo que ya entregaste.")
			return
		}
		contacto = *t.AsignadorID
	} else if avisoAsignacion {
		if !yo.EsAdmin {
			ResponderError(w, 403, "sin_permiso", "Solo un administrador puede enviar un aviso de asignación.")
			return
		}
		if t.Estado != store.EstadoTareaPendiente && t.Estado != store.EstadoTareaRechazada {
			ResponderError(w, 409, "trabajo_cerrado", "Solo puedes avisar sobre trabajos pendientes o devueltos.")
			return
		}
		contacto = t.AsignadoA
	} else if yo.EsAdmin && t.Estado == store.EstadoTareaHecha && t.MetodoEntrega != nil && *t.MetodoEntrega == "whatsapp" {
		// El envío se autoriza solo al asignado y no se puede reasignar en revisión.
		contacto = t.AsignadoA
	} else if t.AsignadoA == yo.ID && (t.Estado == store.EstadoTareaPendiente || t.Estado == store.EstadoTareaRechazada) && t.AsignadorID != nil {
		contacto = *t.AsignadorID
	}
	var enlace, nombre string
	if contacto != "" {
		if p, err := a.Store.ObtenerPerfilPorID(r.Context(), contacto); err == nil && p != nil {
			nombre = strings.TrimSpace(p.Nombre)
		}
		if nombre == "" && contacto == t.AsignadoA && t.Asignado != nil {
			nombre = strings.TrimSpace(t.Asignado.Nombre)
		}
		celular, err := a.Store.ObtenerCelular(r.Context(), contacto)
		if err == nil {
			for prefijo := range formatosCelular {
				if strings.HasPrefix(celular, prefijo) && normalizarCelular(prefijo, strings.TrimPrefix(celular, prefijo)) == celular {
					enlace = "https://wa.me/" + strings.TrimPrefix(celular, "+")
					break
				}
			}
		}
	}
	if avisoAsignacion && enlace != "" {
		// Solo una marca: ni el guion ni las especificaciones salen por WhatsApp.
		mensaje := "Te asignaron un trabajo en RConcept. Ábrelo en la app para ver los detalles."
		if t.Guion != "" {
			mensaje += " Incluye guion."
		}
		// El enlace lleva a la tarea en la app; los detalles siguen detrás del inicio de sesión.
		mensaje += "\n" + urlPublicaApp() + fmt.Sprintf("/tareas?tarea=%d#tarea-%d", t.ID, t.ID)
		enlace += "?" + (url.Values{"text": {mensaje}}).Encode()
	}
	if avisoRevision && enlace != "" {
		enlace += "?" + (url.Values{"text": {mensajeRevision(t)}}).Encode()
	}
	ResponderJSON(w, 200, map[string]any{
		"url":        enlace,
		"disponible": enlace != "",
		"nombre":     nombre,
	})
}

// mensajeRevision arma el aviso de entrega: "Ya entregué el video «Título», está listo para revisión."
func mensajeRevision(t *store.Tarea) string {
	que := "el trabajo"
	if t.Tipo != nil && strings.Contains(strings.ToLower(t.Tipo.Nombre), "video") {
		que = "el video"
	}
	titulo := strings.TrimSpace(t.Titulo)
	cliente := ""
	if t.Cliente != nil && strings.TrimSpace(t.Cliente.Nombre) != "" {
		cliente = " de " + strings.TrimSpace(t.Cliente.Nombre)
	}
	if titulo == "" {
		return "Ya entregué " + que + cliente + ", está listo para revisión."
	}
	return "Ya entregué " + que + " «" + titulo + "»" + cliente + ", está listo para revisión."
}

// urlPublicaApp es la dirección de la app para enlaces que salen por WhatsApp.
func urlPublicaApp() string {
	if u := strings.TrimRight(strings.TrimSpace(os.Getenv("APP_URL_PUBLICA")), "/"); strings.HasPrefix(u, "https://") {
		return u
	}
	return "https://rconceptsys-nuevo.vercel.app"
}
