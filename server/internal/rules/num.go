package rules

import "math"

func sqrt(v float32) float32          { return float32(math.Sqrt(float64(v))) }
func hyp(x, z float32) float32        { return sqrt(x*x + z*z) }
func clamp(v, lo, hi float32) float32 { return max(lo, min(hi, v)) }
func lerp(a, b, k float32) float32    { return a + (b-a)*clamp(k, 0, 1) }
