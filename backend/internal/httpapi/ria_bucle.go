package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"rconceptsys/backend/internal/store"
)

const maxRondasRIA = 5
const cierreRIA = "No alcancé a terminar la consulta. ¿Quieres que siga?"
const avisoRespaldoRIA = "El modelo de respaldo no puede consultar ni cambiar datos del sistema en este turno."

type emitirEventoRIA func(string, any) error

func relojSistemaRIA(ahora time.Time) string {
	b := ahora.In(store.LocBogota)
	return fmt.Sprintf("Ahora es %s %s en America/Bogota (UTC−05:00). Usa esta fecha y esta hora para resolver plazos.", diasRIA[b.Weekday()], b.Format("2006-01-02 15:04"))
}

func (a *API) bucleRIA(ctx context.Context, p *store.Perfil, mensajes []riaMensajeModelo, grupo bool, ahora time.Time, emitir emitirEventoRIA) string {
	if emitir == nil {
		emitir = func(string, any) error { return nil }
	}
	inferir := a.inferirRIA
	if inferir == nil {
		inferir = modeloRIADesdeEntorno().inferir
	}
	permitidas := map[string]riaHerramienta{}
	defs := []riaDefHerramienta{}
	for _, h := range a.herramientasRIA(grupo, ahora) {
		if h.Permiso(p) {
			permitidas[h.Nombre] = h
			defs = append(defs, riaDefHerramienta{"function", riaDefFuncion{h.Nombre, h.Descripcion, h.Esquema}})
		}
	}
	for ronda := 0; ronda < maxRondasRIA; ronda++ {
		if ctx.Err() != nil {
			return cierreRIA
		}
		// handleRIA/IniciarRIAGrupo ya reservaron el cupo de la primera ronda.
		if ronda > 0 {
			ok, e := a.Store.UsarCupoRIA(ctx, p.ID, store.InicioDiaBogota(time.Now()).Format("2006-01-02"), topeDiarioRIA())
			if e != nil {
				return cierreRIA
			}
			if !ok {
				return "Llegaste a tu límite de consultas a RIA por hoy. No pude terminar este turno."
			}
		}
		d, e := inferir(ctx, mensajes, defs)
		if e != nil {
			if errors.Is(e, errRIAVisionNoAdmitida) {
				return "La ruta de IA activa no pudo analizar la imagen adjunta en este intento. Puedes intentarlo de nuevo o describir lo que necesitas."
			}
			return cierreRIA
		}
		if d.SinHerramientas {
			t := strings.TrimSpace(quitarRazonamientoRIA(d.Texto))
			if t == "" {
				return avisoRespaldoRIA
			}
			return avisoRespaldoRIA + "\n\n" + t
		}
		if len(d.Llamadas) == 0 {
			t := strings.TrimSpace(quitarRazonamientoRIA(d.Texto))
			if t == "" {
				return cierreRIA
			}
			return t
		}
		mensajes = append(mensajes, riaMensajeModelo{Rol: "assistant", Tools: d.Llamadas})
		huboDenegada := false
		for _, l := range d.Llamadas {
			t, ok := permitidas[l.Funcion.Nombre]
			resultado := map[string]any{}
			raw := json.RawMessage(l.Funcion.Args)
			if !ok || !t.Permiso(p) || (grupo && t.Escribe) {
				resultado["error"] = "No tienes permiso para usar esa herramienta en esta conversación."
				huboDenegada = true
			} else {
				if e := emitir("herramienta", map[string]string{"texto": t.Progreso}); e != nil {
					return cierreRIA
				}
				if t.Escribe {
					propuesta, e := t.Preparar(ctx, p, raw)
					if e == nil {
						var x vistaAccionRIA
						x, e = a.guardarPropuestaRIA(ctx, p, t, propuesta)
						if e == nil {
							_ = emitir("herramienta", map[string]string{"texto": ""})
							_ = emitir("accion_pendiente", x)
							return "Preparé el cambio. Revísalo y confírmalo si está bien; aún no apliqué el cambio."
						}
					}
					resultado["error"] = errorHerramientaRIA(e)
				} else {
					v, e := t.Ejecutar(ctx, p, raw)
					if e != nil {
						resultado["error"] = errorHerramientaRIA(e)
					} else {
						resultado["datos"] = v
					}
				}
				_ = emitir("herramienta", map[string]string{"texto": ""})
			}
			mensajes = append(mensajes, riaMensajeModelo{Rol: "tool", ToolID: l.ID, Texto: datosJSONRIA(resultado)})
		}
		if ronda == maxRondasRIA-1 && huboDenegada {
			return "No tienes permiso para esa consulta o acción en esta conversación."
		}
	}
	return cierreRIA
}
