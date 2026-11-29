package httpapi_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"rconceptsys/backend/internal/store"
)

func TestDiciembreClienteArchivoPublicaciones(t *testing.T) {
	rutas, s, admin, editor, cam, _ := setupF2TestEnvironment(t)
	ctx := context.Background()
	c, err := s.CrearCliente(ctx, "Luz de Prueba")
	if err != nil {
		t.Fatal(err)
	}
	tarea, err := s.CrearTarea(ctx, &store.Tarea{TipoID: 2, ClienteID: &c.ID, Titulo: "Video de prueba", AsignadoA: editor, CreadoPor: admin})
	if err != nil {
		t.Fatal(err)
	}
	cliente := fmt.Sprintf("/api/admin/clientes/%d", c.ID)
	base := fmt.Sprintf("/api/tareas/%d", tarea.ID)
	nombre := map[string]string{"nombre": c.Nombre}
	check := func(m, path, actor string, b any, code int, contiene string) {
		t.Helper()
		r := doRequest(rutas, m, path, actor, b)
		if r.Code != code || !strings.Contains(r.Body.String(), contiene) {
			t.Fatalf("%s %s para %s: %d %s", m, path, actor, r.Code, r.Body)
		}
	}
	check("DELETE", cliente, editor, nombre, 403, "")
	check("DELETE", cliente, admin, map[string]string{"nombre": "equivocado"}, 400, "confirmacion_invalida")
	check("DELETE", cliente, admin, nombre, 409, "cliente_con_trabajos")
	check("PATCH", base+"/archivo", admin, map[string]bool{"archivar": true}, 409, "")
	check("POST", base+"/hecha", editor, map[string]any{"metodo_entrega": "whatsapp", "publicaciones": []string{"javascript:alert(1)"}}, 400, "enlaces_invalidos")
	check("POST", base+"/hecha", editor, map[string]any{"metodo_entrega": "whatsapp", "publicaciones": []string{"https://youtu.be/demo"}}, 200, "YouTube")
	check("PUT", base+"/publicaciones", cam, map[string]any{"enlaces": []string{"https://tiktok.com/@demo"}}, 404, "")
	check("PUT", base+"/publicaciones", admin, map[string]any{"enlaces": []string{"https://www.instagram.com/reel/demo", "https://tiktok.com.fake.invalid/p"}}, 200, "Instagram")
	check("GET", fmt.Sprintf("/api/clientes/%d", c.ID), editor, nil, 200, "Instagram")
	check("PATCH", base+"/archivo", editor, map[string]bool{"archivar": true}, 200, "")
	check("GET", "/api/tareas", editor, nil, 200, "[]")
	check("GET", "/api/tareas?archivadas=1", editor, nil, 200, "Video de prueba")
	check("GET", "/api/admin/tareas", admin, nil, 200, "Video de prueba")
	check("PATCH", base+"/archivo", admin, map[string]bool{"archivar": true}, 200, "")
	check("GET", "/api/admin/asignaciones?archivadas=1", admin, nil, 200, "Video de prueba")
	check("GET", "/api/admin/tareas", admin, nil, 200, `"tareas":[]`)
	check("PATCH", base+"/archivo", editor, map[string]bool{"archivar": false}, 200, "")
	check("GET", "/api/tareas", editor, nil, 200, "Video de prueba")
	check("DELETE", cliente, admin, nombre, 200, "eliminado")
	check("GET", fmt.Sprintf("/api/clientes/%d", c.ID), admin, nil, 404, "")
	check("GET", base+"/detalle", editor, nil, 200, "Luz de Prueba")
}

func TestPlazoBogotaYVencimientoMismoDia(t *testing.T) {
	rutas, s, admin, editor, _, _ := setupF2TestEnvironment(t)
	crear := func(h string) *store.Tarea {
		t.Helper()
		datos := map[string]any{"titulo": "Video con plazo", "tipo_id": 2, "asignado_a": editor, "fecha_limite": "2099-12-01"}
		if h != "" {
			datos["hora_limite"] = h
		}
		r := doRequest(rutas, "POST", "/api/admin/tareas", admin, datos)
		if r.Code != 201 {
			t.Fatalf("%d %s", r.Code, r.Body)
		}
		tareas, e := s.ListarTareas(context.Background(), store.FiltroTareas{})
		if e != nil {
			t.Fatal(e)
		}
		return tareas[0]
	}
	a, b := crear(""), crear("10:30")
	if a.HoraLimite != "18:00" || b.PlazoEntrega().UTC().Format(time.RFC3339) != "2099-12-01T15:30:00Z" {
		t.Fatalf("Plazos inesperados: %v %v", a.PlazoEntrega(), b.PlazoEntrega())
	}
	para := *b.PlazoEntrega()
	vencidas, e := s.TareasVencidas(context.Background(), para)
	if e != nil || len(vencidas) != 0 {
		t.Fatalf("No vence al segundo exacto: %v %v", vencidas, e)
	}
	vencidas, e = s.TareasVencidas(context.Background(), para.Add(time.Second))
	if e != nil || len(vencidas) != 1 || vencidas[0].ID != b.ID {
		t.Fatalf("Debe vencer el mismo día: %v %v", vencidas, e)
	}
}
