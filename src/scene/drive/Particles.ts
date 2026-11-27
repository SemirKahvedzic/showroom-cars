import * as THREE from 'three';

/** How one particle is born; every field is the value at birth. */
export interface Emit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** seconds */
  life: number;
  /** quad size (m) at birth and at death */
  size0: number;
  size1: number;
  /** opacity at its peak (fades in quickly, out slowly) */
  alpha: number;
  color: THREE.Color;
  /** m/s² (negative = falls) */
  gravity: number;
  /** velocity damping per second */
  drag: number;
  /** 0 = soft round puff (smoke / dust), 1 = small hard chip (grass, gravel) */
  hard: number;
}

const VERT = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  attribute float aHard;
  attribute float aSpin;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vHard;
  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    vColor = aColor;
    vHard = aHard;
    // camera-facing quad, rotated by a per-particle spin so puffs don't all look the same
    float c = cos(aSpin), s = sin(aSpin);
    vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aSize;
    vec4 mv = viewMatrix * vec4(aOffset, 1.0);
    mv.xy += p;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vHard;
  void main() {
    vec2 q = vUv - 0.5;
    float r = length(q) * 2.0;
    // soft puff with a slightly lumpy edge, or a hard little chip
    float lump = 0.12 * sin(atan(q.y, q.x) * 5.0 + vUv.x * 6.0);
    float soft = smoothstep(1.0, 0.15, r + lump) ;
    float hard = step(r, 0.8);
    float a = mix(soft * soft, hard, vHard) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * A pool of camera-facing particles drawn in one call: tyre smoke, dust thrown
 * up from the grass, chips of turf. Fixed capacity — when it is full the oldest
 * particle is reused. Simulated on the CPU (a few hundred particles at most).
 */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly cap: number;
  private next = 0;
  // simulation state
  private readonly p: Float32Array; // x y z
  private readonly v: Float32Array; // vx vy vz
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly alpha: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  // GPU attributes
  private readonly aOffset: THREE.InstancedBufferAttribute;
  private readonly aSize: THREE.InstancedBufferAttribute;
  private readonly aAlpha: THREE.InstancedBufferAttribute;
  private readonly aColor: THREE.InstancedBufferAttribute;
  private readonly aHard: THREE.InstancedBufferAttribute;
  private readonly aSpin: THREE.InstancedBufferAttribute;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;

  constructor(capacity = 600) {
    this.cap = capacity;
    const n = capacity;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.age = new Float32Array(n).fill(1);
    this.life = new Float32Array(n).fill(1);
    this.size0 = new Float32Array(n);
    this.size1 = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);

    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
    this.aOffset = attr(3);
    this.aSize = attr(1);
    this.aAlpha = attr(1);
    this.aColor = attr(3);
    this.aHard = attr(1);
    this.aSpin = attr(1);
    geo.setAttribute('aOffset', this.aOffset);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aHard', this.aHard);
    geo.setAttribute('aSpin', this.aSpin);
    geo.instanceCount = n;
    this.geo = geo;

    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.name = 'drive-particles';
  }

  emit(e: Emit) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.p[i * 3] = e.x;
    this.p[i * 3 + 1] = e.y;
    this.p[i * 3 + 2] = e.z;
    this.v[i * 3] = e.vx;
    this.v[i * 3 + 1] = e.vy;
    this.v[i * 3 + 2] = e.vz;
    this.age[i] = 0;
    this.life[i] = e.life;
    this.size0[i] = e.size0;
    this.size1[i] = e.size1;
    this.alpha[i] = e.alpha;
    this.grav[i] = e.gravity;
    this.drag[i] = e.drag;
    this.aColor.setXYZ(i, e.color.r, e.color.g, e.color.b);
    this.aHard.setX(i, e.hard);
    this.aSpin.setX(i, Math.random() * Math.PI * 2);
    this.aColor.needsUpdate = true;
    this.aHard.needsUpdate = true;
    this.aSpin.needsUpdate = true;
  }

  update(dt: number) {
    const { p, v } = this;
    for (let i = 0; i < this.cap; i++) {
      if (this.age[i] >= this.life[i]) {
        this.aAlpha.setX(i, 0);
        continue;
      }
      const a = (this.age[i] += dt);
      const t = Math.min(1, a / this.life[i]);
      const damp = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= damp;
      v[i * 3 + 1] = v[i * 3 + 1] * damp + this.grav[i] * dt;
      v[i * 3 + 2] *= damp;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      // chips bounce to rest on the ground
      if (p[i * 3 + 1] < 0.02) {
        p[i * 3 + 1] = 0.02;
        v[i * 3 + 1] = 0;
        v[i * 3] *= 0.6;
        v[i * 3 + 2] *= 0.6;
      }
      // grow with an ease-out; fade in over the first 10 %, out over the rest
      const grow = 1 - (1 - t) * (1 - t);
      this.aSize.setX(i, this.size0[i] + (this.size1[i] - this.size0[i]) * grow);
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.aAlpha.setX(i, this.alpha[i] * fade * fade);
      this.aOffset.setXYZ(i, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    }
    this.aOffset.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }

  clear() {
    this.age.fill(1);
    this.life.fill(1);
    for (let i = 0; i < this.cap; i++) this.aAlpha.setX(i, 0);
    this.aAlpha.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
