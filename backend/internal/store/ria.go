package store

import (
	"context"
	"encoding/json"
	"strings"
	"time"
)

const (
	riaAdjuntosPrefijo = "<!--rc:adj:v1:"
	riaAdjuntosCierre  = "-->"
)

// CodificarCuerpoRIA guarda de forma compatible con la tabla ria_mensajes las referencias a adjuntos privados.
func CodificarCuerpoRIA(texto string, adjuntos []int64) string {
	if len(adjuntos) == 0 && !strings.HasPrefix(texto, riaAdjuntosPrefijo) {
		return texto
	}
	b, _ := json.Marshal(adjuntos)
	if len(adjuntos) == 0 {
		b = []byte("[]")
	}
	return riaAdjuntosPrefijo + string(b) + riaAdjuntosCierre + texto
}

// DecodificarCuerpoRIA extrae el texto visible y los IDs de adjuntos de un cuerpo guardado en ria_mensajes.
func DecodificarCuerpoRIA(raw string) (string, []int64) {
	if !strings.HasPrefix(raw, riaAdjuntosPrefijo) {
		return raw, nil
	}
	resto := raw[len(riaAdjuntosPrefijo):]
	fin := strings.Index(resto, riaAdjuntosCierre)
	if fin < 0 {
		return raw, nil
	}
	var ids []int64
	if json.Unmarshal([]byte(resto[:fin]), &ids) != nil {
		return raw, nil
	}
	return resto[fin+len(riaAdjuntosCierre):], ids
}

type MensajeRIA struct {
	ID               int64          `json:"id"`
	PreguntaID       int64          `json:"pregunta_id,omitempty"`
	Rol              string         `json:"rol"`
	Cuerpo           string         `json:"cuerpo"`
	Adjuntos         []*ChatAdjunto `json:"adjuntos,omitempty"`
	AdjuntosPregunta []*ChatAdjunto `json:"adjuntos_pregunta,omitempty"`
	CreadoEn         time.Time      `json:"creado_en"`
	EditadoEn        *time.Time     `json:"editado_en,omitempty"`
	BorradoEn        *time.Time     `json:"borrado_en,omitempty"`
}
type StoreRIA interface {
	StoreAccionesRIA
	HistorialRIA(ctx context.Context, perfil string, limite int) ([]MensajeRIA, error)
	GuardarConversacionRIA(ctx context.Context, perfil, pregunta, respuesta string, adjuntoIDs ...int64) (MensajeRIA, error)
	UsarCupoRIA(ctx context.Context, perfil, dia string, tope int) (bool, error)
	IniciarRIAGrupo(ctx context.Context, perfil, solicitud, turno, comando, dia string, tope int) (InicioRIAGrupo, error)
	ContextoRIAGrupo(ctx context.Context, antesID int64) ([]TextoRIAGrupo, error)
	FinalizarRIAGrupo(ctx context.Context, perfil, solicitud, turno, respuesta string) (*ChatMensaje, error)
	LiberarRIAGrupo(ctx context.Context, perfil, solicitud, turno string) error
	EditarMensajeRIA(ctx context.Context, perfil string, id int64, cuerpo string) (MensajeRIA, error)
	EliminarMensajeRIA(ctx context.Context, perfil string, id int64) error
	RestaurarMensajeRIA(ctx context.Context, perfil string, id int64, ventana time.Duration) (MensajeRIA, error)
}
type memoriaRIA struct {
	historial map[string][]MensajeRIA
	usos      map[[2]string]int
	grupo     map[[2]string]*turnoRIAGrupo
	acciones  map[string]AccionRIA
	ultimo    int64
}

func (m *MemoryStore) riaLocked() *memoriaRIA {
	if m.ria == nil {
		m.ria = &memoriaRIA{historial: map[string][]MensajeRIA{}, usos: map[[2]string]int{}}
	}
	return m.ria
}
func clonarAdjuntosRIA(src []*ChatAdjunto) []*ChatAdjunto {
	if len(src) == 0 {
		return nil
	}
	res := make([]*ChatAdjunto, 0, len(src))
	for _, a := range src {
		if a == nil {
			continue
		}
		cp := *a
		res = append(res, &cp)
	}
	return res
}

func (m *MemoryStore) HistorialRIA(_ context.Context, perfil string, limite int) ([]MensajeRIA, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	filas := m.riaLocked().historial[perfil]
	visibles := make([]MensajeRIA, 0, len(filas))
	for _, msg := range filas {
		if msg.BorradoEn != nil {
			continue
		}
		cp := msg
		cp.BorradoEn = nil
		cp.Adjuntos = clonarAdjuntosRIA(msg.Adjuntos)
		visibles = append(visibles, cp)
	}
	inicio := max(0, len(visibles)-limite)
	return append([]MensajeRIA{}, visibles[inicio:]...), nil
}
func (m *MemoryStore) GuardarConversacionRIA(_ context.Context, perfil, pregunta, respuesta string, adjuntoIDs ...int64) (MensajeRIA, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(adjuntoIDs) > 5 {
		return MensajeRIA{}, ErrValidation
	}
	var adjuntos []*ChatAdjunto
	vistos := make(map[int64]bool, len(adjuntoIDs))
	for _, id := range adjuntoIDs {
		a := m.adjuntos[id]
		if vistos[id] || a == nil || a.AutorID != perfil || a.MensajeID != nil || a.PurgadoEn != nil || a.URLExterna == nil || *a.URLExterna != MarcaRIABorrador {
			return MensajeRIA{}, ErrValidation
		}
		vistos[id] = true
		adjuntos = append(adjuntos, a)
	}
	marcaMsg := MarcaRIAMensaje
	for _, a := range adjuntos {
		m := marcaMsg
		a.URLExterna = &m
	}
	s := m.riaLocked()
	ahora := time.Now()
	clonAdjuntos := clonarAdjuntosRIA(adjuntos)
	q := MensajeRIA{ID: s.ultimo + 1, Rol: "user", Cuerpo: pregunta, Adjuntos: clonAdjuntos, CreadoEn: ahora}
	r := MensajeRIA{ID: s.ultimo + 2, Rol: "assistant", Cuerpo: respuesta, CreadoEn: ahora}
	s.ultimo += 2
	s.historial[perfil] = append(s.historial[perfil], q, r)
	ret := r
	ret.PreguntaID = q.ID
	ret.AdjuntosPregunta = clonarAdjuntosRIA(adjuntos)
	return ret, nil
}
func (m *MemoryStore) UsarCupoRIA(_ context.Context, perfil, dia string, tope int) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := m.riaLocked()
	k := [2]string{perfil, dia}
	if s.usos[k] >= tope {
		return false, nil
	}
	s.usos[k]++
	return true, nil
}
func (m *MemoryStore) buscarMensajeRIALocked(perfil string, id int64) (string, int, *MensajeRIA, error) {
	s := m.riaLocked()
	filas := s.historial[perfil]
	for i := range filas {
		if filas[i].ID == id {
			return perfil, i, &filas[i], nil
		}
	}
	for dueno, lista := range s.historial {
		if dueno == perfil {
			continue
		}
		for i := range lista {
			if lista[i].ID == id {
				return "", -1, nil, ErrForbidden
			}
		}
	}
	return "", -1, nil, ErrNotFound
}

func (m *MemoryStore) EditarMensajeRIA(_ context.Context, perfil string, id int64, cuerpo string) (MensajeRIA, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, _, msg, err := m.buscarMensajeRIALocked(perfil, id)
	if err != nil {
		return MensajeRIA{}, err
	}
	if msg.BorradoEn != nil {
		return MensajeRIA{}, ErrNotFound
	}
	if msg.Rol != "user" {
		return MensajeRIA{}, ErrForbidden
	}
	c := strings.TrimSpace(cuerpo)
	long := len([]rune(c))
	if (long == 0 && len(msg.Adjuntos) == 0) || long > 2000 {
		return MensajeRIA{}, ErrValidation
	}
	ahora := time.Now()
	msg.Cuerpo = c
	msg.EditadoEn = &ahora
	cp := *msg
	cp.BorradoEn = nil
	cp.Adjuntos = clonarAdjuntosRIA(msg.Adjuntos)
	return cp, nil
}

func (m *MemoryStore) EliminarMensajeRIA(_ context.Context, perfil string, id int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, _, msg, err := m.buscarMensajeRIALocked(perfil, id)
	if err != nil {
		return err
	}
	if msg.BorradoEn != nil {
		return ErrNotFound
	}
	if msg.Rol != "user" {
		return ErrForbidden
	}
	ahora := time.Now()
	msg.BorradoEn = &ahora
	return nil
}

func (m *MemoryStore) RestaurarMensajeRIA(_ context.Context, perfil string, id int64, ventana time.Duration) (MensajeRIA, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, _, msg, err := m.buscarMensajeRIALocked(perfil, id)
	if err != nil {
		return MensajeRIA{}, err
	}
	if msg.BorradoEn == nil {
		return MensajeRIA{}, ErrNotFound
	}
	if msg.Rol != "user" {
		return MensajeRIA{}, ErrForbidden
	}
	if time.Since(*msg.BorradoEn) > ventana {
		return MensajeRIA{}, ErrConflict
	}
	msg.BorradoEn = nil
	cp := *msg
	cp.Adjuntos = clonarAdjuntosRIA(msg.Adjuntos)
	return cp, nil
}
