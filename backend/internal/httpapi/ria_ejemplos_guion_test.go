package httpapi

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestJuanRIAGuionesEjemploYPrioridad(t *testing.T) {
	ctx := context.Background()
	m := store.NewMemoryStore()
	admin := &store.Perfil{ID: "admin-qa", Estado: store.EstadoAprobado, EsAdmin: true}
	otro := &store.Perfil{ID: "otro-qa", Estado: store.EstadoAprobado}
	for _, p := range []*store.Perfil{admin, otro} {
		if err := m.CrearOActualizarPerfil(ctx, p); err != nil {
			t.Fatal(err)
		}
	}
	tarea, err := m.CrearTarea(ctx, &store.Tarea{TipoID: 2, AsignadoA: admin.ID, CreadoPor: admin.ID, Titulo: "Prueba", Guion: "APERTURA_PREVIA_VERIFICADA"})
	if err != nil {
		t.Fatal(err)
	}
	a := NewAPI(m, nil, true)
	pedido := fmt.Sprintf("Redacta el guion de la tarea #%d", tarea.ID)
	for _, p := range []*store.Perfil{admin, otro} {
		mensajes, err := a.contextoRIA(ctx, p, pedido)
		if err != nil || len(mensajes) < 4 {
			t.Fatalf("prompt: %v %v", mensajes, err)
		}
		if !strings.Contains(mensajes[0].Texto, "Toma N (0:00–0:04) · Plano: … · Voz: … · Texto en pantalla: …") || !strings.Contains(mensajes[0].Texto, "no reproduzcas") {
			t.Fatal("formato o protección ausente")
		}
		if !strings.Contains(mensajes[1].Texto, "tizon-dorado-parrilla.txt") || !strings.Contains(mensajes[1].Texto, "kantel-carta.txt") {
			t.Fatal("no se aplicaron los ejemplos")
		}
		if strings.Contains(mensajes[2].Texto, "guion_previo_tarea") != p.EsAdmin || strings.Contains(mensajes[2].Texto, "APERTURA_PREVIA_VERIFICADA") != p.EsAdmin {
			t.Fatal("modelo no respeta permisos")
		}
	}
}
