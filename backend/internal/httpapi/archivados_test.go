package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestJuanArchivadosHTTP(t *testing.T) {
	ctx := context.Background()
	m := store.NewMemoryStore()
	for _, p := range []store.Perfil{
		{ID: "admin-qa", Correo: "admin@example.test", Estado: store.EstadoAprobado, EsAdmin: true},
		{ID: "miembro-qa", Correo: "miembro@example.test", Estado: store.EstadoAprobado},
		{ID: "suspendido-qa", Correo: "suspendido@example.test", Estado: store.EstadoSuspendido, EsAdmin: true},
	} {
		if err := m.CrearOActualizarPerfil(ctx, &p); err != nil {
			t.Fatal(err)
		}
	}
	crear := func(archivada bool) int64 {
		t.Helper()
		v, err := m.CrearTarea(ctx, &store.Tarea{Titulo: "Trabajo sintético", TipoID: 2, CreadoPor: "admin-qa", AsignadoA: "miembro-qa", Estado: store.EstadoTareaHecha})
		if err != nil {
			t.Fatal(err)
		}
		if archivada {
			if err := m.ArchivarTarea(ctx, v.ID, "admin-qa", true); err != nil {
				t.Fatal(err)
			}
		}
		return v.ID
	}
	archivo, activa := crear(true), crear(false)
	router := NewAPI(m, NewDemoAuthVerifier(m, nil), true).Routes()
	post := func(actor, ids, confirmacion string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/admin/tareas/archivadas/borrar", strings.NewReader(fmt.Sprintf(`{"ids":%s,"confirmacion":%q}`, ids, confirmacion)))
		r.Header.Set("Content-Type", "application/json")
		if actor != "" {
			r.Header.Set("X-Demo-User", actor)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	lote := func(ids ...int64) string {
		b, _ := json.Marshal(ids)
		return string(b)
	}
	for _, tc := range []struct {
		nombre, actor, ids, confirmacion string
		status                           int
	}{
		{"anónimo", "", lote(archivo), "ELIMINAR", 401},
		{"asignado no admin", "miembro-qa", lote(archivo), "ELIMINAR", 403},
		{"admin suspendido", "suspendido-qa", lote(archivo), "ELIMINAR", 403},
		{"sin confirmación", "admin-qa", lote(archivo), "", 400},
		{"cantidad incorrecta", "admin-qa", lote(archivo), "2", 400},
		{"duplicado", "admin-qa", lote(archivo, archivo), "2", 400},
		{"no archivada", "admin-qa", lote(activa), "ELIMINAR", 409},
		{"mixto con activa al final", "admin-qa", lote(archivo, activa), "ELIMINAR", 409},
		{"mixto con inexistente al final", "admin-qa", lote(archivo, 9999), "2", 404},
	} {
		t.Run(tc.nombre, func(t *testing.T) {
			w := post(tc.actor, tc.ids, tc.confirmacion)
			if w.Code != tc.status {
				t.Errorf("HTTP = %d, esperado %d: %s", w.Code, tc.status, w.Body)
			}
			for _, id := range []int64{archivo, activa} {
				if _, err := m.ObtenerTareaPorID(ctx, id); err != nil {
					t.Errorf("trabajo %d no se conservó: %v", id, err)
				}
			}
		})
	}
	t.Run("admin confirma lote archivado por cantidad", func(t *testing.T) {
		otro := crear(true)
		w := post("admin-qa", lote(archivo, otro), "2")
		var resp struct {
			Eliminados int   `json:"eliminados"`
			Pendiente  *bool `json:"storage_pendiente"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &resp); w.Code != 200 || err != nil || resp.Eliminados != 2 || resp.Pendiente == nil || *resp.Pendiente {
			t.Fatalf("respuesta de borrado = %d %s (parseo: %v)", w.Code, w.Body, err)
		}
		for _, id := range []int64{archivo, otro} {
			if _, err := m.ObtenerTareaPorID(ctx, id); !errors.Is(err, store.ErrNotFound) {
				t.Errorf("trabajo %d sigue visible: %v", id, err)
			}
		}
		if _, err := m.ObtenerTareaPorID(ctx, activa); err != nil {
			t.Errorf("borraron el trabajo de control: %v", err)
		}
	})
}
