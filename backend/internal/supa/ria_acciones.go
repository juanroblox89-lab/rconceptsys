package supa

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"time"

	"rconceptsys/backend/internal/store"
)

func (s *SupabaseStore) CrearAccionRIA(ctx context.Context, x store.AccionRIA) error {
	x.Estado = store.RIAPendiente
	return s.client.REST(ctx, "POST", "ria_acciones", nil, x, "return=minimal", nil)
}

func (s *SupabaseStore) ListarAccionesRIA(ctx context.Context, perfil string) ([]store.AccionRIA, error) {
	q := url.Values{"perfil_id": {"eq." + perfil}, "vence_en": {"gt." + time.Now().UTC().Format(time.RFC3339Nano)}, "order": {"vence_en.desc"}, "limit": {"20"}, "select": {"id,resumen,estado,vence_en,resultado"}}
	filas := []store.AccionRIA{}
	err := s.client.REST(ctx, "GET", "ria_acciones", q, nil, "", &filas)
	return filas, err
}

func (s *SupabaseStore) ObtenerAccionRIA(ctx context.Context, perfil, id string) (store.AccionRIA, error) {
	q := url.Values{"perfil_id": {"eq." + perfil}, "id": {"eq." + id}, "limit": {"1"}}
	var filas []store.AccionRIA
	if err := s.client.REST(ctx, "GET", "ria_acciones", q, nil, "", &filas); err != nil {
		return store.AccionRIA{}, err
	}
	if len(filas) == 0 {
		return store.AccionRIA{}, store.ErrNotFound
	}
	return filas[0], nil
}

func (s *SupabaseStore) CambiarAccionRIA(ctx context.Context, perfil, id, desde, hasta string, resultado *store.ResultadoAccionRIA) (bool, error) {
	var cambiado bool
	err := s.client.REST(ctx, "POST", "rpc/rc_transicion_ria_accion", nil, map[string]any{"p_perfil": perfil, "p_id": id, "p_desde": desde, "p_hasta": hasta, "p_resultado": resultado}, "", &cambiado)
	return cambiado, err
}

func (s *SupabaseStore) AnotarClienteRIA(ctx context.Context, perfil string, id int, nota string) error {
	return mapearErrorNotaRIA(s.client.REST(ctx, "POST", "rpc/rc_anotar_cliente_ria", nil, map[string]any{"p_actor": perfil, "p_id": id, "p_nota": nota}, "", nil))
}

func (s *SupabaseStore) ComentarTarea(ctx context.Context, perfil string, id int64, nota string) error {
	return mapearErrorNotaRIA(s.client.REST(ctx, "POST", "rpc/rc_comentar_tarea", nil, map[string]any{"p_actor": perfil, "p_id": id, "p_nota": nota}, "", nil))
}

func mapearErrorNotaRIA(err error) error {
	var e *Error
	if errors.As(err, &e) {
		switch {
		case strings.Contains(e.Body, "notas_llenas"):
			return store.ErrNotasClienteLlenas
		case strings.Contains(e.Body, "cliente_no_encontrado"), strings.Contains(e.Body, "tarea_no_encontrada"):
			return store.ErrNotFound
		case strings.Contains(e.Body, "nota_invalida"):
			return store.ErrValidation
		case strings.Contains(e.Body, "no_autorizado"):
			return store.ErrForbidden
		}
	}
	return err
}
