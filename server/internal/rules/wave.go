package rules

// siegeNow is the step of the siege for the time we stand.
func (r *Rules) siegeNow() (s siegeStep, i int, of int) {
	l := r.stopDef().Siege
	for k := range l {
		if r.s.T >= l[k].At {
			s, i = l[k], k
		}
	}
	return s, i, len(l)
}
