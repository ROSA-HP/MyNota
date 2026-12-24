/** A damped spring: `rate` is its swings per second, `damp` 1 settles without swinging over. */
export class Spring {
  v = 0
  constructor(
    public x = 0,
    private rate = 2,
    private damp = 0.4,
  ) {}

  step(to: number, dt: number): number {
    // Short steps, so that a slow frame cannot blow it up.
    const steps = Math.max(1, Math.ceil(dt * 120))
    const h = dt / steps
    const w = this.rate * Math.PI * 2
    for (let i = 0; i < steps; i++) {
      this.v += (w * w * (to - this.x) - 2 * this.damp * w * this.v) * h
      this.x += this.v * h
    }
    return this.x
  }

  set(x: number) {
    this.x = x
    this.v = 0
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
