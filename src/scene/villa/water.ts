import * as THREE from 'three';
import { rng } from '../piazza/textures';

/**
 * Procedural water (no normal-map tiling): the surface normal is the slope of a
 * sum of directional waves — wavelengths spread geometrically between
 * `minWave` and `maxWave`, directions around the wind, each travelling at the
 * deep-water speed for its wavelength (ω = √(g·k)) — plus a fine moving noise.
 * Slopes fade with distance so the far water calms toward the horizon instead
 * of aliasing into a pattern. Reflections and the sun's glitter come from the
 * standard PBR shading (env map + sun), so the Fresnel falloff is physical.
 */
export interface WaterOptions {
  color: string;
  roughness: number;
  /** shortest / longest wavelength (m) */
  minWave: number;
  maxWave: number;
  /** overall slope strength (≈ steepness of the waves) */
  slope: number;
  /** wind direction (radians in the XZ plane; the waves run this way) */
  wind: number;
  /** spread of the wave directions around the wind (radians) */
  spread: number;
  /** distance (m) over which the waves calm down */
  fade: number;
  opacity?: number;
  /** faint light scattered inside the water (adds to the albedo where it is dark) */
  scatter?: string;
  seed?: number;
  /** number of summed waves (fewer = cheaper; the lower quality tiers use fewer) */
  waves?: number;
}

export function waterMaterial(o: WaterOptions, time: { value: number }) {
  const N = o.waves ?? 10;
  const r = rng(o.seed ?? 7);
  const waves: THREE.Vector4[] = [];
  const phases: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const lambda = o.maxWave * Math.pow(o.minWave / o.maxWave, t);
    const k = (2 * Math.PI) / lambda;
    const a = o.wind + (r() - 0.5) * 2 * o.spread * (0.4 + 0.6 * t); // short waves scatter more
    // longer waves a little steeper, never dominant
    const s = o.slope * (0.55 + 0.45 * (1 - t)) / Math.sqrt(N);
    waves.push(new THREE.Vector4(Math.sin(a), Math.cos(a), k, s));
    phases.push(r() * Math.PI * 2);
  }
  const m = new THREE.MeshStandardMaterial({
    color: o.color,
    roughness: o.roughness,
    metalness: 0,
    transparent: o.opacity !== undefined,
    opacity: o.opacity ?? 1,
  });
  const uniforms = {
    uTime: time,
    uWaves: { value: waves },
    uPhases: { value: phases },
    uFade: { value: o.fade },
    uScatter: { value: new THREE.Color(o.scatter ?? '#000000') },
    uNoise: { value: (2 * Math.PI) / o.minWave / 1.7 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWaterPos;
        uniform float uTime;
        uniform vec4 uWaves[${N}];
        uniform float uPhases[${N}];
        uniform float uFade;
        uniform vec3 uScatter;
        uniform float uNoise;
        float wHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        // value noise with analytic gradient (xy = gradient)
        vec2 wNoiseGrad(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
          float a = wHash(i), b = wHash(i + vec2(1.0, 0.0)), c = wHash(i + vec2(0.0, 1.0)), d = wHash(i + vec2(1.0, 1.0));
          return du * vec2(b - a + (a - b - c + d) * u.y, c - a + (a - b - c + d) * u.x);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec2 p = vWaterPos.xz;
          vec2 g = vec2(0.0);
          for (int i = 0; i < ${N}; i++) {
            vec4 w = uWaves[i];
            float omega = sqrt(9.81 * w.z);
            float ph = w.z * dot(w.xy, p) - omega * uTime + uPhases[i];
            g += w.w * cos(ph) * w.xy;
          }
          // fine capillary detail, drifting with the wind
          g += 0.035 * wNoiseGrad(p * uNoise + vec2(uTime * 0.6, uTime * 0.35));
          g += 0.02 * wNoiseGrad(p * uNoise * 2.3 - vec2(uTime * 0.4, -uTime * 0.7));
          float dist = length(vWaterPos - cameraPosition);
          g *= exp(-dist / uFade);
          vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uScatter;`,
      );
  };
  m.customProgramCacheKey = () => `villa-water-${N}`;
  return m;
}
