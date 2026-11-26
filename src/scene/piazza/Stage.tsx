'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { STAGE } from '@/config/piazza';
import { Bucket, mat4, meterBox } from './facade';
import { ledWallTexture, pressWallTexture } from './textures';
import LED_CLIPS from '../../../public/video/led/clips.json';

/** 16:9 LED wall */
const LED_ASPECT = 6.6 / 3.7;

/** Start the video within this distance of the LED wall (m) … */
const LED_NEAR = 22;
/** … and stop it again beyond this one (hysteresis). */
const LED_FAR = 28;
/** Looking at the wall: angle between view direction and the wall < ~45°. */
const LED_LOOK_COS = 0.7;

/**
 * Plays the Mille Miglia clips (Wikimedia Commons, CC BY / BY-SA — see clips.json)
 * on the LED wall, muted, one after another in a loop — but only while the
 * visitor is near the stage and looking at the screen. Nothing is downloaded
 * before that; until then (and if video can't play) the branded still is shown.
 */
function useLedVideo(material: THREE.MeshBasicMaterial, still: THREE.Texture, screen: THREE.Vector3) {
  const player = useMemo(() => {
    let video: HTMLVideoElement | null = null;
    let tex: THREE.VideoTexture | null = null;
    let index = 0;
    let shown = false;
    const fit = () => {
      if (!video || !tex) return;
      // cover the 16:9 wall: crop wider clips at the sides, taller ones top/bottom
      const a = video.videoWidth / Math.max(1, video.videoHeight);
      if (a > LED_ASPECT) {
        tex.repeat.set(LED_ASPECT / a, 1);
        tex.offset.set((1 - LED_ASPECT / a) / 2, 0);
      } else {
        tex.repeat.set(1, a / LED_ASPECT);
        tex.offset.set(0, (1 - a / LED_ASPECT) / 2);
      }
    };
    const play = () => video?.play().catch(() => undefined);
    const load = (i: number) => {
      if (!video) return;
      index = (i + LED_CLIPS.length) % LED_CLIPS.length;
      video.src = LED_CLIPS[index].src;
      play();
    };
    const onPlaying = () => {
      fit();
      if (!shown && tex) {
        shown = true;
        material.map = tex;
        material.color.setScalar(1.15);
        material.needsUpdate = true;
      }
    };
    const next = () => load(index + 1);
    return {
      active: false,
      /** first call creates the <video> and starts downloading; later calls resume */
      start() {
        this.active = true;
        if (!LED_CLIPS.length) return;
        if (!video) {
          video = document.createElement('video');
          video.muted = true;
          video.defaultMuted = true;
          video.playsInline = true;
          video.setAttribute('playsinline', '');
          video.crossOrigin = 'anonymous';
          video.preload = 'auto';
          tex = new THREE.VideoTexture(video);
          tex.colorSpace = THREE.SRGBColorSpace;
          video.addEventListener('loadedmetadata', fit);
          video.addEventListener('playing', onPlaying);
          video.addEventListener('ended', next);
          video.addEventListener('error', next);
          load(0);
        } else play();
      },
      stop() {
        this.active = false;
        video?.pause();
      },
      /** some browsers block even muted autoplay until the first interaction */
      retry() {
        if (this.active && video?.paused) play();
      },
      dispose() {
        if (video) {
          video.removeEventListener('loadedmetadata', fit);
          video.removeEventListener('playing', onPlaying);
          video.removeEventListener('ended', next);
          video.removeEventListener('error', next);
          video.pause();
          video.removeAttribute('src');
          video.load();
        }
        material.map = still;
        material.color.setScalar(1.5);
        material.needsUpdate = true;
        tex?.dispose();
        video = null;
        tex = null;
        shown = false;
      },
    };
  }, [material, still]);

  useEffect(() => {
    const retry = () => player.retry();
    window.addEventListener('pointerdown', retry);
    return () => {
      window.removeEventListener('pointerdown', retry);
      player.dispose();
    };
  }, [player]);

  // proximity + gaze: start when close and looking at the screen, stop when walking away / turning around
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), to: new THREE.Vector3() }), []);
  useFrame(({ camera }) => {
    const d = camera.position.distanceTo(screen);
    camera.getWorldDirection(tmp.dir);
    const look = tmp.dir.dot(tmp.to.copy(screen).sub(camera.position).normalize());
    if (!player.active && d < LED_NEAR && look > LED_LOOK_COS) player.start();
    else if (player.active && (d > LED_FAR || look < LED_LOOK_COS - 0.35)) player.stop();
  });
}

type StageKey = 'truss' | 'black' | 'deck' | 'skirt' | 'canopy' | 'led' | 'ledFrame' | 'lens' | 'strip' | 'tower' | 'grille';

const T = 0.4; // box-truss section (m)

/**
 * Square box truss along +Y from 0 to `len`: four chords plus zig-zag diagonals
 * and horizontal ties on every face (like real aluminium event truss).
 */
function addTruss(B: Bucket<StageKey>, len: number, m: THREE.Matrix4) {
  const h = T / 2;
  const chord = 0.025;
  const lace = 0.012;
  for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) B.add('truss', new THREE.CylinderGeometry(chord, chord, len, 6), m.clone().multiply(mat4(x, len / 2, z)));
  const n = Math.max(1, Math.round(len / T));
  const step = len / n;
  const diag = Math.hypot(step, T);
  const ang = Math.atan2(T, step);
  for (let i = 0; i < n; i++) {
    const y = i * step + step / 2;
    const flip = i % 2 ? 1 : -1;
    // faces ±Z (diagonal in the XY plane) and ±X (diagonal in the ZY plane)
    for (const s of [-1, 1]) {
      B.add('truss', new THREE.CylinderGeometry(lace, lace, diag, 4), m.clone().multiply(mat4(0, y, s * h)).multiply(new THREE.Matrix4().makeRotationZ(flip * ang)));
      B.add('truss', new THREE.CylinderGeometry(lace, lace, diag, 4), m.clone().multiply(mat4(s * h, y, 0)).multiply(new THREE.Matrix4().makeRotationX(flip * ang)));
    }
    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        B.add('truss', new THREE.CylinderGeometry(lace, lace, T, 4), m.clone().multiply(mat4(0, i * step, s * h)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
        B.add('truss', new THREE.CylinderGeometry(lace, lace, T, 4), m.clone().multiply(mat4(s * h, i * step, 0)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
      }
    }
  }
}

function buildStage() {
  const B = new Bucket<StageKey>();
  const { width: W, depth: D, deck, trussHeight: TH } = STAGE;
  const at = (x: number, y: number, z: number, ry = 0, rx = 0) => mat4(x, y, z, ry, rx);

  // ---- deck: black top, branded skirt, LED strip on the front edge ----
  B.add('deck', meterBox(W, 0.12, D), at(0, deck - 0.06, 0));
  // ---- stairs (front left): x of the flight and its width ----
  const steps = 5;
  const sx = -W / 2 + 1.5;
  const stairW = 1.9;
  // branded skirt only from the stairs to the right edge; behind and left of the stairs plain black
  const xStairs = sx + stairW / 2;
  B.add('skirt', meterBox(W / 2 - xStairs, deck - 0.12, 0.04), at((W / 2 + xStairs) / 2, (deck - 0.12) / 2, D / 2 - 0.02));
  B.add('black', meterBox(xStairs + W / 2, deck - 0.12, 0.04), at((xStairs - W / 2) / 2, (deck - 0.12) / 2, D / 2 - 0.02));
  B.add('black', meterBox(0.04, deck - 0.12, D), at(-W / 2 + 0.02, (deck - 0.12) / 2, 0));
  B.add('black', meterBox(0.04, deck - 0.12, D), at(W / 2 - 0.02, (deck - 0.12) / 2, 0));
  B.add('strip', new THREE.BoxGeometry(W, 0.04, 0.04), at(0, deck - 0.02, D / 2 + 0.02));

  // ---- stairs with handrails (front left) ----
  for (let i = 0; i < steps; i++) {
    const h = (deck / steps) * (i + 1);
    B.add('black', new THREE.BoxGeometry(stairW, h, 0.3), at(sx, h / 2, D / 2 + 0.3 * (steps - i) - 0.15));
  }
  // handrails: 0.95 m above the stair nosings, rising from the foot of the stairs (front) to the deck edge
  const run = 0.3 * steps;
  const zFoot = D / 2 + run;
  const railY = (z: number) => 0.95 + deck * ((zFoot - z) / run);
  for (const s of [-1, 1]) {
    const x = sx + s * 0.97;
    const len = Math.hypot(run, deck);
    const a = Math.atan2(deck, run);
    // cylinder axis (+Y) rotated onto the stair direction: forward −Z while rising +Y
    B.add('truss', new THREE.CylinderGeometry(0.025, 0.025, len + 0.1, 6), at(x, (railY(zFoot) + railY(D / 2)) / 2, D / 2 + run / 2).multiply(new THREE.Matrix4().makeRotationX(a - Math.PI / 2)));
    // posts from the ground to the rail
    for (const z of [zFoot - 0.1, D / 2 + run / 2, D / 2 + 0.1]) {
      const h = railY(z);
      B.add('truss', new THREE.CylinderGeometry(0.02, 0.02, h, 6), at(x, h / 2, z));
    }
  }

  // ---- truss: four towers on base plates, standing just outside the deck corners ----
  const TX = W / 2 + 0.35;
  const TZ = D / 2 + 0.35;
  const posts: [number, number][] = [
    [-TX, -TZ],
    [TX, -TZ],
    [-TX, TZ],
    [TX, TZ],
  ];
  for (const [x, z] of posts) {
    B.add('black', new THREE.BoxGeometry(1.0, 0.05, 1.0), at(x, 0.025, z));
    addTruss(B, TH, at(x, 0, z));
  }
  // top grid: front, back, sides (+ a middle beam for the lights)
  addTruss(B, 2 * TX, at(-TX, TH, TZ).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)));
  addTruss(B, 2 * TX, at(-TX, TH, -TZ).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)));
  addTruss(B, 2 * TX, at(-TX, TH, 0).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)));
  for (const s of [-1, 1]) addTruss(B, 2 * TZ, at(s * TX, TH, -TZ).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));

  // ---- fabric canopy: shallow pitched roof over the grid ----
  const cRun = TZ + 0.5;
  const rise = 0.9;
  const slope = Math.hypot(cRun, rise);
  const ang = Math.atan2(rise, cRun);
  for (const s of [-1, 1]) B.add('canopy', new THREE.PlaneGeometry(2 * TX + 1.0, slope), at(0, TH + 0.35 + rise / 2, (s * cRun) / 2, 0, -Math.PI / 2 + s * ang));
  for (const s of [-1, 1]) B.add('canopy', meterBox(2 * TX + 1.0, 0.35, 0.06), at(0, TH + 0.2, s * (TZ + 0.5)));

  // ---- LED wall with a black frame, branded back wall ----
  B.add('ledFrame', new THREE.BoxGeometry(7.0, 4.0, 0.25), at(0, deck + 3.1, -D / 2 + 0.55));
  B.add('led', new THREE.PlaneGeometry(6.6, 3.7), at(0, deck + 3.1, -D / 2 + 0.68));
  B.add('tower', meterBox(W - 0.5, TH - deck - 0.3, 0.15), at(0, deck + (TH - deck - 0.3) / 2, -D / 2 + 0.25));

  // ---- line-array speakers hung from the front corners, subs on the deck ----
  for (const s of [-1, 1]) {
    // flown speaker: clear of the corner tower, hanging in front of the front truss on a fly-bar
    const lx = s * (TX - 1.35);
    const lz = TZ + 0.75; // array centre, in front of the truss face (TZ + 0.2)
    const barY = TH - 0.62;
    // two outrigger arms from the truss front face + vertical hang rods to the fly-bar
    for (const dx of [-0.38, 0.38]) {
      B.add('truss', new THREE.BoxGeometry(0.05, 0.05, lz - TZ - 0.1), at(lx + dx, TH - 0.18, (TZ + 0.2 + lz) / 2));
      B.add('truss', new THREE.CylinderGeometry(0.012, 0.012, TH - 0.18 - barY, 6), at(lx + dx, (TH - 0.18 + barY) / 2, lz));
    }
    B.add('black', new THREE.BoxGeometry(1.0, 0.07, 0.6), at(lx, barY, lz));
    // one speaker per side, tilted slightly down toward the audience
    const y = barY - 0.36;
    B.add('black', new THREE.BoxGeometry(0.9, 0.6, 0.55), at(lx, y, lz, 0, 0.12));
    B.add('grille', new THREE.PlaneGeometry(0.82, 0.52), at(lx, y - 0.03, lz + 0.278, 0, 0.12));
    B.add('black', new THREE.BoxGeometry(1.1, 0.75, 0.8), at(s * (W / 2 - 0.9), deck + 0.375, D / 2 - 0.6));
    B.add('grille', new THREE.PlaneGeometry(1.0, 0.65), at(s * (W / 2 - 0.9), deck + 0.375, D / 2 - 0.19));
  }

  // ---- moving-head fixtures hanging under the front and middle truss ----
  const heads: [number, number][] = [];
  for (const z of [TZ, 0]) for (const x of [-3.9, -1.3, 1.3, 3.9]) heads.push([x, z]);
  for (const [x, z] of heads) {
    B.add('black', new THREE.BoxGeometry(0.32, 0.14, 0.32), at(x, TH - 0.28, z));
    B.add('black', new THREE.BoxGeometry(0.36, 0.3, 0.06), at(x, TH - 0.48, z - 0.14));
    B.add('black', new THREE.BoxGeometry(0.36, 0.3, 0.06), at(x, TH - 0.48, z + 0.14));
    B.add('black', new THREE.CylinderGeometry(0.13, 0.15, 0.36, 14), at(x, TH - 0.6, z).multiply(new THREE.Matrix4().makeRotationX(0.45)));
    B.add('lens', new THREE.CircleGeometry(0.11, 14), at(x, TH - 0.76, z + 0.08).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.45)));
  }

  return { geos: B.merge(), heads };
}

/** Event stage: box-truss frame with canopy, LED wall, line arrays and moving heads (beams visible at dusk). */
export function Stage() {
  const { deck, trussHeight: TH } = STAGE;
  const res = useMemo(() => {
    const { geos, heads } = buildStage();
    const led = ledWallTexture();
    const press = pressWallTexture(true);
    press.repeat.set(1 / 3, 1 / 3);
    const skirt = pressWallTexture(false);
    skirt.repeat.set(1 / 4, 1 / 1.2);
    // soft additive light shafts from the moving heads
    const beamGeo = new THREE.ConeGeometry(1.1, TH - 0.8, 24, 1, true);
    beamGeo.translate(0, -(TH - 0.8) / 2, 0);
    const mats: Record<StageKey, THREE.Material> = {
      truss: new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.9, roughness: 0.32 }),
      black: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.55, metalness: 0.2 }),
      deck: new THREE.MeshStandardMaterial({ color: '#1c1c1e', roughness: 0.8 }),
      skirt: new THREE.MeshStandardMaterial({ map: skirt, roughness: 0.85 }),
      canopy: new THREE.MeshStandardMaterial({ color: '#f1efea', roughness: 0.7, side: THREE.DoubleSide }),
      led: new THREE.MeshBasicMaterial({ map: led, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }),
      ledFrame: new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.4, metalness: 0.5 }),
      lens: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5, 4), toneMapped: false }),
      strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 1.3), toneMapped: false }),
      tower: new THREE.MeshStandardMaterial({ map: press, roughness: 0.7 }),
      grille: new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.95 }),
    };
    const beam = new THREE.MeshBasicMaterial({ color: '#ffd8a8', transparent: true, opacity: 0.025, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    return { geos, heads, textures: [led, press, skirt], mats, beam, beamGeo };
  }, [TH]);
  // world position of the LED wall (stage frame → square)
  const ledWorld = useMemo(
    () =>
      new THREE.Vector3(0, deck + 3.1, -STAGE.depth / 2 + 0.68)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), STAGE.yaw)
        .add(new THREE.Vector3(STAGE.position[0], 0, STAGE.position[1])),
    [deck],
  );
  useLedVideo(res.mats.led as THREE.MeshBasicMaterial, res.textures[0], ledWorld);
  useEffect(
    () => () => {
      res.geos.forEach((g) => g.dispose());
      res.textures.forEach((t) => t.dispose());
      Object.values(res.mats).forEach((m) => m.dispose());
      res.beam.dispose();
      res.beamGeo.dispose();
    },
    [res],
  );
  return (
    <group name="stage" position={[STAGE.position[0], 0, STAGE.position[1]]} rotation-y={STAGE.yaw}>
      {[...res.geos].map(([k, g]) => (
        <mesh key={k} geometry={g} material={res.mats[k]} castShadow={k !== 'led' && k !== 'lens' && k !== 'strip'} receiveShadow />
      ))}
      {/* light shafts: front heads aim down-stage, middle heads at the presenter spot */}
      {res.heads.map(([x, z], i) => (
        <mesh key={i} geometry={res.beamGeo} material={res.beam} position={[x, TH - 0.7, z]} rotation-x={z > 0 ? 0.35 : 0.1} rotation-z={x * -0.04} scale={[1, (TH - deck * 0.2) / TH, 1]} />
      ))}
    </group>
  );
}
