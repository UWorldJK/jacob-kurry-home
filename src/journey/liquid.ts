import * as THREE from 'three';
import { clamp } from './util';

/**
 * A small water simulation on a grid, uploaded as a texture so buildings can ride it.
 * After Mr.doob's "Voxels Liquid" (2011).
 */
export class Liquid {
  readonly n = 128;
  private a = new Float32Array(this.n * this.n);
  private b = new Float32Array(this.n * this.n);
  texture = new THREE.DataTexture(this.a, this.n, this.n, THREE.RedFormat, THREE.FloatType);
  private acc = 0;

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** u, v in 0..1 */
  push(u: number, v: number, force: number) {
    const cx = Math.round(u * this.n);
    const cy = Math.round(v * this.n);
    for (let y = -3; y <= 3; y++)
      for (let x = -3; x <= 3; x++) {
        const i = cx + x;
        const j = cy + y;
        if (i < 1 || j < 1 || i >= this.n - 1 || j >= this.n - 1) continue;
        this.a[j * this.n + i] += force * Math.max(0, 1 - Math.hypot(x, y) / 3.6);
      }
  }

  step(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.05);
    const n = this.n;
    while (this.acc > 1 / 60) {
      this.acc -= 1 / 60;
      const { a, b } = this;
      for (let y = 1; y < n - 1; y++)
        for (let x = 1; x < n - 1; x++) {
          const i = y * n + x;
          b[i] = clamp(((a[i - 1] + a[i + 1] + a[i - n] + a[i + n]) * 0.5 - b[i]) * 0.972, -4, 4);
        }
      this.a = b;
      this.b = a;
    }
    (this.texture.image as { data: Float32Array }).data = this.a;
    this.texture.needsUpdate = true;
  }
}
