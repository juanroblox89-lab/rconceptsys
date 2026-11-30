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
		if !strings.Contains(ms[2].Texto, v) {
			t.Fatalf("No aparece %q: %s", v, ms[1].Texto)
		}
	}
	if strings.Count(ms[2].Texto, "Video-") != 15 || strings.Contains(ms[2].Texto, "Video-00-fin") || !strings.Contains(ms[0].Texto, "Toma N") {
		t.Fatalf("Contexto no acotado: %v", ms)
	}
	ms, err = api.contextoRIA(ctx, cam, mensaje)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(ms[2].Texto, "Video-17-fin") || strings.Contains(ms[2].Texto, "Video-16-fin") {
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
	// Una palabra distintiva que solo tiene un cliente basta ("la villa" = Villa Grande).
	if got := clientesMencionadosRIA("guion para la villa", clientes); len(got) != 1 {
		t.Fatalf("debía encontrar Villa Grande, hubo %d", len(got))
	}
	if got := clientesMencionadosRIA("guion para un cliente nuevo", clientes); len(got) != 0 {
		t.Fatalf("no debía encontrar cliente, hubo %d", len(got))
	}
}

func TestRIAClientePorPalabraDistintiva(t *testing.T) {
	var cs []*store.Cliente
	for i, n := range []string{"El Tizón Dorado", "Óptimo Restaurante", "soBran Caminos", "La Sixtina", "Villa Grande", "Casa Grande"} {
		cs = append(cs, &store.Cliente{ID: i + 1, Nombre: n})
	}
	casos := map[string]string{
		"hazme un guion corto pa los del tizon, algo chevere": "El Tizón Dorado",
		"guion para optimo":                                   "Óptimo Restaurante",
		"un reel de sobran":                                   "soBran Caminos",
	}
	for q, quiere := range casos {
		got := clientesMencionadosRIA(q, cs)
		if len(got) != 1 || got[0].Nombre != quiere {
			t.Fatalf("%q: quería %s, salió %v", q, quiere, got)
		}
	}
	// "grande" lo tienen dos clientes: no adivina.
	if got := clientesMencionadosRIA("guion para los de grande", cs); len(got) != 0 {
		t.Fatalf("adivinó con palabra ambigua: %v", got)
	}
}

func TestRIACancelarTarea(t *testing.T) {
	ctx := context.Background()
	s := store.NewMemoryStore()
	api := NewAPI(s, nil, true)
	adm := &store.Perfil{ID: "adm", Nombre: "Juan", EsAdmin: true, Estado: store.EstadoAprobado}
	if e := s.CrearOActualizarPerfil(ctx, adm); e != nil {
		t.Fatal(e)
	}
	tarea, e := s.CrearTarea(ctx, &store.Tarea{TipoID: 1, AsignadoA: adm.ID, CreadoPor: adm.ID, Titulo: "Revisar luces del set"})
	if e != nil {
		t.Fatal(e)
	}
	prop, e := api.prepararCancelarRIA(ctx, adm, []byte(`{"tarea":"Revisar luces del set"}`))
	if e != nil || !strings.Contains(prop.Resumen, "Cancelar tarea") {
		t.Fatalf("preparar: %v %+v", e, prop)
	}
	if _, e = api.ejecutarCancelarRIA(ctx, adm, cancelarTareaRIA{tarea.ID}); e != nil {
		t.Fatal(e)
	}
	t2, _ := s.ObtenerTareaPorID(ctx, tarea.ID)
	if t2.Estado != store.EstadoTareaCancelada {
		t.Fatalf("estado %s", t2.Estado)
	}
	if _, e = api.prepararCancelarRIA(ctx, adm, []byte(`{"tarea":"Revisar luces del set"}`)); e == nil {
		t.Fatal("dejó cancelar dos veces")
	}
}
