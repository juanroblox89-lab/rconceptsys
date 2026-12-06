package httpapi

import (
	"testing"
	"time"

	"rconceptsys/backend/internal/store"
)

func TestTotalFacturasPagadasEnMesBogota(t *testing.T) {
	factura := func(fecha string, total int64) *store.Factura {
		pago, err := time.Parse(time.RFC3339, fecha)
		if err != nil {
			t.Fatal(err)
		}
		return &store.Factura{PagadaEn: &pago, Total: total}
	}
	ahora := time.Date(2026, time.January, 2, 0, 0, 0, 0, time.UTC)
	pagadas := []*store.Factura{
		factura("2026-01-01T04:59:59Z", 70),
		factura("2026-01-01T05:00:00Z", 100),
		factura("2026-02-01T04:59:59Z", 50),
		factura("2026-02-01T05:00:00Z", 90),
		{Total: 800},
	}
	if got := totalFacturasPagadasEnMes(pagadas, ahora); got != 150 {
		t.Fatalf("total de enero en Bogotá: %d, se esperaba 150", got)
	}
}
