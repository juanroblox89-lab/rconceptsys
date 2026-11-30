package supa

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestSupabaseRIAAdjuntosHistorialYEdicion(t *testing.T) {
	var (
		subidoPath        string
		subidoContentType string
		guardadoCuerpo    string
		parchadoEstado    bool
	)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && strings.HasPrefix(r.URL.Path, "/storage/v1/object/chat/"):
			subidoPath = strings.TrimPrefix(r.URL.Path, "/storage/v1/object/chat/")
			subidoContentType = r.Header.Get("Content-Type")
			w.WriteHeader(200)
		case r.Method == http.MethodPost && r.URL.Path == "/rest/v1/chat_adjuntos":
			_ = json.NewEncoder(w).Encode([]map[string]any{{
				"id":           77,
				"autor_id":     "u-1",
				"tipo":         "archivo",
				"nombre":       "guion.md",
				"mime":         "text/markdown",
				"tamano":       15,
				"storage_path": subidoPath,
				"url_externa":  store.MarcaRIABorrador,
				"creado_en":    "2026-11-30T12:00:00Z",
			}})
		case r.Method == http.MethodGet && r.URL.Path == "/rest/v1/chat_adjuntos":
			marca := store.MarcaRIABorrador
			if parchadoEstado {
				marca = store.MarcaRIAMensaje
			}
			_ = json.NewEncoder(w).Encode([]map[string]any{{
				"id":           77,
				"autor_id":     "u-1",
				"tipo":         "archivo",
				"nombre":       "guion.md",
				"mime":         "text/markdown",
				"tamano":       15,
				"storage_path": "ria/u-1/abc-guion.md",
				"url_externa":  marca,
				"creado_en":    "2026-11-30T12:00:00Z",
			}})
		case r.Method == http.MethodPost && r.URL.Path == "/rest/v1/ria_mensajes":
			var rows []map[string]string
			_ = json.NewDecoder(r.Body).Decode(&rows)
			guardadoCuerpo = rows[0]["cuerpo"]
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{"id": 10, "rol": "user", "cuerpo": guardadoCuerpo, "creado_en": "2026-11-30T12:00:01Z"},
				{"id": 11, "rol": "assistant", "cuerpo": "Resumen listo", "creado_en": "2026-11-30T12:00:02Z"},
			})
		case r.Method == http.MethodPatch && r.URL.Path == "/rest/v1/chat_adjuntos":
			parchadoEstado = true
			w.WriteHeader(204)
		case r.Method == http.MethodGet && r.URL.Path == "/rest/v1/ria_mensajes":
			if r.URL.Query().Get("id") == "eq.10" {
				_ = json.NewEncoder(w).Encode([]map[string]any{{
					"id": 10, "perfil_id": "u-1", "rol": "user", "cuerpo": guardadoCuerpo, "creado_en": "2026-11-30T12:00:01Z",
				}})
				return
			}
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{"id": 11, "rol": "assistant", "cuerpo": "Resumen listo", "creado_en": "2026-11-30T12:00:02Z"},
				{"id": 10, "rol": "user", "cuerpo": guardadoCuerpo, "creado_en": "2026-11-30T12:00:01Z"},
			})
		case r.Method == http.MethodPatch && r.URL.Path == "/rest/v1/ria_mensajes":
			var payload map[string]any
			_ = json.NewDecoder(r.Body).Decode(&payload)
			guardadoCuerpo = payload["cuerpo"].(string)
			_ = json.NewEncoder(w).Encode([]map[string]any{{
				"id": 10, "perfil_id": "u-1", "rol": "user", "cuerpo": guardadoCuerpo, "creado_en": "2026-11-30T12:00:01Z", "editado_en": "2026-11-30T12:01:00Z",
			}})
		default:
			t.Fatalf("petición inesperada: %s %s?%s", r.Method, r.URL.Path, r.URL.RawQuery)
		}
	}))
	defer srv.Close()

	st := NewSupabaseStore(New(srv.URL, "service-key", "anon-key"))
	ctx := context.Background()

	adj, err := st.GuardarAdjuntoRIA(ctx, "u-1", store.AdjuntoArchivo, "guion.md", "text/markdown", "text/plain", 15, []byte("# Hola\nMundo"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(subidoPath, "ria/u-1/") || subidoContentType != "text/plain" || !adj.EsDeRIA() {
		t.Fatalf("subida RIA inesperada: path=%q ct=%q adj=%+v", subidoPath, subidoContentType, adj)
	}

	resp, err := st.GuardarConversacionRIA(ctx, "u-1", "", "Resumen listo", adj.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !parchadoEstado || len(resp.AdjuntosPregunta) != 1 || resp.AdjuntosPregunta[0].ID != 77 {
		t.Fatalf("respuesta GuardarConversacionRIA inesperada: %+v", resp)
	}

	hist, err := st.HistorialRIA(ctx, "u-1", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(hist) != 2 || hist[0].Cuerpo != "" || len(hist[0].Adjuntos) != 1 || hist[0].Adjuntos[0].Nombre != "guion.md" {
		t.Fatalf("historial hidratado inesperado: %+v", hist)
	}

	editado, err := st.EditarMensajeRIA(ctx, "u-1", 10, "Nuevo texto")
	if err != nil {
		t.Fatal(err)
	}
	if editado.Cuerpo != "Nuevo texto" || len(editado.Adjuntos) != 1 || !strings.Contains(guardadoCuerpo, "[77]") {
		t.Fatalf("edición perdió adjuntos: %+v (%q)", editado, guardadoCuerpo)
	}
}
