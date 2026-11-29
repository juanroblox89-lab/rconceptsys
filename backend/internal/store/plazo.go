package store

import (
	"fmt"
	"strings"
	"time"
)

const HoraLimitePredeterminada = "18:00"

// Plazo entrega se interpreta siempre en Bogotá, no en la zona del navegador.
func PlazoEntrega(fecha, hora string) (time.Time, error) {
	if len(fecha) != 10 || len(hora) != 5 {
		return time.Time{}, ErrValidation
	}
	return time.ParseInLocation("2006-01-02 15:04", fecha+" "+hora, LocBogota)
}

func (t *Tarea) PlazoEntrega() *time.Time {
	if t.EntregaLimiteEn != nil {
		return t.EntregaLimiteEn
	}
	if t.FechaLimite == nil {
		return nil
	}
	hora := HoraLimitePredeterminada
	if t.HoraLimite == "" && !t.Tipo.Reglas().RequiereHoraLimite {
		return nil
	}
	if len(t.HoraLimite) >= 5 {
		hora = t.HoraLimite[:5]
	}
	p, err := PlazoEntrega(*t.FechaLimite, hora)
	if err != nil {
		return nil
	}
	return &p
}

func HoraLimiteTexto(p time.Time) string {
	p = p.In(LocBogota)
	h := p.Hour() % 12
	if h == 0 {
		h = 12
	}
	periodo := "a. m."
	if p.Hour() >= 12 {
		periodo = "p. m."
	}
	return fmt.Sprintf("%d:%02d %s", h, p.Minute(), periodo)
}

func NormalizarHoraLimite(h string) (string, error) {
	h = strings.TrimSpace(h)
	if h == "" {
		h = HoraLimitePredeterminada
	}
	if _, err := PlazoEntrega("2000-01-01", h); err != nil {
		return "", ErrValidation
	}
	return h, nil
}
