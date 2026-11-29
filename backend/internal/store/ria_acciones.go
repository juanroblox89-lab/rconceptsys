package store

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

var ErrNotasClienteLlenas = errors.New("las notas del cliente no admiten más texto")

const MaxNotasCliente = 1000

const (
	RIAPendiente  = "pendiente"
	RIAEjecutando = "ejecutando"
	RIAHecha      = "hecha"
	RIACancelada  = "cancelada"
	RIAFallida    = "fallida"
	RIAVencida    = "vencida"
)

type AccionRIA struct {
	ID          string              `json:"id"`
	PerfilID    string              `json:"perfil_id"`
	Herramienta string              `json:"herramienta"`
	Args        json.RawMessage     `json:"args"`
	Resumen     string              `json:"resumen"`
	Estado      string              `json:"estado"`
	VenceEn     time.Time           `json:"vence_en"`
	Resultado   *ResultadoAccionRIA `json:"resultado,omitempty"`
}

type ResultadoAccionRIA struct {
	Mensaje string `json:"mensaje"`
	Enlace  string `json:"enlace,omitempty"`
}

type StoreAccionesRIA interface {
	CrearAccionRIA(context.Context, AccionRIA) error
	ListarAccionesRIA(context.Context, string) ([]AccionRIA, error)
	ObtenerAccionRIA(context.Context, string, string) (AccionRIA, error)
	CambiarAccionRIA(ctx context.Context, perfil, id, desde, hasta string, resultado *ResultadoAccionRIA) (bool, error)
	AnotarClienteRIA(context.Context, string, int, string) error
	ComentarTarea(context.Context, string, int64, string) error
}

func (m *MemoryStore) CrearAccionRIA(_ context.Context, accion AccionRIA) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := m.riaLocked()
	if s.acciones == nil {
		s.acciones = map[string]AccionRIA{}
	}
	if _, existe := s.acciones[accion.ID]; existe {
		return ErrConflict
	}
	accion.Estado = RIAPendiente
	s.acciones[accion.ID] = accion
	return nil
}

func (m *MemoryStore) ListarAccionesRIA(_ context.Context, perfil string) ([]AccionRIA, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	filas := []AccionRIA{}
	ahora := time.Now()
	for _, x := range m.riaLocked().acciones {
		if x.PerfilID == perfil && x.VenceEn.After(ahora) {
			filas = append(filas, x)
		}
	}
	sort.Slice(filas, func(i, j int) bool { return filas[i].VenceEn.After(filas[j].VenceEn) })
	return filas[:min(len(filas), 20)], nil
}

func (m *MemoryStore) ObtenerAccionRIA(_ context.Context, perfil, id string) (AccionRIA, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	accion, ok := m.riaLocked().acciones[id]
	if !ok || accion.PerfilID != perfil {
		return AccionRIA{}, ErrNotFound
	}
	return accion, nil
}

func (m *MemoryStore) CambiarAccionRIA(_ context.Context, perfil, id, desde, hasta string, resultado *ResultadoAccionRIA) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	acciones := m.riaLocked().acciones
	accion, ok := acciones[id]
	if !ok || accion.PerfilID != perfil || accion.Estado != desde {
		return false, nil
	}
	if desde == RIAPendiente && !accion.VenceEn.After(time.Now()) {
		return false, nil
	}
	accion.Estado, accion.Resultado = hasta, resultado
	acciones[id] = accion
	return true, nil
}

func (m *MemoryStore) AnotarClienteRIA(_ context.Context, perfil string, id int, nota string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, c := m.perfiles[perfil], m.clientes[id]
	if p == nil || p.Estado != EstadoAprobado || !p.EsAdmin {
		return ErrForbidden
	}
	if c == nil || c.EliminadoEn != nil {
		return ErrNotFound
	}
	nota = strings.TrimSpace(nota)
	if nota == "" || strings.ContainsRune(nota, 0) {
		return ErrValidation
	}
	txt := time.Now().In(LocBogota).Format("2006-01-02 15:04") + " · " + nota
	if c.Notas != nil && *c.Notas != "" {
		txt = *c.Notas + "\n" + txt
	}
	if utf8.RuneCountInString(txt) > MaxNotasCliente {
		return ErrNotasClienteLlenas
	}
	c.Notas = &txt
	return nil
}

func (m *MemoryStore) ComentarTarea(_ context.Context, perfil string, id int64, nota string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, t := m.perfiles[perfil], m.tareas[id]
	if p == nil || p.Estado != EstadoAprobado {
		return ErrForbidden
	}
	if t == nil || (!p.EsAdmin && t.AsignadoA != perfil) {
		return ErrNotFound
	}
	nota = strings.TrimSpace(nota)
	if nota == "" || utf8.RuneCountInString(nota) > 500 || strings.ContainsRune(nota, 0) {
		return ErrValidation
	}
	m.registrarHistorialLocked(id, &perfil, "comentario", nota, nil)
	return nil
}
