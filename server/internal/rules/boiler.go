package rules

// The engine of the train: wood makes fire, fire makes pressure, pressure makes way.
// Pure numbers, no world: the rules put them into g.Train every tick.

type boilerDef struct {
	Fire, Water, Pressure                float32
	StartFire, StartWater, StartPressure float32
	Burn, BurnRun, Heat, HeatFrom, Leak  float32
	Steam, Boil, Dry                     float32
	DepartAt, Accel, Drag, Roll, Brake   float32
	Grade, Blow                          float32
}

// Engine is the state of the locomotive; everything but S and V goes from 0 to 100.
type Engine struct {
	S, V                  float32 // metres along the track, m/s
	Fire, Water, Pressure float32
	Throttle, Brake       float32
	Hand                  bool // the hand brake at the tail holds
	Vent                  bool // the valve blows
}

// step moves the train by dt. grade is the slope, up is above 0; wall is where the way
// is closed ahead, in metres of S.
func (e *Engine) step(d *boilerDef, maxSpeed, grade, wall, dt float32) {
	run := e.Throttle / 100
	burn := d.Burn + (d.BurnRun-d.Burn)*run
	e.Fire = max(0, e.Fire-burn*dt)

	heat := d.Heat * clamp((e.Fire-d.HeatFrom)/(d.Fire-d.HeatFrom), 0, 1)
	if e.Water < d.Dry { // with half its strength, but it never leaves them in the wood for good
		heat *= 0.5
	}
	e.Pressure = clamp(e.Pressure+(heat-d.Leak-d.Steam*run)*dt, 0, d.Pressure)
	if heat > 0 {
		e.Water = max(0, e.Water-d.Boil*(0.3+run)*dt)
	}
	if e.Vent = e.Pressure >= d.Blow; e.Vent {
		e.Pressure -= d.Leak * dt
	}

	pull := float32(0)
	if e.V > 0.05 || e.Pressure >= d.DepartAt { // it is hard only to begin
		pull = d.Accel * run * min(1, e.Pressure/d.DepartAt)
	}
	stop := d.Roll + d.Drag*e.V + d.Brake*e.Brake/100
	if e.Hand {
		stop += d.Brake * 1.5
	}
	pull -= d.Grade * grade
	if e.V < 0.01 {
		e.V = 0
		if pull <= stop {
			return
		}
	}
	e.V = clamp(e.V+(pull-stop)*dt, 0, maxSpeed)
	// The driver sees the end of the way and does not run into it.
	if left := wall - e.S; e.V*e.V > 2*d.Brake*max(0, left-0.5) {
		e.V = sqrt(2 * d.Brake * max(0, left-0.5))
	}
	e.S = min(e.S+e.V*dt, wall)
	if e.S >= wall-0.6 && e.V < 0.4 {
		e.V = 0
	}
}
