package supa

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestTareasPendientesRecordatoriosConsultaYAgrupa(t *testing.T) {
	c := New("https://supabase.example.test", "demo", "demo")
	llamadas := 0
	c.http.Transport = transporteAdjunto(func(r *http.Request) (*http.Response, error) {
		llamadas++
		q := r.URL.Query()
		if r.Method != http.MethodGet || r.URL.Path != "/rest/v1/tareas" {
			t.Fatalf("ruta inesperada: %s %s", r.Method, r.URL)
		}
		if q.Get("estado") != "in.(pendiente,rechazada)" ||
			q.Get("asignado_a") != "not.is.null" ||
			q.Get("archivado_en") != "is.null" ||
			q.Get("archivado_asignado_en") != "is.null" ||
			q.Get("asignado.estado") != "eq.aprobado" {
			t.Fatalf("filtros inesperados: %s", r.URL.RawQuery)
		}
		body := `[
			{"id":10,"titulo":"Reel A","asignado_a":"u1","estado":"pendiente","fecha_limite":"2026-11-29","hora_limite":"17:00:00","entrega_limite_en":"2026-11-29T22:00:00Z","clientes":{"id":1,"nombre":"Luz"}},
			{"id":11,"titulo":"Reel B","asignado_a":"u1","estado":"rechazada","fecha_limite":"2026-11-30","hora_limite":"18:00:00"},
			{"id":12,"titulo":"Foto C","asignado_a":"u2","estado":"pendiente"}
		]`
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}, nil
	})

	agrupadas, err := NewSupabaseStore(c).TareasPendientesRecordatorios(context.Background())
	if err != nil {
		t.Fatalf("TareasPendientesRecordatorios: %v", err)
	}
	if llamadas != 1 || len(agrupadas) != 2 || len(agrupadas["u1"]) != 2 || len(agrupadas["u2"]) != 1 {
		t.Fatalf("resultado inesperado (llamadas=%d): %+v", llamadas, agrupadas)
	}
	if agrupadas["u1"][0].Cliente == nil || agrupadas["u1"][0].Cliente.Nombre != "Luz" {
		t.Fatalf("cliente no hidratado: %+v", agrupadas["u1"][0])
	}
}

func TestConfigRecordatoriosSupabaseLeerDefectoYGuardar(t *testing.T) {
	c := New("https://supabase.example.test", "demo", "demo")
	c.http.Transport = transporteAdjunto(func(r *http.Request) (*http.Response, error) {
		if r.Method == http.MethodGet && r.URL.Path == "/rest/v1/recordatorios_configuracion" {
			return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`[]`))}, nil
		}
		if r.Method == http.MethodPost && r.URL.Path == "/rest/v1/recordatorios_configuracion" {
			var payload map[string]any
			if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
				t.Fatalf("decode: %v", err)
			}
			if payload["id"] != float64(1) || payload["activo"] != false || payload["intervalo_normal_min"] != float64(45) || payload["actualizado_por"] != "admin-1" {
				t.Fatalf("payload inesperado: %+v", payload)
			}
			body := `[{"activo":false,"intervalo_normal_min":45,"umbral_urgente_min":90,"intervalo_urgente_min":10,"silencio_desde":"21:30","silencio_hasta":"06:30"}]`
			return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}, nil
		}
		t.Fatalf("petición inesperada: %s %s", r.Method, r.URL)
		return nil, nil
	})

	s := NewSupabaseStore(c)
	def, err := s.ObtenerConfigRecordatorios(context.Background())
	if err != nil || !def.Activo || def.IntervaloNormalMin != 60 || def.UmbralUrgenteMin != 120 || def.IntervaloUrgenteMin != 15 {
		t.Fatalf("defecto inesperado: %+v, %v", def, err)
	}

	guardada, err := s.GuardarConfigRecordatorios(context.Background(), "admin-1", store.ConfigRecordatorios{
		Activo:              false,
		IntervaloNormalMin:  45,
		UmbralUrgenteMin:    90,
		IntervaloUrgenteMin: 10,
		SilencioDesde:       "21:30",
		SilencioHasta:       "06:30",
	})
	if err != nil || guardada.Activo || guardada.IntervaloNormalMin != 45 || guardada.SilencioDesde != "21:30" {
		t.Fatalf("guardada inesperada: %+v, %v", guardada, err)
	}
}
