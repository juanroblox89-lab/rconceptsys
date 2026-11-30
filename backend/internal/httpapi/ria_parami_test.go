package httpapi

import "testing"

func TestRIAPideParaMi(t *testing.T) {
	for _, c := range []struct {
		s  string
		ok bool
	}{{"creame una tarea de edicion pa mi", true}, {"para mí, mañana", true}, {"asígname esto", false}, {"dame el resumen", false}, {"hazme un guion", false}, {"me la creas", true}, {"tarea para andrés", false}, {"la mía", false}} {
		if riaPideParaMi.MatchString(c.s) != c.ok {
			t.Errorf("%q: esperaba %v", c.s, c.ok)
		}
	}
}
