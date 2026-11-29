package httpapi

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestRIAFichaCreativaYAlcance(t *testing.T) {
	ctx := context.Background()
	s := store.NewMemoryStore()
	api := NewAPI(s, nil, true)
	c, e := s.CrearCliente(ctx, "Café Álamo")
	if e != nil {
		t.Fatal(e)
	}
	_, e = s.ActualizarCliente(ctx, c.ID, map[string]any{"descripcion": "Tostaduría artesanal", "notas": "Voz cálida y directa", "redes": []string{"https://instagram.com/cafe_qa"}})
	if e != nil {
		t.Fatal(e)
	}
	a := &store.Perfil{ID: "admin", EsAdmin: true, Estado: store.EstadoAprobado}
	cam := &store.Perfil{ID: "cam", Estado: store.EstadoAprobado}
	for _, p := range []*store.Perfil{a, cam} {
		if e = s.CrearOActualizarPerfil(ctx, p); e != nil {
			t.Fatal(e)
		}
	}
	for i := 0; i < 18; i++ {
		quien := a.ID
		if i == 17 {
			quien = cam.ID
		}
		descripcion := "Preparar planos del café"
		_, e = s.CrearTarea(ctx, &store.Tarea{TipoID: 1, ClienteID: &c.ID, AsignadoA: quien, CreadoPor: a.ID, Titulo: fmt.Sprintf("Video-%02d-fin", i), Descripcion: &descripcion, Guion: "Gancho de muestra"})
		if e != nil {
			t.Fatal(e)
		}
	}
	mensaje := "Hazme un guión para CAFE ALAMO"
	ms, err := api.contextoRIA(ctx, a, mensaje)
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range []string{"Tostaduría artesanal", "Voz cálida", "cafe_qa", "Video-17-fin", "Gancho de muestra", "Preparar planos", "Grabación"} {
		if !strings.Contains(ms[1].Texto, v) {
			t.Fatalf("No aparece %q: %s", v, ms[1].Texto)
		}
	}
	if strings.Count(ms[1].Texto, "Video-") != 15 || strings.Contains(ms[1].Texto, "Video-00-fin") || !strings.Contains(ms[0].Texto, "primeros 3 segundos") {
		t.Fatalf("Contexto no acotado: %v", ms)
	}
	ms, err = api.contextoRIA(ctx, cam, mensaje)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(ms[1].Texto, "Video-17-fin") || strings.Contains(ms[1].Texto, "Video-16-fin") {
		t.Fatal("RIA mostró trabajos ajenos")
	}
	ms, err = api.contextoRIA(ctx, cam, "Hazme un guion")
	if err != nil || len(ms) != 1 || !strings.Contains(ms[0].Texto, "¿Para qué cliente?") || !strings.Contains(ms[0].Texto, c.Nombre) {
		t.Fatalf("Falta pregunta de aclaración: %v %v", ms, err)
	}
	publico, _, e := api.clientesRIA(ctx, a, mensaje, true)
	if e != nil || len(publico) != 1 || publico[0]["negocio"] == nil || publico[0]["notas"] != nil || publico[0]["trabajos_recientes"] != nil {
		t.Fatalf("El grupo debe conservar su alcance: %v %v", publico, e)
	}
}

func TestRIAClienteNombrePegado(t *testing.T) {
	clientes := []*store.Cliente{{ID: 1, Nombre: "Villa Grande"}, {ID: 2, Nombre: "El Tizón Dorado"}}
	for _, q := range []string{"Hazme un guion para villagrande", "guion para Villa Grande", "un guion de eltizondorado"} {
		if got := clientesMencionadosRIA(q, clientes); len(got) != 1 {
			t.Fatalf("%q: esperaba 1 cliente, hubo %d", q, len(got))
		}
	}
	if got := clientesMencionadosRIA("guion para la villa", clientes); len(got) != 0 {
		t.Fatalf("no debía encontrar cliente, hubo %d", len(got))
	}
}
