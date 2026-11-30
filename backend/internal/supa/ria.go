package supa

import (
	"context"
	"net/url"
	"strconv"
	"strings"
	"time"

	"rconceptsys/backend/internal/store"
)

type dbMensajeRIA struct {
	ID        int64   `json:"id"`
	PerfilID  string  `json:"perfil_id"`
	Rol       string  `json:"rol"`
	Cuerpo    string  `json:"cuerpo"`
	CreadoEn  string  `json:"creado_en"`
	EditadoEn *string `json:"editado_en"`
	BorradoEn *string `json:"borrado_en"`
}

func convertirMensajeRIA(row *dbMensajeRIA) (store.MensajeRIA, []int64) {
	var editado *time.Time
	if row.EditadoEn != nil {
		et := parsearTiempoSupa(*row.EditadoEn)
		editado = &et
	}
	cuerpo, ids := store.DecodificarCuerpoRIA(row.Cuerpo)
	return store.MensajeRIA{
		ID:        row.ID,
		Rol:       row.Rol,
		Cuerpo:    cuerpo,
		CreadoEn:  parsearTiempoSupa(row.CreadoEn),
		EditadoEn: editado,
	}, ids
}

func (s *SupabaseStore) adjuntosRIA(ctx context.Context, perfil string, ids []int64) (map[int64]*store.ChatAdjunto, error) {
	porID := make(map[int64]*store.ChatAdjunto)
	if len(ids) == 0 {
		return porID, nil
	}
	unicos := make([]int64, 0, len(ids))
	vistos := make(map[int64]bool, len(ids))
	for _, id := range ids {
		if id > 0 && !vistos[id] {
			vistos[id] = true
			unicos = append(unicos, id)
		}
	}
	if len(unicos) == 0 {
		return porID, nil
	}
	q := url.Values{
		"id":         {"in.(" + listaIDs(unicos) + ")"},
		"autor_id":   {"eq." + perfil},
		"mensaje_id": {"is.null"},
		"select":     {"*"},
	}
	var rows []dbAdjunto
	if err := s.client.REST(ctx, "GET", "chat_adjuntos", q, nil, "", &rows); err != nil {
		return nil, err
	}
	for i := range rows {
		a := convertirAdjunto(&rows[i])
		if a != nil && a.AutorID == perfil && a.MensajeID == nil && a.EsDeRIA() {
			porID[a.ID] = a
		}
	}
	return porID, nil
}

func hidratarAdjuntosMensajeRIA(msg *store.MensajeRIA, ids []int64, mapa map[int64]*store.ChatAdjunto) {
	if len(ids) == 0 {
		return
	}
	lista := make([]*store.ChatAdjunto, 0, len(ids))
	for _, id := range ids {
		if a := mapa[id]; a != nil {
			lista = append(lista, a)
		}
	}
	if len(lista) > 0 {
		msg.Adjuntos = lista
	}
}

func (s *SupabaseStore) HistorialRIA(ctx context.Context, perfil string, limite int) ([]store.MensajeRIA, error) {
	r := []store.MensajeRIA{}
	q := url.Values{
		"perfil_id":  {"eq." + perfil},
		"borrado_en": {"is.null"},
		"limit":      {strconv.Itoa(limite)},
		"order":      {"id.desc"},
		"select":     {"id,rol,cuerpo,creado_en,editado_en"},
	}
	e := s.client.REST(ctx, "GET", "ria_mensajes", q, nil, "", &r)
	if e != nil {
		return r, e
	}
	for i, j := 0, len(r)-1; i < j; i, j = i+1, j-1 {
		r[i], r[j] = r[j], r[i]
	}
	idsPorFila := make([][]int64, len(r))
	var todos []int64
	for i := range r {
		cuerpo, ids := store.DecodificarCuerpoRIA(r[i].Cuerpo)
		r[i].Cuerpo = cuerpo
		if len(ids) > 0 && r[i].Rol == "user" {
			idsPorFila[i] = ids
			todos = append(todos, ids...)
		}
	}
	if len(todos) > 0 {
		if mapa, err := s.adjuntosRIA(ctx, perfil, todos); err == nil {
			for i := range r {
				hidratarAdjuntosMensajeRIA(&r[i], idsPorFila[i], mapa)
			}
		}
	}
	return r, nil
}

func (s *SupabaseStore) GuardarConversacionRIA(ctx context.Context, perfil, pregunta, respuesta string, adjuntoIDs ...int64) (store.MensajeRIA, error) {
	if len(adjuntoIDs) > 5 {
		return store.MensajeRIA{}, store.ErrValidation
	}
	var adjuntos []*store.ChatAdjunto
	if len(adjuntoIDs) > 0 {
		vistos := make(map[int64]bool, len(adjuntoIDs))
		for _, id := range adjuntoIDs {
			if id <= 0 || vistos[id] {
				return store.MensajeRIA{}, store.ErrValidation
			}
			vistos[id] = true
		}
		mapa, err := s.adjuntosRIA(ctx, perfil, adjuntoIDs)
		if err != nil {
			return store.MensajeRIA{}, err
		}
		for _, id := range adjuntoIDs {
			a := mapa[id]
			if a == nil || a.PurgadoEn != nil || a.URLExterna == nil || *a.URLExterna != store.MarcaRIABorrador {
				return store.MensajeRIA{}, store.ErrValidation
			}
			adjuntos = append(adjuntos, a)
		}
	}

	cuerpoPregunta := store.CodificarCuerpoRIA(pregunta, adjuntoIDs)
	var r []store.MensajeRIA
	e := s.client.REST(ctx, "POST", "ria_mensajes", nil, []map[string]string{
		{"perfil_id": perfil, "rol": "user", "cuerpo": cuerpoPregunta},
		{"perfil_id": perfil, "rol": "assistant", "cuerpo": respuesta},
	}, "return=representation", &r)
	if e != nil {
		return store.MensajeRIA{}, e
	}
	if len(adjuntoIDs) > 0 {
		qp := url.Values{
			"id":          {"in.(" + listaIDs(adjuntoIDs) + ")"},
			"autor_id":    {"eq." + perfil},
			"mensaje_id":  {"is.null"},
			"url_externa": {"eq." + store.MarcaRIABorrador},
		}
		_ = s.client.REST(ctx, "PATCH", "chat_adjuntos", qp, map[string]any{"url_externa": store.MarcaRIAMensaje}, "return=minimal", nil)
		marca := store.MarcaRIAMensaje
		for _, a := range adjuntos {
			m := marca
			a.URLExterna = &m
		}
	}
	var preguntaID int64
	for _, m := range r {
		if m.Rol == "user" {
			preguntaID = m.ID
			break
		}
	}
	for _, m := range r {
		if m.Rol == "assistant" {
			m.PreguntaID = preguntaID
			if len(adjuntos) > 0 {
				m.AdjuntosPregunta = adjuntos
			}
			return m, nil
		}
	}
	return store.MensajeRIA{}, store.ErrNotFound
}
func (s *SupabaseStore) UsarCupoRIA(ctx context.Context, perfil, dia string, tope int) (bool, error) {
	var ok bool
	e := s.client.REST(ctx, "POST", "rpc/rc_cupo_ria", nil, map[string]any{"p_perfil": perfil, "p_dia": dia, "p_tope": tope}, "", &ok)
	return ok, e
}
func (s *SupabaseStore) obtenerMensajeRIAPorID(ctx context.Context, id int64) (*dbMensajeRIA, error) {
	q := url.Values{
		"id":     {"eq." + strconv.FormatInt(id, 10)},
		"select": {"id,perfil_id,rol,cuerpo,creado_en,editado_en,borrado_en"},
	}
	var rows []dbMensajeRIA
	if err := s.client.REST(ctx, "GET", "ria_mensajes", q, nil, "", &rows); err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, store.ErrNotFound
	}
	return &rows[0], nil
}

func (s *SupabaseStore) EditarMensajeRIA(ctx context.Context, perfil string, id int64, cuerpo string) (store.MensajeRIA, error) {
	row, err := s.obtenerMensajeRIAPorID(ctx, id)
	if err != nil {
		return store.MensajeRIA{}, err
	}
	if row.BorradoEn != nil {
		return store.MensajeRIA{}, store.ErrNotFound
	}
	if row.PerfilID != perfil || row.Rol != "user" {
		return store.MensajeRIA{}, store.ErrForbidden
	}
	_, adjuntoIDs := store.DecodificarCuerpoRIA(row.Cuerpo)
	c := strings.TrimSpace(cuerpo)
	long := len([]rune(c))
	if (long == 0 && len(adjuntoIDs) == 0) || long > 2000 {
		return store.MensajeRIA{}, store.ErrValidation
	}
	q := url.Values{
		"id":         {"eq." + strconv.FormatInt(id, 10)},
		"perfil_id":  {"eq." + perfil},
		"rol":        {"eq.user"},
		"borrado_en": {"is.null"},
		"select":     {"id,perfil_id,rol,cuerpo,creado_en,editado_en,borrado_en"},
	}
	payload := map[string]any{
		"cuerpo":     store.CodificarCuerpoRIA(c, adjuntoIDs),
		"editado_en": time.Now().UTC().Format(time.RFC3339Nano),
	}
	var rows []dbMensajeRIA
	if err := s.client.REST(ctx, "PATCH", "ria_mensajes", q, payload, "return=representation", &rows); err != nil {
		return store.MensajeRIA{}, err
	}
	if len(rows) == 0 {
		return store.MensajeRIA{}, store.ErrNotFound
	}
	msg, ids := convertirMensajeRIA(&rows[0])
	if len(ids) > 0 {
		if mapa, err := s.adjuntosRIA(ctx, perfil, ids); err == nil {
			hidratarAdjuntosMensajeRIA(&msg, ids, mapa)
		}
	}
	return msg, nil
}

func (s *SupabaseStore) EliminarMensajeRIA(ctx context.Context, perfil string, id int64) error {
	row, err := s.obtenerMensajeRIAPorID(ctx, id)
	if err != nil {
		return err
	}
	if row.BorradoEn != nil {
		return store.ErrNotFound
	}
	if row.PerfilID != perfil || row.Rol != "user" {
		return store.ErrForbidden
	}
	q := url.Values{
		"id":         {"eq." + strconv.FormatInt(id, 10)},
		"perfil_id":  {"eq." + perfil},
		"rol":        {"eq.user"},
		"borrado_en": {"is.null"},
	}
	payload := map[string]any{
		"borrado_en": time.Now().UTC().Format(time.RFC3339Nano),
	}
	var rows []dbMensajeRIA
	if err := s.client.REST(ctx, "PATCH", "ria_mensajes", q, payload, "return=representation", &rows); err != nil {
		return err
	}
	if len(rows) == 0 {
		return store.ErrNotFound
	}
	return nil
}

func (s *SupabaseStore) RestaurarMensajeRIA(ctx context.Context, perfil string, id int64, ventana time.Duration) (store.MensajeRIA, error) {
	row, err := s.obtenerMensajeRIAPorID(ctx, id)
	if err != nil {
		return store.MensajeRIA{}, err
	}
	if row.BorradoEn == nil {
		return store.MensajeRIA{}, store.ErrNotFound
	}
	if row.PerfilID != perfil || row.Rol != "user" {
		return store.MensajeRIA{}, store.ErrForbidden
	}
	if time.Since(parsearTiempoSupa(*row.BorradoEn)) > ventana {
		return store.MensajeRIA{}, store.ErrConflict
	}
	q := url.Values{
		"id":         {"eq." + strconv.FormatInt(id, 10)},
		"perfil_id":  {"eq." + perfil},
		"rol":        {"eq.user"},
		"borrado_en": {"not.is.null"},
		"select":     {"id,perfil_id,rol,cuerpo,creado_en,editado_en,borrado_en"},
	}
	payload := map[string]any{
		"borrado_en": nil,
	}
	var rows []dbMensajeRIA
	if err := s.client.REST(ctx, "PATCH", "ria_mensajes", q, payload, "return=representation", &rows); err != nil {
		return store.MensajeRIA{}, err
	}
	if len(rows) == 0 {
		return store.MensajeRIA{}, store.ErrNotFound
	}
	msg, ids := convertirMensajeRIA(&rows[0])
	if len(ids) > 0 {
		if mapa, err := s.adjuntosRIA(ctx, perfil, ids); err == nil {
			hidratarAdjuntosMensajeRIA(&msg, ids, mapa)
		}
	}
	return msg, nil
}
