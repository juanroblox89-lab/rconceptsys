package store

import (
	"context"
	"net/url"
	"strings"
	"time"
	"unicode"
)

type Publicacion struct {
	URL string `json:"url"`
	Red string `json:"red"`
}

func NormalizarPublicaciones(enlaces []string) ([]Publicacion, error) {
	if len(enlaces) > 10 {
		return nil, ErrValidation
	}
	res := make([]Publicacion, 0, len(enlaces))
	vistos := map[string]bool{}
	for _, enlace := range enlaces {
		s := strings.TrimSpace(enlace)
		u, e := url.Parse(s)
		if e != nil || len(s) > 1500 || strings.Contains(s, "\\") || strings.ContainsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) || unicode.Is(unicode.Cf, r) }) || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil {
			return nil, ErrValidation
		}
		host := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".")
		es := func(d string) bool { return host == d || strings.HasSuffix(host, "."+d) }
		red := "Otro"
		switch {
		case es("instagram.com"):
			red = "Instagram"
		case es("tiktok.com"):
			red = "TikTok"
		case es("youtube.com") || es("youtu.be"):
			red = "YouTube"
		case es("facebook.com") || es("fb.watch"):
			red = "Facebook"
		}
		s = u.String()
		if vistos[s] {
			continue
		}
		vistos[s] = true
		res = append(res, Publicacion{URL: s, Red: red})
	}
	return res, nil
}

func TipoVideo(tipo *TipoTrabajo) bool {
	return tipo != nil && strings.Contains(strings.ToLower(tipo.Clave+" "+tipo.Nombre), "video")
}

func (m *MemoryStore) EliminarCliente(_ context.Context, id int, nombre string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.clientes[id]
	if c == nil || c.EliminadoEn != nil {
		return ErrNotFound
	}
	if c.Nombre != nombre {
		return ErrValidation
	}
	for _, t := range m.tareas {
		if t.ClienteID != nil && *t.ClienteID == id && (t.Estado == EstadoTareaPendiente || t.Estado == EstadoTareaRechazada) {
			return ErrConflict
		}
	}
	ahora := time.Now()
	c.EliminadoEn = &ahora
	c.Activo = false
	return nil
}

func PuedeArchivarTarea(estado EstadoTarea, admin bool) bool {
	return estado == EstadoTareaAceptada || estado == EstadoTareaHecha || (admin && estado == EstadoTareaCancelada)
}

func (m *MemoryStore) ArchivarTarea(_ context.Context, id int64, actor string, archivar bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := m.perfiles[actor]
	if p == nil || p.Estado != EstadoAprobado {
		return ErrForbidden
	}
	t := m.tareas[id]
	if t == nil || (!p.EsAdmin && t.AsignadoA != actor) {
		return ErrNotFound
	}
	if !PuedeArchivarTarea(t.Estado, p.EsAdmin) {
		return ErrConflict
	}
	destino := &t.ArchivadoAsignadoEn
	if p.EsAdmin {
		destino = &t.ArchivadoEn
	}
	if !archivar {
		*destino = nil
	} else if *destino == nil {
		ahora := time.Now()
		*destino = &ahora
	}
	return nil
}

func (m *MemoryStore) GuardarPublicaciones(_ context.Context, id int64, actor string, enlaces []Publicacion) ([]Publicacion, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := m.perfiles[actor]
	if p == nil || p.Estado != EstadoAprobado {
		return nil, ErrForbidden
	}
	t := m.tareas[id]
	if t == nil || (!p.EsAdmin && t.AsignadoA != actor) {
		return nil, ErrNotFound
	}
	if (t.Estado != EstadoTareaHecha && t.Estado != EstadoTareaAceptada) || !m.tiposTrabajo[t.TipoID].Reglas().PermiteEnlacesPublicacion {
		return nil, ErrConflict
	}
	if e := m.entregasTareas[id]; !p.EsAdmin && len(e) > 0 && e[len(e)-1].PerfilID != actor {
		return nil, ErrForbidden
	}
	reglas := m.tiposTrabajo[t.TipoID].Reglas()
	if (reglas.ModoEntrega == ModoEnlace && len(enlaces) != 1) || (reglas.ModoEntrega == ModoDriveYEnlace && len(enlaces) == 0) {
		return nil, ErrValidation
	}
	t.Publicaciones = append([]Publicacion{}, enlaces...)
	return append([]Publicacion{}, t.Publicaciones...), nil
}
