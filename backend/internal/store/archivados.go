package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
)

func rutaDeTrabajo(url string, id int64) bool {
	idTexto := strconv.FormatInt(id, 10)
	ruta, _, _ := strings.Cut(url, "?")
	if ruta == "/trabajos/"+idTexto {
		return true
	}
	pref := "/tareas?tarea=" + idTexto
	return url == pref || strings.HasPrefix(url, pref+"#") || strings.HasPrefix(url, pref+"&")
}

func (m *MemoryStore) BorrarTrabajosArchivados(_ context.Context, actor string, ids []int64) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if p := m.perfiles[actor]; p == nil || !p.EsAdmin || p.Estado != EstadoAprobado {
		return false, ErrForbidden
	}
	if len(ids) == 0 || len(ids) > 30 {
		return false, ErrValidation
	}
	for _, id := range ids {
		t := m.tareas[id]
		if t == nil {
			return false, ErrNotFound
		}
		if t.ArchivadoEn == nil {
			return false, ErrConflict
		}
	}
	for _, id := range ids {
		t := m.tareas[id]
		if t.Estado == EstadoTareaAceptada && t.FacturaID != nil {
			if f := m.facturas[*t.FacturaID]; f != nil {
				f.Lineas = append(f.Lineas, &Tarea{ID: id, Titulo: "Trabajo eliminado", Estado: EstadoTareaAceptada, PrecioCongelado: t.PrecioCongelado, CantidadAceptada: t.CantidadAceptada, ResueltaEn: t.ResueltaEn})
			}
		}
		delete(m.tareas, id)
		delete(m.entregasTareas, id)
		delete(m.historialTareas, id)
		for _, vistas := range m.asignacionesVistas {
			delete(vistas, id)
		}
		pref := fmt.Sprintf("%d/", id)
		for clave, a := range m.adjuntosAsignacion {
			if a.TareaID == id {
				delete(m.adjuntosAsignacion, clave)
			}
		}
		for ruta := range m.objetosAsignacion {
			if strings.HasPrefix(ruta, pref) {
				delete(m.objetosAsignacion, ruta)
			}
		}
		mensajes := map[int64]bool{}
		m.mensajes = slices.DeleteFunc(m.mensajes, func(msg *ChatMensaje) bool {
			if msg.TareaID == nil || *msg.TareaID != id {
				return false
			}
			mensajes[msg.ID] = true
			return true
		})
		for _, msg := range m.mensajes {
			if msg.RespuestaAID != nil && mensajes[*msg.RespuestaAID] {
				msg.RespuestaAID = nil
				msg.Cita = nil
			}
		}
		for aid, adj := range m.adjuntos {
			if adj.MensajeID != nil && mensajes[*adj.MensajeID] {
				delete(m.adjuntos, aid)
				delete(m.archivosAdjuntos, aid)
			}
		}
		if m.notificaciones != nil {
			ns := m.notificaciones
			ns.avisos = slices.DeleteFunc(ns.avisos, func(n Notificacion) bool {
				var mensaje int64
				if num, ok := strings.CutPrefix(n.URL, "/?mensaje="); ok {
					num, _, _ = strings.Cut(num, "&")
					num, _, _ = strings.Cut(num, "#")
					mensaje, _ = strconv.ParseInt(num, 10, 64)
				}
				if !rutaDeTrabajo(n.URL, id) && !mensajes[mensaje] {
					return false
				}
				for k := range ns.entregas {
					if k[0] == n.ID {
						delete(ns.entregas, k)
					}
				}
				return true
			})
			for k := range ns.eventos {
				if num, ok := strings.CutPrefix(k[1], "mensaje:"); ok {
					mid, _ := strconv.ParseInt(num, 10, 64)
					if mensajes[mid] {
						delete(ns.eventos, k)
						continue
					}
				}
				partes := strings.SplitN(k[1], ":", 3)
				if len(partes) >= 2 && partes[1] == strconv.FormatInt(id, 10) && slices.Contains([]string{"tarea", "tarea-cancelada", "aprobada", "rechazada", "entrega", "retiro", "pedido-de-nuevo", "reasignacion", "pedido-act", "vence", "vencio"}, partes[0]) {
					delete(ns.eventos, k)
				}
			}
		}
		if m.ria != nil {
			for clave, accion := range m.ria.acciones {
				var args struct {
					ID int64 `json:"id"`
				}
				_ = json.Unmarshal(accion.Args, &args)
				if (args.ID == id && slices.Contains([]string{"actualizar_tarea", "comentar_tarea", "anotar_tarea", "marcar_hecha", "archivar_tarea"}, accion.Herramienta)) || (accion.Resultado != nil && rutaDeTrabajo(accion.Resultado.Enlace, id)) {
					delete(m.ria.acciones, clave)
				}
			}
		}
	}
	return false, nil
}

func (m *MemoryStore) LimpiarStorageArchivados(context.Context) error { return nil }
