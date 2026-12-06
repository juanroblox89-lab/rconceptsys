package httpapi_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"rconceptsys/backend/internal/store"
)

func TestAdminQuitarLineaFacturaActivaYEliminada(t *testing.T) {
	routes, s, adminID, editorID, _, _ := setupF2TestEnvironment(t)
	ctx := context.Background()

	// Configurar precio del tipo edición (ID 2) en 10000
	resPrecio := doRequest(routes, http.MethodPatch, "/api/admin/trabajos/2", adminID, map[string]any{"precio": 10000})
	if resPrecio.Code != http.StatusOK {
		t.Fatalf("error actualizando tipo de trabajo: %d %s", resPrecio.Code, resPrecio.Body.String())
	}

	// Crear y aceptar 2 trabajos para el editor
	crearYAceptar := func(titulo string) *store.Tarea {
		tarea, err := s.CrearTarea(ctx, &store.Tarea{
			TipoID:    2,
			Titulo:    titulo,
			AsignadoA: editorID,
			CreadoPor: adminID,
		})
		if err != nil {
			t.Fatalf("crear tarea %q: %v", titulo, err)
		}
		if _, err := s.MarcarTareaHecha(ctx, tarea.ID, editorID, nil, nil, nil); err != nil {
			t.Fatalf("marcar hecha %q: %v", titulo, err)
		}
		aceptada, err := s.AceptarTarea(ctx, tarea.ID, adminID, nil)
		if err != nil {
			t.Fatalf("aceptar %q: %v", titulo, err)
		}
		return aceptada
	}

	tActiva := crearYAceptar("Reel restaurante activo")
	tEliminada := crearYAceptar("Reel restaurante por borrar")

	if tActiva.FacturaID == nil || tEliminada.FacturaID == nil || *tActiva.FacturaID != *tEliminada.FacturaID {
		t.Fatalf("ambas tareas debían quedar en la misma factura abierta")
	}
	facturaID := *tActiva.FacturaID

	// Archivar y borrar el segundo trabajo: pasa a "Trabajo eliminado" en la factura abierta
	if err := s.ArchivarTarea(ctx, tEliminada.ID, adminID, true); err != nil {
		t.Fatalf("archivar trabajo: %v", err)
	}
	if _, err := s.BorrarTrabajosArchivados(ctx, adminID, []int64{tEliminada.ID}); err != nil {
		t.Fatalf("borrar trabajo archivado: %v", err)
	}

	// Verificar estado inicial: 2 líneas y total 20000
	antes, err := s.ObtenerFacturaPorID(ctx, facturaID)
	if err != nil || antes.Total != 20000 || len(antes.Lineas) != 2 {
		t.Fatalf("estado inicial inesperado: err=%v total=%d lineas=%d", err, antes.Total, len(antes.Lineas))
	}

	// Un miembro no admin no puede quitar líneas
	resForbidden := doRequest(routes, http.MethodDelete, fmt.Sprintf("/api/admin/facturas/%d/lineas/%d", facturaID, tActiva.ID), editorID, nil)
	if resForbidden.Code != http.StatusForbidden {
		t.Fatalf("miembro no admin esperaba 403, obtuvo %d: %s", resForbidden.Code, resForbidden.Body.String())
	}

	// Admin quita el trabajo activo: se recalcula el total y el trabajo NO se borra del sistema
	resQuitarActiva := doRequest(routes, http.MethodDelete, fmt.Sprintf("/api/admin/facturas/%d/lineas/%d", facturaID, tActiva.ID), adminID, nil)
	if resQuitarActiva.Code != http.StatusOK {
		t.Fatalf("quitar trabajo activo esperaba 200, obtuvo %d: %s", resQuitarActiva.Code, resQuitarActiva.Body.String())
	}
	var trasQuitarActiva store.Factura
	if err := json.Unmarshal(resQuitarActiva.Body.Bytes(), &trasQuitarActiva); err != nil {
		t.Fatalf("decodificar factura: %v", err)
	}
	if trasQuitarActiva.Total != 10000 || len(trasQuitarActiva.Lineas) != 1 || trasQuitarActiva.Lineas[0].ID != tEliminada.ID {
		t.Fatalf("factura tras quitar activa inesperada: total=%d lineas=%+v", trasQuitarActiva.Total, trasQuitarActiva.Lineas)
	}

	// El trabajo activo sigue existiendo en el sistema con estado aceptada y sin factura_id
	trabajoSistema, err := s.ObtenerTareaPorID(ctx, tActiva.ID)
	if err != nil {
		t.Fatalf("el trabajo activo no debía borrarse del sistema: %v", err)
	}
	if trabajoSistema.Estado != store.EstadoTareaAceptada || trabajoSistema.FacturaID != nil {
		t.Fatalf("estado/factura del trabajo tras quitar: estado=%s factura=%v", trabajoSistema.Estado, trabajoSistema.FacturaID)
	}

	// Admin quita el "Trabajo eliminado" (línea archivada)
	resQuitarEliminada := doRequest(routes, http.MethodDelete, fmt.Sprintf("/api/admin/facturas/%d/lineas/%d", facturaID, tEliminada.ID), adminID, nil)
	if resQuitarEliminada.Code != http.StatusOK {
		t.Fatalf("quitar trabajo eliminado esperaba 200, obtuvo %d: %s", resQuitarEliminada.Code, resQuitarEliminada.Body.String())
	}
	var trasQuitarEliminada store.Factura
	if err := json.Unmarshal(resQuitarEliminada.Body.Bytes(), &trasQuitarEliminada); err != nil {
		t.Fatalf("decodificar factura tras quitar eliminada: %v", err)
	}
	if trasQuitarEliminada.Total != 0 || len(trasQuitarEliminada.Lineas) != 0 {
		t.Fatalf("factura debía quedar en 0 sin líneas: total=%d lineas=%d", trasQuitarEliminada.Total, len(trasQuitarEliminada.Lineas))
	}

	// El resumen admin refleja total_pendiente = 0
	resResumen := doRequest(routes, http.MethodGet, "/api/admin/facturas", adminID, nil)
	if resResumen.Code != http.StatusOK {
		t.Fatalf("resumen facturas esperaba 200, obtuvo %d", resResumen.Code)
	}
	var resumen []store.ResumenFacturasPersona
	if err := json.Unmarshal(resResumen.Body.Bytes(), &resumen); err != nil {
		t.Fatalf("decodificar resumen: %v", err)
	}
	encontrado := false
	for _, r := range resumen {
		if r.PerfilID == editorID {
			encontrado = true
			if r.TotalPendiente != 0 {
				t.Fatalf("total_pendiente esperado 0, obtuvo %d", r.TotalPendiente)
			}
		}
	}
	if !encontrado {
		t.Fatalf("no se encontró al editor en el resumen de facturas")
	}

	// Quitar una línea inexistente devuelve 404
	resNotFound := doRequest(routes, http.MethodDelete, fmt.Sprintf("/api/admin/facturas/%d/lineas/%d", facturaID, tEliminada.ID), adminID, nil)
	if resNotFound.Code != http.StatusNotFound {
		t.Fatalf("línea ya quitada esperaba 404, obtuvo %d", resNotFound.Code)
	}

	// No se puede quitar de una factura pagada (400)
	tOtra := crearYAceptar("Reel para pagar")
	if _, err := s.MarcarFacturaPagada(ctx, facturaID, adminID); err != nil {
		t.Fatalf("marcar pagada: %v", err)
	}
	resPagada := doRequest(routes, http.MethodDelete, fmt.Sprintf("/api/admin/facturas/%d/lineas/%d", facturaID, tOtra.ID), adminID, nil)
	if resPagada.Code != http.StatusBadRequest {
		t.Fatalf("factura pagada esperaba 400, obtuvo %d: %s", resPagada.Code, resPagada.Body.String())
	}
}
