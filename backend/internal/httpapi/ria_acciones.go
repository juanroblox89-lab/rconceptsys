package httpapi

import (
	"context"
	"errors"
	"log"
	"net/http"
	"time"

	"rconceptsys/backend/internal/store"
)

const vigenciaAccionRIA = 15 * time.Minute

type vistaAccionRIA struct {
	ID        string                    `json:"id"`
	Resumen   string                    `json:"resumen"`
	Estado    string                    `json:"estado"`
	VenceEn   time.Time                 `json:"vence_en"`
	Resultado *store.ResultadoAccionRIA `json:"resultado,omitempty"`
}

func mostrarAccionRIA(x store.AccionRIA) vistaAccionRIA {
	estado := x.Estado
	if estado == store.RIAPendiente && !x.VenceEn.After(time.Now()) {
		estado = store.RIAVencida
	}
	return vistaAccionRIA{x.ID, x.Resumen, estado, x.VenceEn, x.Resultado}
}

func (a *API) guardarPropuestaRIA(ctx context.Context, p *store.Perfil, t riaHerramienta, propuesta riaPropuesta) (vistaAccionRIA, error) {
	x := store.AccionRIA{ID: nuevoTurnoRIAGrupo(), PerfilID: p.ID, Herramienta: t.Nombre, Args: propuesta.Args, Resumen: propuesta.Resumen, Estado: store.RIAPendiente, VenceEn: time.Now().Add(vigenciaAccionRIA)}
	if e := a.Store.CrearAccionRIA(ctx, x); e != nil {
		return vistaAccionRIA{}, e
	}
	return mostrarAccionRIA(x), nil
}

func (a *API) handleListarAccionesRIA(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	filas, e := a.Store.ListarAccionesRIA(r.Context(), a.usuarioActual(r).ID)
	if e != nil {
		ResponderError(w, 503, "ria_acciones", "No pudimos cargar las acciones de RIA.")
		return
	}
	vistas := make([]vistaAccionRIA, 0, len(filas))
	for _, x := range filas {
		vistas = append(vistas, mostrarAccionRIA(x))
	}
	ResponderJSON(w, 200, vistas)
}

func (a *API) handleConfirmarAccionRIA(w http.ResponseWriter, r *http.Request) {
	a.resolverAccionRIA(w, r, true)
}
func (a *API) handleCancelarAccionRIA(w http.ResponseWriter, r *http.Request) {
	a.resolverAccionRIA(w, r, false)
}

func (a *API) resolverAccionRIA(w http.ResponseWriter, r *http.Request, confirmar bool) {
	w.Header().Set("Cache-Control", "private, no-store")
	p, id := a.usuarioActual(r), r.PathValue("id")
	noExiste := func() { ResponderError(w, 404, "ria_accion_no_encontrada", "No encontramos esa acción de RIA.") }
	if !solicitudRIAGrupo.MatchString(id) {
		noExiste()
		return
	}
	// Deja margen sobre el WriteTimeout normal para guardar el resultado
	// incluso si el reclamo y la mutación usan su presupuesto completo.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(22 * time.Second))
	const plazo = 7 * time.Second
	ctx, cancel := context.WithTimeout(r.Context(), plazo)
	defer cancel()
	noDisponible := func() {
		ResponderError(w, 503, "ria_accion_no_disponible", "No pudimos comprobar el estado de la acción. Revisa la tarjeta antes de enviar otra solicitud.")
	}
	x, e := a.Store.ObtenerAccionRIA(ctx, p.ID, id)
	if errors.Is(e, store.ErrNotFound) {
		noExiste()
		return
	}
	if e != nil {
		noDisponible()
		return
	}
	responderEstado := func(x store.AccionRIA) {
		vista := mostrarAccionRIA(x)
		switch vista.Estado {
		case store.RIAVencida:
			ResponderError(w, 410, "ria_accion_vencida", "Esta solicitud venció. Si todavía quieres hacer el cambio, pídeselo de nuevo a RIA.")
		case store.RIAEjecutando:
			ResponderJSON(w, 202, vista)
		default:
			ResponderJSON(w, 200, vista)
		}
	}
	if x.Estado != store.RIAPendiente || !x.VenceEn.After(time.Now()) {
		responderEstado(x)
		return
	}
	if !confirmar {
		cambio, e := a.Store.CambiarAccionRIA(ctx, p.ID, id, store.RIAPendiente, store.RIACancelada, nil)
		if e != nil {
			noDisponible()
			return
		}
		if cambio {
			x.Estado = store.RIACancelada
		} else if x, e = a.Store.ObtenerAccionRIA(ctx, p.ID, id); e != nil {
			noDisponible()
			return
		}
		responderEstado(x)
		return
	}
	var herramienta *riaHerramienta
	for _, t := range a.escriturasRIA(time.Now()) {
		if t.Nombre == x.Herramienta {
			herramienta = &t
			break
		}
	}
	if herramienta == nil || (!herramienta.Escribe || !herramienta.Permiso(p)) {
		ResponderError(w, 403, "ria_accion_sin_permiso", "Ya no tienes permiso para hacer este cambio.")
		return
	}
	cambio, e := a.Store.CambiarAccionRIA(ctx, p.ID, id, store.RIAPendiente, store.RIAEjecutando, nil)
	if e != nil {
		noDisponible()
		return
	}
	if !cambio {
		x, e = a.Store.ObtenerAccionRIA(ctx, p.ID, id)
		if e != nil {
			noDisponible()
			return
		}
		responderEstado(x)
		return
	}
	// Ya se confirmó: si se cierra la pestaña, no se cancela a mitad de la
	// escritura. El reclamo no se libera ni se vuelve a ejecutar en un reintento.
	trabajo, fin := context.WithTimeout(context.WithoutCancel(ctx), 11*time.Second)
	defer fin()
	perfil, e := a.Store.ObtenerPerfilPorID(trabajo, p.ID)
	var resultado store.ResultadoAccionRIA
	if e == nil && herramienta.Permiso(perfil) {
		var v any
		v, e = herramienta.Ejecutar(trabajo, perfil, x.Args)
		if e == nil {
			resultado = v.(store.ResultadoAccionRIA)
		}
	} else if e == nil {
		e = store.ErrForbidden
	}
	x.Estado = store.RIAHecha
	if e != nil {
		x.Estado = store.RIAFallida
		resultado.Mensaje = errorHerramientaRIA(e)
	}
	x.Resultado = &resultado
	guardar, finGuardar := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer finGuardar()
	if ok, err := a.Store.CambiarAccionRIA(guardar, p.ID, id, store.RIAEjecutando, x.Estado, &resultado); err != nil || !ok {
		log.Print("[ria] no se pudo registrar el cierre de una acción confirmada")
	}
	responderEstado(x)
}
