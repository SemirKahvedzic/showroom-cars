// Phase 2 end-to-end tests: real UI clicks + scene-level and pixel-level assertions.
//
//   npm run dev   (or npm run build && npm start)
//   node tests/phase2.e2e.mjs [baseUrl] [--shots dir]
//
// Requires Playwright (`npx playwright install chromium`). Uses the GPU via ANGLE/D3D11
// on Windows; on Linux CI pass --swiftshader (slow but works).
import { chromium } from 'playwright';
import fs from 'node:fs';
import sharp from 'sharp';

const BASE = process.argv[2]?.startsWith('http') ? process.argv[2] : 'http://localhost:3000';
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const GL_ARGS = process.argv.includes('--swiftshader')
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
const CAR = 'argento';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const browser = await chromium.launch({ args: GL_ARGS });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(e.message));
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

await page.goto(`${BASE}/showroom?debug&quality=balanced`);
await page.waitForFunction(() => !document.querySelector('[role=status]'), null, { timeout: 180000 });
await page.waitForFunction((id) => window.__showroom?.vehicles?.getController(id), CAR, { timeout: 60000 });

// ---------- helpers ----------
const snap = () => page.evaluate((id) => window.__showroom.vehicles.getController(id).snapshot(), CAR);
const store = (fn, ...a) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.__showroom.store.getState(), a), [fn, a]);
const click = (control) => page.click(`[data-control="${control}"]`);
const waitMode = (m, t = 12000) => page.waitForFunction((m) => window.__showroom.store.getState().mode === m, m, { timeout: t });
/** World-space AABB (min/max) of a named node subtree. */
const nodeBox = (name) =>
  page.evaluate(([id, name]) => {
    const c = window.__showroom.vehicles.getController(id);
    let node = null;
    c.registry.root.traverse((o) => { if (!node && o.name === name) node = o; });
    const B = new (Object.getPrototypeOf(c.registry.lights.headBeam.position).constructor)(); // Vector3 ctor
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    node.updateWorldMatrix(true, true);
    node.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 7) {
        B.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        c.registry.root.worldToLocal(B); // model space
        [B.x, B.y, B.z].forEach((v, k) => { min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v); });
      }
    });
    return { min, max };
  }, [CAR, name]);
/** Model-space position of a node's origin (its pivot). */
const nodePivot = (name) =>
  page.evaluate(([id, name]) => {
    const c = window.__showroom.vehicles.getController(id);
    let node = null;
    c.registry.root.traverse((o) => { if (!node && o.name === name) node = o; });
    node.updateWorldMatrix(true, false);
    return c.registry.root.worldToLocal(node.getWorldPosition(c.registry.lights.headBeam.position.clone())).toArray();
  }, [CAR, name]);
/** Freeze the camera at a model-space viewpoint (rig idles in 'transition' with no flight). */
const freezeView = (eye, target, fov = 45) =>
  page.evaluate(([id, eye, target, fov]) => {
    const { camera, store, vehicles } = window.__showroom;
    store.getState().setMode('transition');
    const c = vehicles.getController(id);
    camera.fov = fov; camera.updateProjectionMatrix();
    camera.position.copy(c.toWorld(eye));
    camera.lookAt(c.toWorld(target));
  }, [CAR, eye, target, fov]);
/** Screen-space rectangle around a model-space point. */
const project = (p, half = 26) =>
  page.evaluate(([id, p, half]) => {
    const { camera, vehicles } = window.__showroom;
    camera.updateMatrixWorld();
    const v = vehicles.getController(id).toWorld(p).project(camera);
    const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight;
    return { x: Math.round(x - half), y: Math.round(y - half / 2), width: half * 2, height: half };
  }, [CAR, p, half]);
/** Mean RGB of a screen region. */
const regionRGB = async (clip) => {
  const buf = await page.screenshot({ clip });
  const { channels } = await sharp(buf).stats();
  return channels.slice(0, 3).map((c) => c.mean);
};
/** Waits until the car's animations/fades reached the current state (event-driven, max 8 s). */
const settle = async () => {
  const t = Date.now();
  await page.waitForFunction(
    (id) => {
      const { store, vehicles } = window.__showroom;
      const s = store.getState().cars[id];
      return !s || vehicles.getController(id).isSettled(s);
    },
    CAR,
    { timeout: 8000, polling: 'raf' },
  );
  await page.waitForTimeout(120); // let one more frame render for pixel checks
  return Date.now() - t;
};
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const restoreInspect = async () => {
  await store('s.inspectVehicle(a[0])', CAR);
  await waitMode('inspect');
};

// ---------- 0. select the first car via UI ----------
await page.getByRole('tab', { name: /Argento/ }).click();
await waitMode('inspect');
await page.waitForSelector('[data-testid="car-control-panel"]');
const caps = (await snap()).caps;
check('control panel shows for car 1 with model capabilities', caps.parts.length === 4 && caps.interior, JSON.stringify(caps.parts));
check('unsupported rear doors reported, not faked', (await page.textContent('[data-testid="car-control-panel"]')).includes('Rear doors unavailable'));
await shot('00-inspect');

// ---------- 1. doors / hood / trunk ----------
for (const [part, node, axisCheck] of [
  ['driverDoor', 'BodyDoorLColor1', (a, b) => b.max[1] - a.max[1] > 0.4],
  ['passengerDoor', 'BodyDoorRColor1', (a, b) => b.max[1] - a.max[1] > 0.4],
  ['hood', 'BodyHood', (a, b) => b.max[1] - a.max[1] > 0.3],
  ['trunk', 'BodyRearPanelsColor1', (a, b) => b.max[1] - a.max[1] > 0.3],
]) {
  const closed = await nodeBox(node);
  const pivotClosed = await nodePivot(node);
  await click(part);
  const openMs = await settle();
  const s1 = await snap();
  const open = await nodeBox(node);
  check(`${part} opens (UI button) to configured angle`, Math.abs(Math.abs(s1.parts[part]) - Math.abs({ driverDoor: 68, passengerDoor: 68, hood: 48, trunk: 42 }[part])) < 0.5, `${s1.parts[part].toFixed(1)}° (settled in ${openMs} ms; configured ${{ driverDoor: 1300, passengerDoor: 1300, hood: 1400, trunk: 1400 }[part]} ms)`);
  check(`${part} moved in 3D around its hinge (top edge rises)`, axisCheck(closed, open), `top y ${closed.max[1].toFixed(2)} → ${open.max[1].toFixed(2)}`);
  const pivotOpen = await nodePivot(node);
  const pivotShift = Math.hypot(...pivotOpen.map((v, i) => v - pivotClosed[i]));
  check(`${part} rotates about its own hinge pivot (pivot fixed)`, pivotShift < 1e-4, `pivot (${pivotClosed.map((v) => v.toFixed(3)).join(', ')}) shift ${(pivotShift * 1000).toFixed(3)} mm`);
  if (part === 'driverDoor') {
    await freezeView([3.6, 1.6, 2.6], [0.6, 0.7, 0]);
    await shot('01-driver-door-open');
    await restoreInspect();
  }
  await click(part);
  await settle();
  const back = await nodeBox(node);
  check(`${part} closes again`, Math.abs((await snap()).parts[part]) < 0.01 && Math.abs(back.max[1] - closed.max[1]) < 0.005);
}

// interruption: reverse mid-way — record the angle every frame and require a smooth trace
const runTrace = () => page.evaluate(async (id) => {
  const { store, vehicles } = window.__showroom;
  const c = vehicles.getController(id);
  const out = [];
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  store.getState().togglePart(id, 'driverDoor', true);
  // reverse mid-way: as soon as the door passes ~30° (event-driven, not a fixed delay)
  while (c.doors.snapshot().driverDoor < 30) { await frame(); out.push([performance.now(), c.doors.snapshot().driverDoor]); }
  store.getState().togglePart(id, 'driverDoor');
  const t1 = performance.now();
  while (performance.now() - t1 < 1800) { await frame(); out.push([performance.now(), c.doors.snapshot().driverDoor]); }
  return out;
}, CAR);
let trace, attempts = 0;
do {
  attempts++;
  trace = await runTrace();
  // precondition: the reversal happened mid-way (a GPU stall can jump past it in one frame)
  if (Math.max(...trace.map((x) => x[1])) < 60) break;
  await settle();
} while (attempts < 4);
const angles = trace.map((s) => s[1]);
const peak = Math.max(...angles);
// continuity in time: |Δangle| ≤ peak angular speed × Δt (+ one frame of slack)
const vmax = (68 * Math.PI) / 2 / 1.3; // deg/s for a sine-eased 68° over 1.3 s
const worst = Math.max(...trace.slice(1).map(([t, a], i) => Math.abs(a - trace[i][1]) - vmax * ((t - trace[i][0]) / 1000) - 3));
check('interrupted door reverses smoothly from its current angle and closes', peak > 10 && peak < 67 && angles.at(-1) < 0.01 && worst <= 0, `peak ${peak.toFixed(1)}°, worst excess over max speed ${worst.toFixed(1)}°, end ${angles.at(-1).toFixed(2)}°, ${trace.length} frames, attempts ${attempts}`);
for (let i = 0; i < 7; i++) await click('driverDoor'); // odd count → ends open
await settle();
const spam = (await snap()).parts.driverDoor;
const stateOpen = await store('return s.cars[a[0]].parts.driverDoor', CAR);
check('rapid repeated commands settle consistently with state', stateOpen === true && Math.abs(spam - 68) < 0.5, `state open=${stateOpen}, angle ${spam.toFixed(1)}°`);
await click('driverDoor');
await settle();

// ---------- 2. head / tail / dashboard / cabin lights ----------
await freezeView([0.9, 0.95, 5.0], [0.3, 0.62, 2.2], 30);
const headRect = await project([0.55, 0.66, 2.2]);
const headOff = await regionRGB(headRect);
await store('s.toggleLight(a[0], "headlights", true)', CAR);
await settle();
const headOn = await regionRGB(headRect);
const sh = await snap();
check('headlights: emissive material + localized beam on', sh.lamps.head > 5.5 && sh.lights.headBeam > 25, `emissive ${sh.lamps.head.toFixed(2)}, beam ${sh.lights.headBeam.toFixed(1)}`);
check('headlights visibly brighter in render', headOn[2] - headOff[2] > 6, `blue ${headOff[2].toFixed(1)} → ${headOn[2].toFixed(1)}`);
await shot('02-headlights');
const othersDark = sh.lamps.tail === 0 && sh.lamps.indicatorLeft === 0 && sh.lamps.dashboard === 0;
check('only headlight meshes lit (tail/indicator/dash untouched)', othersDark);

await freezeView([-0.6, 1.5, -5.4], [0, 0.95, -1.55], 30);
const tailRect = await project([0.45, 0.96, -1.6]);
const tailOff = await regionRGB(tailRect);
await store('s.toggleLight(a[0], "taillights", true)', CAR);
await settle();
const tailOn = await regionRGB(tailRect);
const st2 = await snap();
check('taillights: emissive + red glow light on', st2.lamps.tail > 3 && st2.lights.tailGlow > 1.4, `emissive ${st2.lamps.tail.toFixed(2)}`);
check('taillights visibly redder in render', tailOn[0] - tailOff[0] > 6, `red ${tailOff[0].toFixed(1)} → ${tailOn[0].toFixed(1)}`);
await shot('03-taillights');

await store('s.toggleLight(a[0], "dashboard", true); s.toggleLight(a[0], "cabin", true)', CAR);
await settle();
const sd = await snap();
check('dashboard display + cabin light on', sd.lamps.dashboard > 2 && sd.lights.cabin > 0.8, `dash ${sd.lamps.dashboard.toFixed(2)}, cabin ${sd.lights.cabin.toFixed(2)}`);
await restoreInspect();
for (const c of ['headlights', 'taillights', 'dashboard', 'cabin']) await click(c);
await settle();
const offAll = await snap();
const lightState = await store('const c=s.cars[a[0]]; return [c.headlights,c.taillights,c.dashboard,c.cabin]', CAR);
check('UI toggles switch all lights off again', offAll.lamps.head === 0 && offAll.lamps.tail === 0 && offAll.lamps.dashboard === 0 && offAll.lights.cabin === 0, `state ${JSON.stringify(lightState)} lamps ${JSON.stringify(offAll.lamps)} cabin ${offAll.lights.cabin}`);

// ---------- 3. turn signals ----------
/** Samples lit state for `ms` and returns transition counts + overlap info. */
const sampleBlinkOnce = (ms) =>
  page.evaluate(async ([id, ms]) => {
    const c = window.__showroom.vehicles.getController(id);
    const out = { left: [], right: [], t: [], gap: [] };
    const t0 = performance.now();
    let last = t0, maxGap = 0;
    while (performance.now() - t0 < ms) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      out.left.push(c.indicators.lit.left);
      out.right.push(c.indicators.lit.right);
      out.t.push(now);
      out.gap.push(now - last);
      maxGap = Math.max(maxGap, now - last);
      last = now;
    }
    const riseIdx = (a) => a.flatMap((v, i) => (i > 0 && v && !a[i - 1] ? [i] : []));
    // Every observed rising edge must sit on the 1/1.5 s grid (within the frame gap that preceded it).
    const period = 1000 / 1.5;
    const onGrid = (a) => {
      const r = riseIdx(a);
      return r.slice(1).every((idx, k) => {
        const dt = out.t[idx] - out.t[r[k]];
        const err = Math.abs(dt - Math.round(dt / period) * period);
        return Math.round(dt / period) >= 1 && err <= out.gap[idx] + out.gap[r[k]] + 40;
      });
    };
    const duty = (a) => a.filter(Boolean).length / a.length;
    return {
      frames: out.left.length, maxGap: Math.round(maxGap),
      leftRises: riseIdx(out.left).length, rightRises: riseIdx(out.right).length,
      leftOn: out.left.some(Boolean), rightOn: out.right.some(Boolean),
      leftGrid: onGrid(out.left), rightGrid: onGrid(out.right),
      leftDuty: +duty(out.left).toFixed(2), rightDuty: +duty(out.right).toFixed(2),
      together: out.left.every((v, i) => v === out.right[i]),
    };
  }, [CAR, ms]);
const sampleBlink = async (ms) => {
  let r, tries = 0;
  do { r = await sampleBlinkOnce(ms); r.tries = ++tries; } while (r.maxGap > 400 && tries < 4); // precondition: frames dense enough
  return r;
};

await click('indicatorLeft');
await page.waitForFunction((id) => window.__showroom.vehicles.getController(id).indicators.mode === 'left', CAR);
let b = await sampleBlink(4000);
check('left indicator blinks at 1.5 Hz (edges on the 667 ms grid, ~55 % duty), right stays off', b.leftRises >= 2 && b.leftRises <= 7 && b.leftGrid && b.leftDuty > 0.35 && b.leftDuty < 0.75 && !b.rightOn, `${b.leftRises} flashes / 4 s, duty ${b.leftDuty}, ${b.frames} frames, max gap ${b.maxGap} ms, tries ${b.tries}`);
await freezeView([1.6, 0.95, 4.6], [0.7, 0.62, 2.2], 28);
const indRect = await project([0.74, 0.665, 2.2], 22);
const litNow = () => page.evaluate((id) => window.__showroom.vehicles.getController(id).indicators.lit.left, CAR);
const capture = async (want) => {
  for (let i = 0; i < 6; i++) {
    await page.waitForFunction(([id, want]) => window.__showroom.vehicles.getController(id).indicators.lit.left === want, [CAR, want]);
    const rgb = await regionRGB(indRect);
    if ((await litNow()) === want) return rgb; // lamp state unchanged across the capture
  }
  return null;
};
const indOn = await capture(true);
const indOff = await capture(false);
check('front-left indicator visibly amber when lit', indOn && indOff && indOn[0] - indOff[0] > 8 && indOn[0] - indOn[2] > indOff[0] - indOff[2], indOn && indOff ? `R ${indOff[0].toFixed(0)}→${indOn[0].toFixed(0)}` : 'could not capture a stable frame');
await page.waitForFunction((id) => window.__showroom.vehicles.getController(id).indicators.lit.left, CAR);
await shot('04-indicator-left');
await restoreInspect();

await click('indicatorRight');
await page.waitForFunction((id) => window.__showroom.vehicles.getController(id).indicators.mode === 'right', CAR);
b = await sampleBlink(3000);
check('right indicator replaces left (1.5 Hz grid)', b.rightRises >= 2 && b.rightGrid && !b.leftOn, `${b.rightRises} flashes, duty ${b.rightDuty}, left lit: ${b.leftOn}, ${b.frames} frames, max gap ${b.maxGap} ms, tries ${b.tries}`);

await click('hazard');
await page.waitForFunction((id) => window.__showroom.vehicles.getController(id).indicators.mode === 'both', CAR);
b = await sampleBlink(3000);
check('hazard: both sides blink in sync (1.5 Hz grid)', b.leftRises >= 2 && b.rightRises >= 2 && b.together && b.leftGrid, `L${b.leftRises}/R${b.rightRises}, in sync: ${b.together}, ${b.frames} frames, max gap ${b.maxGap} ms, tries ${b.tries}`);
await click('hazard');
await page.waitForFunction((id) => window.__showroom.vehicles.getController(id).indicators.mode === 'right', CAR);
b = await sampleBlink(2500);
check('hazard off restores the previously selected right indicator', b.rightRises >= 1 && b.rightGrid && !b.leftOn, `${b.rightRises} flashes, left lit: ${b.leftOn}, ${b.frames} frames, max gap ${b.maxGap} ms, tries ${b.tries}`);
await click('hazard');
await click('signalsOff');
b = await sampleBlink(1500);
check('signals OFF clears indicator and hazard', !b.leftOn && !b.rightOn && (await store('const c=s.cars[a[0]]; return !c.hazard && c.indicator==="off"', CAR)));

// ---------- 4. steering ----------
const flBox0 = await nodeBox('WheelFrontL');
await click('steerLeft');
await settle();
let ss = await snap();
const flBox1 = await nodeBox('WheelFrontL');
check('steer left: both front wheels turn left (Ackermann: inner > outer)', ss.wheelSteerDeg.fl > 25 && ss.wheelSteerDeg.fr > 15 && ss.wheelSteerDeg.fl > ss.wheelSteerDeg.fr, JSON.stringify(ss.wheelSteerDeg));
check('steering wheel follows (ratio 9:1, counter-clockwise for left)', Math.abs(ss.steeringWheelDeg - ss.steerDeg * 9) < 1 && ss.steeringWheelDeg > 200, `${ss.steeringWheelDeg.toFixed(0)}°`);
const c0 = [(flBox0.min[0] + flBox0.max[0]) / 2, (flBox0.min[2] + flBox0.max[2]) / 2];
const c1 = [(flBox1.min[0] + flBox1.max[0]) / 2, (flBox1.min[2] + flBox1.max[2]) / 2];
check('wheel rotates about its steering axis (centre stays put, footprint changes)', Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) < 0.04 && flBox1.max[2] - flBox1.min[2] !== flBox0.max[2] - flBox0.min[2], `centre shift ${(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) * 100).toFixed(1)} cm`);
const rearBefore = await nodeBox('WheelRearL');
await click('steerRight');
await settle();
ss = await snap();
check('steer right: wheels + steering wheel turn right', ss.wheelSteerDeg.fr < -25 && ss.wheelSteerDeg.fl < -15 && ss.steeringWheelDeg < -200, JSON.stringify(ss.wheelSteerDeg));
const rearAfter = await nodeBox('WheelRearL');
check('rear wheels do not steer', JSON.stringify(rearBefore) === JSON.stringify(rearAfter));
await click('steerCenter');
await settle();
ss = await snap();
check('center steering returns to 0°', Math.abs(ss.steerDeg) < 0.2 && Math.abs(ss.steeringWheelDeg) < 2, `${ss.steerDeg.toFixed(2)}°`);

// ---------- 5. enter / exit car ----------
await store('s.toggleLight(a[0], "headlights", true); s.setSteer(a[0], 1); s.setIndicator(a[0], "left")', CAR);
await page.waitForTimeout(300);
await click('enterCar');
await waitMode('interior', 15000);
const inside = await page.evaluate((id) => {
  const { camera, vehicles, store } = window.__showroom;
  const c = vehicles.getController(id);
  const eye = c.toWorld(c.def.interior.eye);
  const local = c.registry.root.worldToLocal(camera.position.clone());
  return { dist: camera.position.distanceTo(eye), local: local.toArray(), door: store.getState().cars[id].parts.driverDoor, occupied: store.getState().occupiedCarId };
}, CAR);
check('ENTER CAR: camera at the driver eye point', inside.dist < 0.01, `Δ ${(inside.dist * 100).toFixed(2)} cm`);
check('camera inside the cabin volume (model space)', Math.abs(inside.local[0]) < 0.6 && inside.local[1] > 0.6 && inside.local[1] < 1.12 && inside.local[2] > -0.5 && inside.local[2] < 1.2, inside.local.map((v) => v.toFixed(2)).join(', '));
check('driver door opened for entry', inside.door === true && inside.occupied === CAR);
await page.waitForTimeout(500);
await shot('05-interior-forward');

// look around (drag) — limited yaw
const canvas = await page.locator('canvas').boundingBox();
const cx = canvas.x + canvas.width / 2, cy = canvas.y + canvas.height / 2;
const q0 = await page.evaluate(() => window.__showroom.camera.quaternion.toArray());
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let i = 0; i < 20; i++) await page.mouse.move(cx + i * 14, cy + i * 2);
await page.mouse.up();
await page.waitForTimeout(300);
const q1 = await page.evaluate(() => window.__showroom.camera.quaternion.toArray());
check('interior look-around responds to drag', q0.some((v, i) => Math.abs(v - q1[i]) > 0.05));
await shot('06-interior-look-left');
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let i = 0; i < 40; i++) await page.mouse.move(cx - i * 40, cy, { steps: 1 });
await page.mouse.up();
const stillAtEye = await page.evaluate((id) => {
  const { camera, vehicles } = window.__showroom;
  const c = vehicles.getController(id);
  return camera.position.distanceTo(c.toWorld(c.def.interior.eye));
}, CAR);
check('look-around stays at the eye point (rotation only, yaw clamped)', stillAtEye < 0.01);
await shot('06-interior-look-right');

await click('exitCar');
await waitMode('inspect', 15000);
const outside = await page.evaluate((id) => {
  const { camera, vehicles, store } = window.__showroom;
  const c = vehicles.getController(id);
  const local = c.registry.root.worldToLocal(camera.position.clone());
  const s = store.getState();
  return { local: local.toArray(), occupied: s.occupiedCarId, car: s.cars[id] };
}, CAR);
const outDist = Math.hypot(outside.local[0], outside.local[2]);
check('EXIT CAR: exterior orbit restored outside the car', outside.occupied === null && outDist > 3, `distance ${outDist.toFixed(2)} m`);
check('interaction state preserved across enter/exit', outside.car.headlights && outside.car.steer === 1 && outside.car.indicator === 'left' && outside.car.parts.driverDoor === true);
await shot('07-after-exit');

// Esc exits, and a closed door is opened for exit then restored
await click('enterCar');
await waitMode('interior', 15000);
await click('driverDoor'); // close the door while seated
await settle();
await page.keyboard.press('Escape');
await waitMode('inspect', 15000);
await settle();
const esc = await store('return { occ: s.occupiedCarId, door: s.cars[a[0]].parts.driverDoor }', CAR);
check('Esc exits interior; door closed inside is reopened for exit and closed again', esc.occ === null && esc.door === false, JSON.stringify(esc));

// ---------- 6. reset ----------
await click('resetCar');
await settle();
const rs = await snap();
check('reset interactions restores defaults', Object.values(rs.parts).every((a) => Math.abs(a) < 0.01) && Math.abs(rs.steerDeg) < 0.3 && rs.lamps.head === 0 && !rs.indicators.left && !rs.indicators.right);

// ---------- 7. isolation + errors ----------
const isolated = await page.evaluate(() => {
  const s = window.__showroom.store.getState();
  return Object.keys(s.cars).every((k) => k === 'argento');
});
check('interaction state isolated to car 1', isolated);
check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await browser.close();
process.exit(failed.length ? 1 : 0);
