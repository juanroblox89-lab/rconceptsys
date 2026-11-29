package httpapi_test

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestJuanEspecificacionesYEntregaEnlace(t *testing.T) {
	rutas, _, admin, editor, _, _ := setupF2TestEnvironment(t)
	tipo := doRequest(rutas, "POST", "/api/admin/trabajos", admin, map[string]any{"clave": "subir_video", "nombre": "Subir video"})
	if tipo.Code != 201 {
		t.Fatal(tipo.Code, tipo.Body.String())
	}
	var tt store.TipoTrabajo
	if err := json.Unmarshal(tipo.Body.Bytes(), &tt); err != nil {
		t.Fatal(err)
	}
	base := map[string]any{"tipo_id": tt.ID, "asignado_a": editor, "titulo": "Subir video de prueba", "fecha_limite": "2026-12-18", "guion": "No debería entrar"}
	if res := doRequest(rutas, "POST", "/api/admin/tareas", admin, base); res.Code != 400 || !strings.Contains(res.Body.String(), "guion_no_permitido") {
		t.Fatal(res.Code, res.Body.String())
	}
	delete(base, "guion")
	res := doRequest(rutas, "POST", "/api/admin/tareas", admin, base)
	if res.Code != 201 {
		t.Fatal(res.Code, res.Body.String())
	}
	var tarea store.Tarea
	if err := json.Unmarshal(res.Body.Bytes(), &tarea); err != nil {
		t.Fatal(err)
	}
	ruta := fmt.Sprintf("/api/tareas/%d/hecha", tarea.ID)
	res = doRequest(rutas, "POST", ruta, editor, map[string]any{})
	if res.Code != 400 || !strings.Contains(res.Body.String(), "Pega el enlace") {
		t.Fatal(res.Code, res.Body.String())
	}
	enlace := "https://www.tiktok.com/@qa/video/1234"
	res = doRequest(rutas, "POST", ruta, editor, map[string]any{"publicaciones": []string{enlace}})
	if res.Code != 200 {
		t.Fatal(res.Code, res.Body.String())
	}
	tarea = store.Tarea{}
	if err := json.Unmarshal(res.Body.Bytes(), &tarea); err != nil {
		t.Fatal(err)
	}
	if tarea.Estado != store.EstadoTareaHecha || tarea.EnlaceMedios != nil || len(tarea.Publicaciones) != 1 || tarea.Publicaciones[0].URL != enlace || !strings.EqualFold(tarea.Publicaciones[0].Red, "TikTok") {
		t.Fatalf("entrega inesperada: %+v", tarea)
	}
}
