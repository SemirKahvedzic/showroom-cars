'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { ROOM } from '@/config/showroom';
import { useShowroomStore } from '@/store/useShowroomStore';

/**
 * Interior reflection probe for the glazing.
 *
 * A cube camera at the room centre captures the REAL showroom (cars, lights,
 * furniture) into a cube map. Glass reflection layers sample it with box-projected
 * (parallax-corrected) lookups, so at night the windows mirror the lit interior
 * the way real glass does. Captured only when something changes (load, vehicles,
 * preset, interactions settling) — never per frame.
 */

const PROBE_POS = new THREE.Vector3(0, ROOM.height / 2, 0);
const PROBE_SIZE = new THREE.Vector3(ROOM.width, ROOM.height, ROOM.depth);
/** Objects with this flag are hidden while the probe renders (the glass itself). */
export const NO_PROBE = 'noProbe';

let target: THREE.WebGLCubeRenderTarget | null = null;
export function getProbeTarget() {
  if (!target) {
    target = new THREE.WebGLCubeRenderTarget(512, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
  }
  return target;
}

let dirty = 0;
/** Ask for a re-capture after `delayFrames` (lets animations/materials settle). */
export function requestProbeUpdate(delayFrames = 2) {
  dirty = dirty === 0 ? delayFrames : Math.min(dirty, delayFrames);
}

// ---- box-projected env map (parallax-corrected cube lookups) ----
const worldposReplace = /* glsl */ `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP )
  vec4 worldPosition = modelMatrix * vec4( transformed, 1.0 );
  vWorldPosition = worldPosition.xyz;
#endif
`;
const boxProjectDefinitions = /* glsl */ `
uniform vec3 envMapSize;
uniform vec3 envMapPosition;
varying vec3 vWorldPosition;
vec3 parallaxCorrectNormal( vec3 v, vec3 cubeSize, vec3 cubePos ) {
  vec3 nDir = normalize( v );
  vec3 rbmax = ( .5 * cubeSize + cubePos - vWorldPosition ) / nDir;
  vec3 rbmin = ( -.5 * cubeSize + cubePos - vWorldPosition ) / nDir;
  vec3 rbminmax;
  rbminmax.x = ( nDir.x > 0. ) ? rbmax.x : rbmin.x;
  rbminmax.y = ( nDir.y > 0. ) ? rbmax.y : rbmin.y;
  rbminmax.z = ( nDir.z > 0. ) ? rbmax.z : rbmin.z;
  float correction = min( min( rbminmax.x, rbminmax.y ), rbminmax.z );
  vec3 boxIntersection = vWorldPosition + nDir * correction;
  return boxIntersection - cubePos;
}
`;

/** Patches a standard/physical material to sample its envMap box-projected onto the room. */
export function applyBoxProjection(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.envMapPosition = { value: PROBE_POS };
    shader.uniforms.envMapSize = { value: PROBE_SIZE };
    shader.vertexShader = `varying vec3 vWorldPosition;\n${shader.vertexShader.replace('#include <worldpos_vertex>', worldposReplace)}`;
    shader.fragmentShader = `${boxProjectDefinitions}\n${shader.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment)
      .replace(
        'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
        'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n reflectVec = parallaxCorrectNormal( reflectVec, envMapSize, envMapPosition );',
      )}`;
  };
  material.customProgramCacheKey = () => 'box-projected-room';
  return material;
}

/** Renders the probe on demand. Mount once inside the Canvas. */
export function ReflectionProbe() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const cam = useRef<THREE.CubeCamera | null>(null);
  const vehicleStatus = useShowroomStore((s) => s.vehicleStatus);
  const sceneReady = useShowroomStore((s) => s.sceneReady);
  const preset = useShowroomStore((s) => s.lightingPresetId);

  useEffect(() => {
    const c = new THREE.CubeCamera(0.05, 200, getProbeTarget());
    c.position.copy(PROBE_POS);
    cam.current = c;
  }, []);

  useEffect(() => {
    requestProbeUpdate(8); // after load/vehicle/preset changes, once shaders are warm
  }, [vehicleStatus, sceneReady, preset]);

  useFrame(() => {
    if (dirty === 0 || !cam.current) return;
    if (--dirty > 0) return;
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.userData[NO_PROBE] && o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const autoClear = gl.autoClear;
    gl.autoClear = true;
    cam.current.update(gl, scene);
    gl.autoClear = autoClear;
    for (const o of hidden) o.visible = true;
  });
  return null;
}
