package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"
	"time"
)

func TestJuanArchivadosMemoriaLoteYDependencias(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryStore()
	m.perfiles["admin-qa"] = &Perfil{Estado: EstadoAprobado, EsAdmin: true}
	m.perfiles["miembro-qa"] = &Perfil{Estado: EstadoAprobado}
	ahora := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	adjuntos := map[int64]string{}
	m.adjuntosAsignacion = map[string]*AdjuntoAsignacion{}
	m.objetosAsignacion = map[string][]byte{}
	ns := m.notificacionesLocked()
	m.riaLocked().acciones = map[string]AccionRIA{}
	m.asignacionesVistas["admin-qa"] = map[int64]time.Time{}

	// El prefijo 10/ prueba que borrar 1 no borra datos de otra tarea.
	for _, id := range []int64{1, 2, 10} {
		tarea := &Tarea{ID: id, Publicaciones: []Publicacion{{URL: "https://publicacion.example.test/video"}}}
		if id != 2 {
			tarea.ArchivadoEn = &ahora
		}
		m.tareas[id] = tarea
		m.historialTareas[id] = []*TareaHistorialItem{{TareaID: id}}
		m.entregasTareas[id] = []*EntregaTarea{{TareaID: id}}
		m.asignacionesVistas["admin-qa"][id] = ahora
		adj := fmt.Sprintf("00000000-0000-4000-8000-%012d", id)
		adjuntos[id] = adj
		ruta := fmt.Sprintf("%d/%s/archivo", id, adj)
		m.adjuntosAsignacion[adj] = &AdjuntoAsignacion{ID: adj, TareaID: id, Ruta: ruta}
		m.objetosAsignacion[ruta] = []byte("QA binario")
		m.objetosAsignacion[fmt.Sprintf("%d/%s/parte-0", id, adj)] = []byte("QA parte")
		url := fmt.Sprintf("/trabajos/%d?desde=tareas", id)
		ns.avisos = append(ns.avisos, Notificacion{ID: id, URL: url})
		ns.entregas[[2]int64{id, 1}] = true
		ns.eventos[[2]string{"miembro-qa", fmt.Sprintf("tarea:%d:creada", id)}] = true
		m.ria.acciones[fmt.Sprintf("args-%d", id)] = AccionRIA{Herramienta: "actualizar_tarea", Args: json.RawMessage(fmt.Sprintf(`{"id":%d}`, id))}
		m.ria.acciones[fmt.Sprintf("enlace-%d", id)] = AccionRIA{Herramienta: "crear_tarea", Resultado: &ResultadoAccionRIA{Enlace: url}}
	}
	m.ria.acciones["cliente"] = AccionRIA{Herramienta: "anotar_cliente", Args: json.RawMessage(`{"id":1}`)}
	m.mensajes = []*ChatMensaje{{ID: 90, Cuerpo: "Chat general: https://local.example.test/trabajos/1"}}
	m.adjuntos[91] = &ChatAdjunto{ID: 91, MensajeID: &m.mensajes[0].ID}
	m.archivosAdjuntos[91] = []byte("QA chat general")

	comprobar := func(t *testing.T, id int64, queda bool) {
		t.Helper()
		adj := adjuntos[id]
		_, tieneTarea := m.tareas[id]
		_, tieneHistorial := m.historialTareas[id]
		_, tieneEntregas := m.entregasTareas[id]
		_, tieneVista := m.asignacionesVistas["admin-qa"][id]
		_, tieneAdj := m.adjuntosAsignacion[adj]
		_, tieneBin := m.objetosAsignacion[fmt.Sprintf("%d/%s/archivo", id, adj)]
		_, tieneParte := m.objetosAsignacion[fmt.Sprintf("%d/%s/parte-0", id, adj)]
		_, tieneAvisoEntrega := ns.entregas[[2]int64{id, 1}]
		_, tieneEvento := ns.eventos[[2]string{"miembro-qa", fmt.Sprintf("tarea:%d:creada", id)}]
		_, tieneRIAArgs := m.ria.acciones[fmt.Sprintf("args-%d", id)]
		_, tieneRIAEnlace := m.ria.acciones[fmt.Sprintf("enlace-%d", id)]
		tieneAviso := false
		for _, aviso := range ns.avisos {
			tieneAviso = tieneAviso || aviso.ID == id
		}
		for nombre, existe := range map[string]bool{
			"tarea": tieneTarea, "publicación embebida": tieneTarea && len(m.tareas[id].Publicaciones) == 1,
			"historial": tieneHistorial, "entregas": tieneEntregas, "vista": tieneVista, "adjunto": tieneAdj,
			"binario": tieneBin, "parte": tieneParte, "aviso": tieneAviso, "entrega del aviso": tieneAvisoEntrega,
			"evento": tieneEvento, "RIA por args": tieneRIAArgs, "RIA por resultado": tieneRIAEnlace,
		} {
			if existe != queda {
				t.Errorf("tarea %d, %s presente = %t, esperado %t", id, nombre, existe, queda)
			}
		}
	}
	for _, tc := range []struct {
		nombre, actor string
		ids           []int64
		err           error
	}{
		{"miembro", "miembro-qa", []int64{1, 10}, ErrForbidden},
		{"activa al final", "admin-qa", []int64{1, 10, 2}, ErrConflict},
		{"inexistente al final", "admin-qa", []int64{1, 10, 999}, ErrNotFound},
	} {
		t.Run(tc.nombre, func(t *testing.T) {
			if pendiente, err := m.BorrarTrabajosArchivados(ctx, tc.actor, tc.ids); pendiente || !errors.Is(err, tc.err) {
				t.Errorf("pendiente, error = %t, %v; esperaba false, %v", pendiente, err, tc.err)
			}
			for _, id := range []int64{1, 2, 10} {
				comprobar(t, id, true)
			}
		})
	}
	for _, id := range []int64{1, 10} {
		if pendiente, err := m.BorrarTrabajosArchivados(ctx, "admin-qa", []int64{id}); pendiente || err != nil {
			t.Fatalf("borrado de %d: pendiente=%t, error=%v", id, pendiente, err)
		}
		comprobar(t, id, false)
		comprobar(t, 2, true)
		if id == 1 {
			comprobar(t, 10, true)
		}
	}
	if _, ok := m.ria.acciones["cliente"]; !ok {
		t.Error("se borró una acción RIA de cliente por coincidencia numérica")
	}
	if len(m.mensajes) != 1 || m.mensajes[0].ID != 90 || m.adjuntos[91] == nil || string(m.archivosAdjuntos[91]) != "QA chat general" {
		t.Error("se borró chat general por una referencia textual a la tarea")
	}
}

func TestJuanArchivadosMemoriaReasignacion(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryStore()
	m.perfiles["admin-qa"] = &Perfil{Estado: EstadoAprobado, EsAdmin: true}
	archivada := time.Now()
	m.tareas[1] = &Tarea{ID: 1, ArchivadoEn: &archivada}
	m.tareas[10] = &Tarea{ID: 10, ArchivadoEn: &archivada}
	// El productor nuevo agrega tarea=<id>. Un aviso antiguo sin esa relación
	// no se puede vincular de forma fiable aunque tenga el mismo contenido.
	for _, id := range []int64{1, 10} {
		n := Notificacion{PerfilID: "miembro-qa", Tipo: "tarea-cancelada", URL: fmt.Sprintf("/tareas?tarea=%d", id), Cuerpo: "Trabajo sintético"}
		if err := m.EncolarNotificacion(ctx, n, fmt.Sprintf("reasignacion:%d:123", id), 0); err != nil {
			t.Fatal(err)
		}
	}
	if err := m.EncolarNotificacion(ctx, Notificacion{PerfilID: "miembro-qa", Tipo: "tarea-cancelada", URL: "/tareas", Cuerpo: "Trabajo sintético"}, "reasignacion:1:122", 0); err != nil {
		t.Fatal(err)
	}
	if err := m.RegistrarNotificacionEntregada(ctx, 1, 99); err != nil {
		t.Fatal(err)
	}
	if _, err := m.BorrarTrabajosArchivados(ctx, "admin-qa", []int64{1}); err != nil {
		t.Fatal(err)
	}
	avisos, _, err := m.BandejaNotificaciones(ctx, "miembro-qa")
	urls := map[string]int{}
	for _, aviso := range avisos {
		urls[aviso.URL]++
	}
	if err != nil || len(avisos) != 2 || urls["/tareas?tarea=10"] != 1 || urls["/tareas"] != 1 {
		t.Errorf("deben quedar el aviso de la otra tarea y el legacy no vinculable; quedaron %v (error %v)", urls, err)
	}
	if entregada, err := m.NotificacionEntregada(ctx, 1, 99); err != nil || entregada {
		t.Errorf("quedó la entrega del aviso de la tarea borrada: entregada=%t, error=%v", entregada, err)
	}
}

func TestJuanArchivadosMemoriaContabilidadHistorica(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryStore()
	m.perfiles["admin-qa"] = &Perfil{Estado: EstadoAprobado, EsAdmin: true}
	archivada := time.Date(2026, 1, 15, 0, 0, 0, 0, time.UTC)
	facturaID, importe := int64(7), int64(75000)
	m.tareas[1] = &Tarea{ID: 1, Estado: EstadoTareaAceptada, ArchivadoEn: &archivada, FacturaID: &facturaID, PrecioCongelado: &importe}
	m.facturas[facturaID] = &Factura{ID: facturaID, PerfilID: "miembro-qa", Estado: EstadoFacturaPagada}
	m.cortes[5] = &Corte{ID: 5, Estado: "cerrado", Total: importe, Lineas: []*LineaCorte{{PerfilID: "miembro-qa", Total: importe, Tareas: 1}}}
	comprobar := func(t *testing.T) {
		t.Helper()
		t.Run("corte_cerrado", func(t *testing.T) {
			c, err := m.ObtenerCorte(ctx, 5)
			if err != nil || c == nil || c.Total != importe || len(c.Lineas) != 1 || c.Lineas[0].Total != importe || c.Lineas[0].Tareas != 1 {
				t.Errorf("corte cerrado debe preservar total %d y 1 trabajo: %+v, error=%v", importe, c, err)
			}
		})
		t.Run("factura_pagada", func(t *testing.T) {
			f, err := m.ObtenerFacturaPorID(ctx, facturaID)
			if err != nil || f == nil || f.Estado != EstadoFacturaPagada || f.Total != importe || len(f.Lineas) != 1 {
				t.Errorf("factura pagada debe preservar total %d y 1 línea: %+v, error=%v", importe, f, err)
			}
		})
	}
	if !t.Run("antes", comprobar) {
		t.Fatal("el fixture histórico no es válido")
	}
	if _, err := m.BorrarTrabajosArchivados(ctx, "admin-qa", []int64{1}); err != nil {
		t.Fatal(err)
	}
	t.Run("después", comprobar)
}
