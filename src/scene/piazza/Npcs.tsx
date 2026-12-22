'use client';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { selectTier, useShowroomStore } from '@/store/useShowroomStore';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { activeNpcs, HOST_NPC, NPCS, VILLA_NPCS, type NpcDef } from '@/config/npcs';
import { HOST } from '@/config/guide';
import { DRACO_PATH } from '../vehicles/VehicleModel';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';
import { buildColliders } from '../camera/collision';
import { HostBrain } from './hostBrain';

for (const url of new Set([...NPCS, ...VILLA_NPCS].map((n) => n.modelUrl))) useGLTF.preload(url, DRACO_PATH);

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();

/** Rotate `bone` (in world space) so that the direction bone→child points along `dir`. */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3, amount = 1) {
  bone.updateWorldMatrix(true, true);
  const from = child.getWorldPosition(tmpA).sub(bone.getWorldPosition(tmpB)).normalize();
  const delta = tmpQ.setFromUnitVectors(from, dir.clone().normalize());
  if (amount < 1) delta.slerp(new THREE.Quaternion(), 1 - amount);
  // world delta → local: q_local' = parentWorld⁻¹ · delta · boneWorld
  const parentWorld = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  const boneWorld = bone.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parentWorld.invert().multiply(delta).multiply(boneWorld));
  bone.updateWorldMatrix(false, true);
}

/** Bones whose surface is always kept when re-dressing (face, hair, hands). */
const KEEP_BONES = /Head|Hand/;
/** Neck: kept only where the texel looks like skin (collars and the upper back get re-dyed). */
const NECK_BONES = /Neck/;
const keepCache = new WeakSet<THREE.BufferGeometry>();

/**
 * Per-vertex "keep" weight (0…1): how much a vertex is driven by head / neck /
 * hand bones. Computed once per geometry (shared by every copy of a figure).
 */
function ensureKeepAttribute(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry;
  if (keepCache.has(g)) return;
  const idx = g.attributes.skinIndex as THREE.BufferAttribute;
  const wgt = g.attributes.skinWeight as THREE.BufferAttribute;
  const keep = mesh.skeleton.bones.map((b) => KEEP_BONES.test(b.name));
  const neck = mesh.skeleton.bones.map((b) => NECK_BONES.test(b.name));
  const out = new Float32Array(idx.count);
  const outNeck = new Float32Array(idx.count);
  for (let i = 0; i < idx.count; i++) {
    let k = 0;
    let n = 0;
    for (let c = 0; c < 4; c++) {
      const b = idx.getComponent(i, c);
      if (keep[b]) k += wgt.getComponent(i, c);
      if (neck[b]) n += wgt.getComponent(i, c);
    }
    out[i] = k;
    outNeck[i] = n;
  }
  g.setAttribute('aKeep', new THREE.BufferAttribute(out, 1));
  g.setAttribute('aNeck', new THREE.BufferAttribute(outNeck, 1));
  keepCache.add(g);
}

/**
 * A copy of the figure's material that recolours garments by tone (dark / mid /
 * light, measured on the sRGB luminance), keeping each texel's relative shading.
 * Face, hair and hands are protected through the aKeep vertex weight; the neck
 * (aNeck) only where the texel looks like skin, so collars get re-dyed too.
 */
function outfitMaterial(src: THREE.MeshStandardMaterial, outfit: NonNullable<NpcDef['outfit']>, mouth?: NpcDef['mouth']) {
  const m = src.clone();
  const col = (c?: string) => (c ? new THREE.Color(c) : new THREE.Color(0, 0, 0));
  const uniforms = {
    uDark: { value: col(outfit.dark) },
    uMid: { value: col(outfit.mid) },
    uLight: { value: col(outfit.light) },
    uUse: { value: new THREE.Vector3(outfit.dark ? 1 : 0, outfit.mid ? 1 : 0, outfit.light ? 1 : 0) },
    // talking mouth: 0 closed … 1 wide open (set every frame)
    uMouth: { value: 0 },
    uMouthC: { value: new THREE.Vector3(...(mouth?.center ?? [0, 0, 0])) },
    uMouthW: { value: mouth?.halfWidth ?? 0 },
    uMouthF: { value: new THREE.Vector3(...(mouth?.forward ?? [1, 0, 0])) },
  };
  m.userData.mouth = uniforms.uMouth;
  // the mouth: the chin (lower lip … jaw line) drops a little in the vertex shader, and the gap
  // between the lips is drawn dark with a hint of upper teeth (all in the model's bind-pose space)
  // (f: along the face's forward axis, s: sideways, y: up — the models face +X in bind pose)
  const MOUTH_VERT = `
    vMouthP = position;
    {
      vec3 q = position - uMouthC;
      float f = dot(q, uMouthF);
      float s = length(q - uMouthF * f - vec3(0.0, q.y, 0.0));
      float below = 1.0 - smoothstep(-0.002, 0.0005, q.y);    // under the mouth line
      float aboveNeck = smoothstep(-0.026, -0.014, q.y);        // the chin moves, the neck doesn't
      float lateral = 1.0 - smoothstep(uMouthW * 1.3, uMouthW * 2.6, s);
      float front = smoothstep(-0.03, -0.012, f);
      float w = uMouth * below * aboveNeck * lateral * front;
      transformed.y -= w * 0.0042;
      transformed -= uMouthF * (w * 0.001);
    }`;
  const MOUTH_FRAG = `
    {
      vec3 q = vMouthP - uMouthC;
      float f = dot(q, uMouthF);
      vec3 sv = q - uMouthF * f - vec3(0.0, q.y, 0.0);
      float s = length(sv);
      float hw = uMouthW * (0.85 + 0.15 * uMouth);
      float hh = 0.0026 * uMouth + 0.0002;
      float y = q.y + 0.0006 * uMouth; // the opening grows mostly downward (the jaw drops)
      // ellipse between the lips, only on the front of the face
      float e = (s * s) / (hw * hw) + (y * y) / (hh * hh);
      float inside = (1.0 - smoothstep(0.5, 1.0, e)) * step(-0.008, f) * step(0.02, uMouth);
      vec3 cavity = vec3(0.05, 0.014, 0.016);
      // upper teeth: a soft pale band along the top of the opening when it's open enough
      float teeth = smoothstep(0.2, 0.6, y / hh) * smoothstep(0.35, 0.7, uMouth) * (1.0 - smoothstep(0.45, 0.9, s / hw));
      vec3 inner = mix(cavity, vec3(0.62, 0.58, 0.54), teeth * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, inner, inside);
    }`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const MOUTH_DECL = '\nuniform float uMouth;\nuniform vec3 uMouthC;\nuniform vec3 uMouthF;\nuniform float uMouthW;\nvarying vec3 vMouthP;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aKeep;\nattribute float aNeck;\nvarying float vKeep;\nvarying float vNeck;${mouth ? MOUTH_DECL : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvKeep = aKeep;\nvNeck = aNeck;${mouth ? MOUTH_VERT : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vKeep;\nvarying float vNeck;\nuniform vec3 uDark;\nuniform vec3 uMid;\nuniform vec3 uLight;\nuniform vec3 uUse;${mouth ? MOUTH_DECL : ''}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 lin = diffuseColor.rgb;
          float l = dot(pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2)), vec3(0.299, 0.587, 0.114));
          // tone bands with soft edges
          float wDark = 1.0 - smoothstep(0.18, 0.26, l);
          float wLight = smoothstep(0.56, 0.66, l);
          float wMid = (1.0 - wDark) * (1.0 - wLight);
          float lumLin = dot(lin, vec3(0.2126, 0.7152, 0.0722));
          // new colour keeps the texel's brightness relative to the band's reference
          vec3 dark = uDark * clamp(lumLin / 0.02, 0.25, 2.5);
          vec3 mid = uMid * clamp(lumLin / 0.12, 0.25, 2.0);
          vec3 light = uLight * clamp(lumLin / 0.45, 0.35, 1.4);
          vec3 recol = lin;
          recol = mix(recol, dark, wDark * uUse.x);
          recol = mix(recol, mid, wMid * uUse.y);
          recol = mix(recol, light, wLight * uUse.z);
          // skin-like texel: warm hue (r ≥ g ≥ b), moderate saturation, not dark
          vec3 sr = pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
          float mx = max(sr.r, max(sr.g, sr.b));
          float mn = min(sr.r, min(sr.g, sr.b));
          float sat = (mx - mn) / max(mx, 1e-3);
          float warm = step(sr.b, sr.g) * step(sr.g, sr.r);
          float skin = warm * smoothstep(0.08, 0.16, sat) * (1.0 - smoothstep(0.55, 0.7, sat)) * smoothstep(0.32, 0.42, l);
          // hair: same warm hue as the camel coat, but darker and clearly more saturated
          // (measured on the atlas: hair sat ≈ 0.6, l < 0.42; coat sat ≤ 0.51) — long hair hangs
          // down the back over the coat, so the bones can't tell them apart
          float hair = smoothstep(0.5, 0.57, sat) * (1.0 - smoothstep(0.38, 0.46, l));
          // head / hands always kept; the neck only where it actually shows skin; hair everywhere
          float keep = max(max(smoothstep(0.45, 0.75, vKeep), smoothstep(0.2, 0.5, vNeck) * skin), hair);
          float garment = 1.0 - keep;
          diffuseColor.rgb = mix(lin, recol, garment);
        }${mouth ? MOUTH_FRAG : ''}`,
      );
  };
  m.customProgramCacheKey = () => (mouth ? 'npc-outfit-mouth' : 'npc-outfit');
  return m;
}

type Bones = Record<string, THREE.Bone>;
const ANIMATED = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
const DOWN = new THREE.Vector3(0, -1, 0);
const v = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t).normalize();
const smooth = (x: number) => {
  const c = THREE.MathUtils.clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
};
/** Pushes direction `dir` out along `out` until dir·out ≥ min (keeps a limb from cutting into the body). */
const clearOf = (dir: THREE.Vector3, out: THREE.Vector3, min: number) => {
  const d = dir.dot(out);
  return d >= min ? dir : dir.clone().addScaledVector(out, min - d).normalize();
};
/** 0→1→0 window inside a repeating cycle (seconds), with soft edges. */
const pulse = (t: number, period: number, start: number, len: number, ease = 0.6) => {
  const p = ((t % period) + period) % period;
  return smooth((p - start) / ease) * (1 - smooth((p - start - len + ease) / ease));
};

/**
 * Soft contact shadow under the feet (shared by all visitors). The sun's shadow
 * map is baked once (static square), so figures that walk around don't cast into
 * it — this blob moves with them and grounds the standing ones too.
 */
let blobRes: { geo: THREE.PlaneGeometry; mat: THREE.ShaderMaterial } | null = null;
function contactShadow() {
  if (!blobRes) {
    blobRes = {
      geo: new THREE.PlaneGeometry(0.9, 1.1).rotateX(-Math.PI / 2),
      // soft elliptical falloff computed from the UVs (no texture)
      mat: new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vUv; void main() { float d = length((vUv - 0.5) * 2.0); float a = 1.0 - smoothstep(0.12, 1.0, d); gl_FragColor = vec4(0.0, 0.0, 0.0, a * 0.62); }',
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    };
  }
  const m = new THREE.Mesh(blobRes.geo, blobRes.mat);
  m.position.y = 0.012;
  m.renderOrder = 1;
  m.name = 'contact-shadow';
  return m;
}

/** Arm directions (world) for the static poses, given the body frame. */
function restArms(arms: NpcDef['arms'], fwd: THREE.Vector3, side: THREE.Vector3, sgn: number) {
  if (arms === 'behind')
    return {
      upper: DOWN.clone().addScaledVector(side, sgn * 0.12).addScaledVector(fwd, -0.28).normalize(),
      fore: side.clone().multiplyScalar(-sgn).addScaledVector(fwd, -0.55).addScaledVector(DOWN, 0.35).normalize(),
    };
  return {
    upper: DOWN.clone().addScaledVector(side, sgn * 0.16).addScaledVector(fwd, 0.04).normalize(),
    fore: DOWN.clone().addScaledVector(side, sgn * 0.08).addScaledVector(fwd, 0.22).normalize(),
  };
}

/**
 * One visitor: the rigged figure is scaled to its height, turned toward what it
 * looks at and posed through its skeleton. Behaviours (all procedural, on the
 * bones): idle breathing and glances; talking with hand gestures and nods;
 * taking photos with a phone; pointing at a car; or strolling along a path with
 * a full walk cycle (legs, knees, arm swing, hip bob).
 */
function Npc({ def }: { def: NpcDef }) {
  const gltf = useGLTF(def.modelUrl, DRACO_PATH);
  const behavior = def.behavior ?? 'idle';
  const rig = useMemo(() => {
    const root = cloneSkinned(gltf.scene) as THREE.Object3D;
    const bones: Bones = {};
    const owned: THREE.Material[] = [];
    /** talking-mouth uniform (figures with a `mouth`) */
    let mouth: { value: number } | null = null;
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) {
        // walkers leave the baked sun shadow (it would stay frozen at their start); the contact blob follows them
        m.castShadow = behavior !== 'walk' && behavior !== 'tour' && behavior !== 'host';
        m.receiveShadow = true;
        m.frustumCulled = false; // skinned bounds don't follow the pose
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat) mat.envMapIntensity = 0.9;
        if (def.outfit && m.isSkinnedMesh && mat) {
          ensureKeepAttribute(m);
          m.material = outfitMaterial(mat, def.outfit, def.mouth);
          owned.push(m.material as THREE.Material);
          if (def.mouth) mouth = (m.material as THREE.Material).userData.mouth;
        }
      }
      if ((o as THREE.Bone).isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o as THREE.Bone;
    });
    // scale to the body height, feet on the ground
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    const s = def.height / Math.max(0.01, box.max.y - box.min.y);
    const holder = new THREE.Group();
    holder.name = `npc:${def.id}`;
    holder.add(root);
    holder.add(contactShadow());
    root.scale.setScalar(s);
    root.position.y = -box.min.y * s;
    const [x, z] = def.position;
    holder.position.set(x, 0, z);
    holder.rotation.y = Math.atan2(def.lookAt[0] - x, def.lookAt[2] - z);
    holder.updateMatrixWorld(true);

    // bind-pose orientations of the limb bones (re-posed every frame for animated figures)
    const bind = new Map<THREE.Bone, THREE.Quaternion>();
    for (const n of ANIMATED) if (bones[n]) bind.set(bones[n], bones[n].quaternion.clone());

    // static arm pose
    const fwd = new THREE.Vector3(Math.sin(holder.rotation.y), 0, Math.cos(holder.rotation.y));
    const side = new THREE.Vector3().crossVectors(UP, fwd);
    for (const [L, sgn] of [['Left', 1], ['Right', -1]] as const) {
      const arm = bones[`${L}Arm`];
      const fore = bones[`${L}ForeArm`];
      const hand = bones[`${L}Hand`];
      if (!arm || !fore || !hand) continue;
      const r = restArms(def.arms, fwd, side, sgn);
      aimBone(arm, fore, r.upper);
      aimBone(fore, hand, r.fore);
    }
    const rest = new Map<THREE.Bone, THREE.Quaternion>();
    for (const n of ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'Hips']) if (bones[n]) rest.set(bones[n], bones[n].quaternion.clone());
    // head toward the target
    let headYaw = 0;
    let headPitch = 0;
    if (bones.Head && behavior !== 'walk') {
      const hp = bones.Head.getWorldPosition(new THREE.Vector3());
      const local = new THREE.Vector3(...def.lookAt).sub(hp).applyAxisAngle(UP, -holder.rotation.y);
      headYaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.7, 0.7);
      headPitch = THREE.MathUtils.clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.35, 0.45);
    }
    // a phone in the right hand for photographers (sized in metres, hand space is in model units)
    let phone: THREE.Mesh | null = null;
    if (behavior === 'photo' && bones.RightHand) {
      const pm = new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.25, metalness: 0.6 });
      owned.push(pm);
      phone = new THREE.Mesh(new THREE.BoxGeometry(0.075 / s, 0.15 / s, 0.009 / s), pm);
      phone.position.set(0, 0.09 / s, 0.025 / s);
      bones.RightHand.add(phone);
    }
    const seed = [...def.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 1000, 7) / 10;
    const rootY = root.position.y;
    return { holder, root, rootY, bones, bind, rest, headYaw, headPitch, seed, owned, phone, s, mouth: mouth as { value: number } | null };
  }, [gltf, def, behavior]);
  useEffect(
    () => () => {
      rig.owned.forEach((m) => m.dispose());
      rig.phone?.geometry.dispose();
    },
    [rig],
  );

  // route: 'walk' loops its path without stopping; 'tour' stops at its stops
  const route = useMemo(
    () => (behavior === 'tour' ? (def.route ?? []) : behavior === 'walk' ? (def.path ?? []).map((p) => ({ p, look: undefined, dwell: 0 })) : []),
    [behavior, def.route, def.path],
  );
  // walking state: segment, progress, stride phase, remaining dwell, stride amplitude (0 standing … 1 walking)
  const walk = useRef({ seg: 0, u: 0, phase: 0, dwell: behavior === 'tour' ? (def.route?.[0]?.dwell ?? 0) : 0, amp: behavior === 'tour' ? 0 : 1, look: (def.route?.[0]?.look ?? def.lookAt) as readonly number[] });

  // the showroom host is steered by her brain (follows the visitor, presents what they stop at)
  const camera = useThree((s) => s.camera);
  const brain = useMemo(() => (behavior === 'host' ? new HostBrain(buildColliders()) : null), [behavior]);
  const hostLook = useMemo<number[]>(() => [0, 0, 0], []);

  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const t = clock.elapsedTime + rig.seed;
    const host = brain ? brain.update(rig.holder, camera, dt, t) : null;
    if (rig.mouth) {
      // syllables: two beating rhythms give an irregular open / close while she talks
      const syll = Math.abs(Math.sin(t * 7.3)) * 0.75 + Math.abs(Math.sin(t * 11.9 + 0.7)) * 0.4 - 0.12;
      rig.mouth.value = (host?.talk ?? 0) * THREE.MathUtils.clamp(syll, 0, 1) * 0.75;
    }
    const { bones, rest, bind, holder } = rig;
    const add = (b: THREE.Bone | undefined, x: number, y: number, z: number) => {
      if (!b) return;
      const r = rest.get(b);
      if (!r) return;
      tmpQ2.setFromEuler(new THREE.Euler(x, y, z));
      b.quaternion.copy(r).multiply(tmpQ2);
    };

    // ---- walking: follow the route, face the direction of travel; at stops turn to the target and look ----
    const moving = behavior === 'walk' || behavior === 'tour' || !!host;
    let walkPhase = 0;
    let amp = 0;
    let dwellLook: readonly number[] | null = null;
    if (host) {
      walkPhase = host.phase;
      amp = host.amp;
      hostLook[0] = host.look.x;
      hostLook[1] = host.look.y;
      hostLook[2] = host.look.z;
      dwellLook = hostLook;
    } else if (moving && route.length > 1) {
      const w = walk.current;
      const speed = def.speed ?? 1.15;
      const turn = (want: number, rate: number) => {
        holder.rotation.y += Math.atan2(Math.sin(want - holder.rotation.y), Math.cos(want - holder.rotation.y)) * Math.min(1, dt * rate);
      };
      if (w.dwell > 0) {
        // standing at a stop: face what we look at
        w.dwell -= dt;
        dwellLook = w.look;
        turn(Math.atan2(w.look[0] - holder.position.x, w.look[2] - holder.position.z), 2.5);
      } else {
        const a = route[w.seg].p;
        const b = route[(w.seg + 1) % route.length].p;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // ease in after a stop (amp ramps the stride and the speed together)
        w.u += (speed * w.amp * dt) / Math.max(0.01, len);
        if (w.u >= 1) {
          w.u = 0;
          w.seg = (w.seg + 1) % route.length;
          const node = route[w.seg];
          if (node.dwell && node.look) {
            w.dwell = node.dwell;
            w.look = node.look;
          }
        }
        const a2 = route[w.seg].p;
        const b2 = route[(w.seg + 1) % route.length].p;
        holder.position.set(a2[0] + (b2[0] - a2[0]) * w.u, 0, a2[1] + (b2[1] - a2[1]) * w.u);
        turn(Math.atan2(b2[0] - a2[0], b2[1] - a2[1]), 4);
        w.phase += ((speed * w.amp * dt) / 1.4) * Math.PI * 2; // ≈1.4 m per stride (two steps)
      }
      w.amp += ((w.dwell > 0 ? 0 : 1) - w.amp) * Math.min(1, dt * 2.5);
      walkPhase = w.phase;
      amp = w.amp;
      holder.updateMatrixWorld(true);
    }

    // ---- torso: breathing, weight shift, gaze (and nods while talking) ----
    const breath = Math.sin(t * 1.6) * 0.012;
    add(bones.Spine2, breath, 0, 0);
    add(bones.Spine1, breath * 0.6, 0, 0);
    if (moving) {
      add(bones.Hips, 0, Math.sin(walkPhase) * 0.06 * amp, 0);
      add(bones.Spine1, breath * 0.6, -Math.sin(walkPhase) * 0.05 * amp, 0);
      rig.root.position.y = rig.rootY + Math.abs(Math.cos(walkPhase)) * 0.025 * amp;
    } else add(bones.Hips, 0, Math.sin(t * 0.23) * 0.02, Math.sin(t * 0.31) * 0.012);
    let headYaw = rig.headYaw;
    let headPitch = rig.headPitch;
    if (dwellLook && bones.Head) {
      // at a stop: look at the car, letting the gaze travel along it
      const hp = bones.Head.getWorldPosition(new THREE.Vector3());
      const local = new THREE.Vector3(dwellLook[0], dwellLook[1], dwellLook[2]).sub(hp).applyAxisAngle(UP, -holder.rotation.y);
      // (the host looks straight at the visitor: only a hint of wander)
      headYaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.7, 0.7) + Math.sin(t * 0.45) * (host ? 0.04 : 0.3);
      headPitch = THREE.MathUtils.clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.35, 0.45);
    }
    const glance = host
      ? Math.sin(t * 0.21) * 0.03
      : moving && !dwellLook
        ? Math.sin(t * 0.4) * 0.15
        : Math.sin(t * 0.17) * 0.12 + Math.sin(t * 0.53) * 0.04;
    const talk = behavior === 'talk' ? pulse(t, 5.5, 0.4, 3.4) : host ? host.talk * (1 - amp) : 0;
    const nod = talk * Math.sin(t * 4.2) * 0.07;
    add(bones.Neck, headPitch * 0.4 + nod * 0.4, (headYaw + glance) * 0.4, 0);
    add(bones.Head, headPitch * 0.6 + nod, (headYaw + glance) * 0.6, 0);

    if (behavior === 'idle') return; // static arm pose from the setup

    // ---- limbs: reset to the bind pose, then aim for this frame ----
    for (const [b, q] of bind) b.quaternion.copy(q);
    const fwd = new THREE.Vector3(Math.sin(holder.rotation.y), 0, Math.cos(holder.rotation.y));
    const side = new THREE.Vector3().crossVectors(UP, fwd);
    const upV = UP;
    // host: she presents the piece with the arm on its side (never reaching across her body)
    const pointSgn = host ? (host.pointAt.x - holder.position.x) * side.x + (host.pointAt.z - holder.position.z) * side.z >= 0 ? 1 : -1 : 0;
    for (const [L, sgn] of [['Left', 1], ['Right', -1]] as const) {
      const arm = bones[`${L}Arm`];
      const fore = bones[`${L}ForeArm`];
      const hand = bones[`${L}Hand`];
      if (!arm || !fore || !hand) continue;
      const r = restArms(def.arms, fwd, side, sgn);
      let upper = r.upper;
      let foreDir = r.fore;
      if (moving) {
        // arm swing opposite to the leg on the same side, blended with the standing pose
        const sw = -0.32 * Math.sin(walkPhase + (sgn > 0 ? 0 : Math.PI));
        const swingU = DOWN.clone().multiplyScalar(Math.cos(sw)).addScaledVector(fwd, Math.sin(sw)).addScaledVector(side, sgn * 0.12).normalize();
        upper = v(r.upper, swingU, amp);
        foreDir = v(r.fore, swingU.clone().addScaledVector(fwd, 0.35).normalize(), amp);
        if (host && sgn === pointSgn && host.point > 0.01) {
          // host: presents the piece she's talking about (open palm, a little low: presenting, not aiming)
          const sh = arm.getWorldPosition(new THREE.Vector3());
          const at = host.pointAt.clone().sub(sh).setY(Math.min(host.pointAt.y - sh.y, 0.4)).normalize();
          // stay in front of / beside her: never toward her back
          const back = at.dot(fwd);
          if (back < 0.15) at.addScaledVector(fwd, 0.15 - back).normalize();
          const open = at.clone().addScaledVector(DOWN, 0.35).normalize();
          upper = v(upper, open, host.point * 0.85);
          foreDir = v(foreDir, at, host.point);
        } else if (host && talk > 0.01 && (sgn === -pointSgn || host.point < 0.01) && (sgn < 0 || host.point > 0.01)) {
          // host: the free hand gestures in front of her while she speaks (the right one when not presenting)
          const g = talk * (0.6 + 0.4 * Math.sin(t * 2.7));
          const out = side.clone().multiplyScalar(sgn);
          upper = v(upper, DOWN.clone().addScaledVector(fwd, 0.4).addScaledVector(out, 0.14), g * 0.8);
          foreDir = v(foreDir, fwd.clone().multiplyScalar(0.8).addScaledVector(upV, 0.35 + 0.15 * Math.sin(t * 5.1)).addScaledVector(out, 0.12), g);
        }
        if (host) {
          // keep the arms clear of her hips and coat: the upper arm always a little away from the body,
          // the forearm beside the body unless it's well in front of her
          const out = side.clone().multiplyScalar(sgn);
          upper = clearOf(upper, out, 0.17);
          foreDir = clearOf(foreDir, out, foreDir.dot(fwd) > 0.45 ? -0.2 : 0.1);
        }
      } else if (behavior === 'talk' && sgn < 0) {
        // right hand gestures while speaking
        const g = talk * (0.6 + 0.4 * Math.sin(t * 2.7));
        upper = v(r.upper, DOWN.clone().addScaledVector(fwd, 0.4).addScaledVector(side, -0.12), g * 0.8);
        foreDir = v(r.fore, fwd.clone().multiplyScalar(0.8).addScaledVector(upV, 0.35 + 0.15 * Math.sin(t * 5.1)).addScaledVector(side, -0.15), g);
      } else if (behavior === 'photo') {
        // both hands up holding the phone in front of the face; lowered now and then
        const up = 1 - pulse(t, 9, 5.5, 2.6);
        const holdU = DOWN.clone().multiplyScalar(0.55).addScaledVector(fwd, 0.75).addScaledVector(side, sgn * 0.2);
        const holdF = upV.clone().multiplyScalar(0.7).addScaledVector(fwd, 0.5).addScaledVector(side, -sgn * 0.45);
        upper = v(r.upper, holdU, up);
        foreDir = v(r.fore, holdF, up);
      } else if (behavior === 'point' && sgn < 0) {
        // right arm points at the target every few seconds
        const p = pulse(t, 7, 1.2, 2.6);
        const sh = arm.getWorldPosition(new THREE.Vector3());
        const at = new THREE.Vector3(...def.lookAt).sub(sh).normalize();
        upper = v(r.upper, at, p);
        foreDir = v(r.fore, at, p);
      }
      aimBone(arm, fore, upper);
      aimBone(fore, hand, foreDir);
    }
    if (moving && amp > 0.01) {
      for (const [L, off] of [['Left', 0], ['Right', Math.PI]] as const) {
        const up = bones[`${L}UpLeg`];
        const leg = bones[`${L}Leg`];
        const foot = bones[`${L}Foot`];
        if (!up || !leg || !foot) continue;
        const ph = walkPhase + off;
        // gait: thigh swings ±24°; the knee flexes up to ~60° in mid-swing (the leg passing
        // forward under the body) and stays slightly bent (~12°) while it carries the weight
        const th = 0.42 * Math.sin(ph) * amp; // thigh swing (+ forward)
        const swing = Math.max(0, Math.cos(ph + 0.35)); // > 0 while the leg travels forward
        const bend = (1.05 * swing * swing + 0.2) * amp;
        aimBone(up, leg, DOWN.clone().multiplyScalar(Math.cos(th)).addScaledVector(fwd, Math.sin(th)));
        const sh = th - bend;
        aimBone(leg, foot, DOWN.clone().multiplyScalar(Math.cos(sh)).addScaledVector(fwd, Math.sin(sh)));
      }
    }
  });

  return (
    <primitive object={rig.holder}>
      {brain && <HostTag height={def.height} />}
    </primitive>
  );
}

/** Name tag floating over the host's head (so she can't be mistaken for a visitor); dots while she speaks. */
function HostTag({ height }: { height: number }) {
  // A plain DOM element placed every frame, not drei's <Html>: <Html> runs its own React
  // root and unmounts it synchronously, which React reports as an error whenever the tag
  // unmounts during a render (in development that's every mount: StrictMode remounts).
  const gl = useThree((s) => s.gl);
  const anchor = useRef<THREE.Group>(null);
  const tag = useMemo(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;top:0;left:0;z-index:19;pointer-events:none;will-change:transform;';
    el.innerHTML =
      '<div class="flex select-none items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-[0.18em] text-white/90 backdrop-blur-sm">' +
      '<span class="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"></span>' +
      `<span>${HOST.name.toUpperCase()}</span>` +
      '<span data-dots class="hidden gap-0.5" aria-hidden="true">' +
      [0, 1, 2].map((i) => `<span class="h-1 w-1 animate-pulse rounded-full bg-white/80" style="animation-delay:${i * 0.18}s"></span>`).join('') +
      '</span></div>';
    return el;
  }, []);

  useEffect(() => {
    const parent = gl.domElement.parentElement;
    if (!parent) return;
    parent.appendChild(tag);
    const dots = tag.querySelector<HTMLElement>('[data-dots]')!;
    // the dots show while she speaks
    const sync = (speaking: boolean) => {
      dots.classList.toggle('hidden', !speaking);
      dots.classList.toggle('flex', speaking);
    };
    sync(useShowroomStore.getState().hostSpeaking);
    const unsub = useShowroomStore.subscribe((s, prev) => {
      if (s.hostSpeaking !== prev.hostSpeaking) sync(s.hostSpeaking);
    });
    return () => {
      unsub();
      tag.remove();
    };
  }, [gl, tag]);

  // follow her head on screen; hidden outside Explore and when she's behind the camera
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const a = anchor.current;
    if (!a) return;
    a.getWorldPosition(p).project(camera);
    const visible = useShowroomStore.getState().mode === 'explore' && p.z < 1 && Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2;
    tag.style.display = visible ? '' : 'none';
    if (!visible) return;
    const x = (p.x * 0.5 + 0.5) * size.width;
    const y = (-p.y * 0.5 + 0.5) * size.height;
    tag.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
  });

  return <group ref={anchor} position={[0, height + 0.16, 0]} />;
}

/** All visitors on the square. */
export function Npcs() {
  // fewer visitors on the lowest tier (each one is a skinned, animated mesh)
  const lean = useShowroomStore((s) => selectTier(s) === 'performance');
  const npcs = activeNpcs();
  return (
    <group name="npcs">
      {(lean ? npcs.slice(0, Math.ceil(npcs.length / 2)) : npcs).map((n) => (
        <AssetErrorBoundary key={n.id} fallback={null}>
          <Suspense fallback={null}>
            <Npc def={n} />
          </Suspense>
        </AssetErrorBoundary>
      ))}
      {/* the showroom host walks with the visitor on every quality tier */}
      <AssetErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <Npc def={HOST_NPC} />
        </Suspense>
      </AssetErrorBoundary>
    </group>
  );
}
