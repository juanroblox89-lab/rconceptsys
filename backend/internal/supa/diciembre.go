package supa

import (
	"context"
	"errors"
	"rconceptsys/backend/internal/store"
)

func errorDiciembre(err error) error {
	var fallo *Error
	if !errors.As(err, &fallo) {
		return err
	}
	switch fallo.Status {
	case 400:
		return store.ErrValidation
	case 403:
		return store.ErrForbidden
	case 404:
		return store.ErrNotFound
	case 409:
		return store.ErrConflict
	}
	return err
}

func (s *SupabaseStore) EliminarCliente(ctx context.Context, id int, nombre string) error {
	return errorDiciembre(s.client.RPC(ctx, "rc_eliminar_cliente", map[string]any{"p_id": id, "p_nombre": nombre}, nil))
}
func (s *SupabaseStore) ArchivarTarea(ctx context.Context, id int64, actor string, archivar bool) error {
	return errorDiciembre(s.client.RPC(ctx, "rc_archivar_tarea", map[string]any{"p_id": id, "p_actor": actor, "p_archivar": archivar}, nil))
}
func (s *SupabaseStore) GuardarPublicaciones(ctx context.Context, id int64, actor string, enlaces []store.Publicacion) ([]store.Publicacion, error) {
	res := []store.Publicacion{}
	err := s.client.RPC(ctx, "rc_guardar_publicaciones", map[string]any{"p_id": id, "p_actor": actor, "p_enlaces": enlaces}, &res)
	return res, errorDiciembre(err)
}
