package supa

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"rconceptsys/backend/internal/store"
)

type binarioTrabajo struct {
	Bucket  string `json:"bucket"`
	Ruta    string `json:"ruta"`
	TareaID int64  `json:"tarea_id"`
}

var parteArchivada = regexp.MustCompile(`^(archivo|parte-[0-9]{1,2})$`)

func (f binarioTrabajo) valida() bool {
	if f.Bucket == "chat" {
		return rutaPurgaChat.MatchString(f.Ruta)
	}
	p := strings.Split(f.Ruta, "/")
	return f.Bucket == store.BucketAdjuntosAsignacion && len(p) == 3 && p[0] == strconv.FormatInt(f.TareaID, 10) && idPurgaUUID.MatchString(p[1]) && parteArchivada.MatchString(p[2])
}

func (s *SupabaseStore) BorrarTrabajosArchivados(ctx context.Context, actor string, ids []int64) (bool, error) {
	var filas []binarioTrabajo
	err := s.client.RPC(ctx, "rc_borrar_trabajos_archivados", map[string]any{"p_actor": actor, "p_ids": ids}, &filas)
	if err != nil {
		var e *Error
		if errors.As(err, &e) {
			switch {
			case strings.Contains(e.Body, "no_autorizado"):
				return false, store.ErrForbidden
			case strings.Contains(e.Body, "tarea_no_encontrada"):
				return false, store.ErrNotFound
			case strings.Contains(e.Body, "trabajo_no_archivado"):
				return false, store.ErrConflict
			case strings.Contains(e.Body, "lote_invalido"):
				return false, store.ErrValidation
			}
		}
		return false, err
	}
	// El borrado SQL ya terminó. Un fallo en Storage no lo revierte: la cola conserva las rutas.
	return s.limpiarBinariosTrabajos(ctx, filas) != nil, nil
}

func (s *SupabaseStore) LimpiarStorageArchivados(ctx context.Context) error {
	var filas []binarioTrabajo
	if err := s.client.REST(ctx, http.MethodGet, "trabajos_storage_pendiente", url.Values{"order": {"creada_en.asc"}, "limit": {"100"}}, nil, "", &filas); err != nil {
		return err
	}
	return s.limpiarBinariosTrabajos(ctx, filas)
}

func (s *SupabaseStore) limpiarBinariosTrabajos(ctx context.Context, filas []binarioTrabajo) error {
	grupos := map[string][]string{}
	var fallos error
	for _, f := range filas {
		if !f.valida() {
			fallos = errors.Join(fallos, fmt.Errorf("ruta de Storage no admitida para trabajo %d", f.TareaID))
			continue
		}
		grupos[f.Bucket] = append(grupos[f.Bucket], f.Ruta)
	}
	for b, rutas := range grupos {
		for i := 0; i < len(rutas); i += 40 {
			lote := rutas[i:min(i+40, len(rutas))]
			if err := s.client.do(ctx, http.MethodDelete, s.client.baseURL+"/storage/v1/object/"+b, map[string]any{"prefixes": lote}, "", nil); err != nil {
				fallos = errors.Join(fallos, err)
				continue
			}
			// Todas las rutas coinciden con las expresiones estrictas anteriores.
			q := url.Values{"bucket": {"eq." + b}, "ruta": {"in.(" + strings.Join(lote, ",") + ")"}}
			fallos = errors.Join(fallos, s.client.REST(ctx, http.MethodDelete, "trabajos_storage_pendiente", q, nil, "", nil))
		}
	}
	return fallos
}
