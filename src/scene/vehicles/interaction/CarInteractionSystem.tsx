"use client";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as THREE from "three";
import { createPortal, useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { ActionId, CarModelDefinition, PartId } from "@/config/carModel";
import {
  defaultCarState,
  selectCar,
  selectFocusCar,
  useShowroomStore,
} from "@/store/useShowroomStore";
import {
  IconBulb,
  IconDoor,
  IconEnter,
  IconExit,
  IconGaugeDash,
  IconHazard,
  IconHeadlight,
  IconHood,
  IconSignalLeft,
  IconSignalRight,
  IconSteer,
  IconTaillight,
  IconTrunk,
} from "@/ui/icons";
import { isDrivable } from "@/config/drive";
import { requestShadowUpdate } from "../../lighting/shadows";
import { vehicleRegistry } from "../registry";
import { CarController } from "./CarController";

const DEFAULT = defaultCarState();

/**
 * Mounts a CarController for one car instance, drives it from the store every
 * frame and renders the 3D hotspots. Unmount disposes everything it created and
 * restores the model to its loaded state.
 *
 * `inViewer`: the copy of the car in the 3D viewer (src/ui/Viewer3D.tsx). Its
 * dots ride on that copy, so they turn with it; it isn't registered as the
 * car's controller and offers no options that would leave the viewer.
 */
export function CarInteractionSystem({
  carId,
  root,
  def,
  inViewer = false,
}: {
  carId: string;
  root: THREE.Object3D;
  def: CarModelDefinition;
  inViewer?: boolean;
}) {
  const [controller, setController] = useState<CarController | null>(null);

  useEffect(() => {
    const c = new CarController(carId, root, def);
    if (!inViewer) vehicleRegistry.setController(carId, c);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- controller wraps imperative three.js objects
    setController(c);
    return () => {
      if (!inViewer) vehicleRegistry.setController(carId, null);
      c.dispose();
      if (!inViewer) requestShadowUpdate(3);
    };
  }, [carId, root, def, inViewer]);

  // Wall-clock timing: animations keep their configured duration and the blink
  // stays at its frequency even when frames are slow or irregular.
  const last = useRef<number | null>(null);
  useFrame(() => {
    if (!controller) return;
    const now = performance.now();
    const dt =
      last.current === null ? 0 : Math.min(1, (now - last.current) / 1000);
    last.current = now;
    const s = useShowroomStore.getState().cars[carId] ?? DEFAULT;
    controller.update(dt, now / 1000, s);
    if (controller.moving && !inViewer) requestShadowUpdate(1);
  });

  if (!controller) return null;
  if (inViewer) return <Hotspots carId={carId} controller={controller} inViewer />;
  return (
    <>
      <Hotspots carId={carId} controller={controller} />
      <InteriorExit carId={carId} controller={controller} />
    </>
  );
}

/** EXIT button floating above the steering wheel while seated in this car. */
function InteriorExit({
  carId,
  controller,
}: {
  carId: string;
  controller: CarController;
}) {
  const visible = useShowroomStore(
    (s) => s.mode === "interior" && s.occupiedCarId === carId,
  );
  const anchor = controller.registry.anchors.get("ui:exit");
  if (!visible || !anchor) return null;
  return createPortal(
    <Html center zIndexRange={[20, 0]} style={{ pointerEvents: "auto" }}>
      <button
        type="button"
        data-control="exitCarButton"
        aria-label="Exit car"
        title="Exit car (Esc)"
        onClick={() => useShowroomStore.getState().exitCar()}
        className="flex items-center gap-2 rounded-full border border-white/40 bg-black/55 px-4 py-2 text-[11px] tracking-[0.2em] text-white backdrop-blur-sm transition hover:scale-105 hover:border-[var(--accent)] hover:text-[var(--accent)] [&_svg]:h-4 [&_svg]:w-4"
      >
        <IconExit />
        EXIT
      </button>
    </Html>,
    anchor,
  );
}

type Spot = {
  key: string;
  label: string;
  active: boolean;
  icon: ReactNode;
  onClick: () => void;
};

const PART_LABELS: Record<PartId, string> = {
  driverDoor: "Driver door",
  passengerDoor: "Passenger door",
  rearLeftDoor: "Rear left door",
  rearRightDoor: "Rear right door",
  hood: "Front clamshell",
  trunk: "Rear clamshell",
};
const PART_ICON: Partial<Record<PartId, ReactNode>> = {
  driverDoor: <IconDoor />,
  passengerDoor: <IconDoor className="-scale-x-100" />,
  hood: <IconHood />,
  trunk: <IconTrunk />,
};

/**
 * 3D option dots on the car. Shown while the car is focused: the user walked up
 * to it and is looking at it, or is inspecting it. They follow moving parts.
 * While the 3D viewer is open the scene's dots hide (the paused scene would
 * leave them frozen on top of it); the viewer's own copy shows them instead.
 */
function Hotspots({
  carId,
  controller,
  inViewer = false,
}: {
  carId: string;
  controller: CarController;
  inViewer?: boolean;
}) {
  const visible = useShowroomStore((s) =>
    inViewer ? true : !s.viewer && selectFocusCar(s) === carId,
  );
  const car = useShowroomStore(selectCar(carId));
  if (!visible) return null;
  const st = useShowroomStore.getState();
  const caps = controller.registry.caps;

  const extents = carExtents(controller);
  const spots: (Spot & { anchor: THREE.Object3D | undefined })[] = [];
  for (const id of caps.parts) {
    spots.push({
      key: id,
      label: PART_LABELS[id],
      active: !!car.parts[id],
      icon: PART_ICON[id] ?? <IconDoor />,
      onClick: () => st.togglePart(carId, id),
      anchor: controller.registry.anchors.get(`hotspot:${id}`),
    });
  }
  const action = (
    id: ActionId,
    label: string,
    active: boolean,
    icon: ReactNode,
    onClick: () => void,
    ok = true,
  ) => {
    const anchor = controller.registry.anchors.get(`action:${id}`);
    if (anchor && ok)
      spots.push({ key: id, label, active, icon, onClick, anchor });
  };
  action(
    "headlights",
    "Headlights",
    car.headlights,
    <IconHeadlight />,
    () => st.toggleLight(carId, "headlights"),
    caps.headlights,
  );
  action(
    "taillights",
    "Tail lights",
    car.taillights,
    <IconTaillight />,
    () => st.toggleLight(carId, "taillights"),
    caps.taillights,
  );
  action(
    "hazard",
    "Hazard lights",
    car.hazard,
    <IconHazard />,
    () => st.toggleHazard(carId),
    caps.indicators,
  );
  // pressing an active indicator again switches it off (store rule)
  action(
    "indicatorLeft",
    "Left indicator",
    car.indicator === "left",
    <IconSignalLeft />,
    () => st.setIndicator(carId, "left"),
    caps.indicators,
  );
  action(
    "indicatorRight",
    "Right indicator",
    car.indicator === "right",
    <IconSignalRight />,
    () => st.setIndicator(carId, "right"),
    caps.indicators,
  );
  action(
    "dashboard",
    "Dashboard",
    car.dashboard,
    <IconGaugeDash />,
    () => st.toggleLight(carId, "dashboard"),
    caps.dashboard,
  );
  action(
    "cabin",
    "Cabin light",
    car.cabin,
    <IconBulb />,
    () => st.toggleLight(carId, "cabin"),
    caps.cabin,
  );
  // wheel dots: steer toward that side; press again to centre
  action(
    "steerLeft",
    "Steer left",
    car.steer > 0,
    <IconSteer className="-rotate-45" />,
    () => st.setSteer(carId, car.steer > 0 ? 0 : 1),
    caps.steering,
  );
  action(
    "steerRight",
    "Steer right",
    car.steer < 0,
    <IconSteer className="rotate-45" />,
    () => st.setSteer(carId, car.steer < 0 ? 0 : -1),
    caps.steering,
  );
  action(
    "enter",
    "Enter car",
    false,
    <IconEnter />,
    () => st.enterCar(carId),
    caps.interior && !inViewer,
  );

  const driveAnchor = isDrivable(carId) && !inViewer
    ? controller.registry.anchors.get("action:drive")
    : undefined;

  return (
    <>
      {driveAnchor &&
        createPortal(
          // the main call to action: always visible (no facing gate), labelled, with a key hint
          <Html center zIndexRange={[21, 0]} style={{ pointerEvents: "auto" }}>
            <button
              type="button"
              data-hotspot="drive"
              aria-label="Test drive this car (G)"
              title="Test drive on the track (G)"
              onClick={() => st.requestDrive(carId)}
              className="flex items-center gap-2 whitespace-nowrap rounded-full border border-[var(--accent)] bg-black/80 py-1.5 pl-3 pr-1.5 text-[11px] font-semibold tracking-[0.25em] text-[var(--accent)] shadow-[0_4px_18px_rgba(0,0,0,0.55)] backdrop-blur-sm transition hover:scale-105 hover:bg-[var(--accent)] hover:text-black"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden>
                <path d="M7 5l12 7-12 7z" />
              </svg>
              DRIVE
              <kbd className="rounded-md border border-current/40 px-1.5 py-0.5 font-sans text-[9px] tracking-normal opacity-80 [@media(pointer:coarse)]:hidden">
                G
              </kbd>
            </button>
          </Html>,
          driveAnchor,
        )}
      {spots.map((s) =>
        s.anchor ? (
          <Fragment key={s.key}>
            {createPortal(
              <FacingGate
                anchor={s.anchor}
                root={controller.registry.root}
                extents={extents}
              >
                  <button
                    type="button"
                    data-hotspot={s.key}
                    aria-label={s.label}
                    aria-pressed={s.active}
                    title={s.label}
                    onClick={s.onClick}
                    className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 bg-black/90 text-white transition duration-200 hover:scale-110 hover:border-[var(--accent)] hover:text-[var(--accent)] [&_svg]:h-4 [&_svg]:w-4 ${
                      s.active
                        ? "border-black shadow-[0_0_0_1px_rgba(255,255,255,0.35)]"
                        : "border-white/70 shadow-[0_2px_10px_rgba(0,0,0,0.6)]"
                    }`}
                  >
                    {s.icon}
                    {/* current state: a lit dot inside the black circle while the option is on */}
                    {s.active && (
                      <span className="absolute bottom-[3px] right-[3px] h-2 w-2 rounded-full bg-[var(--accent)] shadow-[0_0_6px_rgba(226,183,122,0.95)]" />
                    )}
                  </button>
              </FacingGate>,
              s.anchor,
            )}
          </Fragment>
        ) : null,
      )}
    </>
  );
}

/** Half-size of the car's footprint (model space), taken from its hotspot anchors. */
const extentsCache = new WeakMap<CarController, { hx: number; hz: number }>();
function carExtents(controller: CarController) {
  let e = extentsCache.get(controller);
  if (!e) {
    const { root, anchors } = controller.registry;
    root.updateMatrixWorld(true);
    let hx = 0.5;
    let hz = 0.5;
    const p = new THREE.Vector3();
    for (const [key, a] of anchors) {
      if (key.startsWith("ui:")) continue;
      root.worldToLocal(a.getWorldPosition(p));
      hx = Math.max(hx, Math.abs(p.x));
      hz = Math.max(hz, Math.abs(p.z));
    }
    e = { hx, hz };
    extentsCache.set(controller, e);
  }
  return e;
}

/** Normalised footprint radius below which a hotspot counts as "inside" (cabin, roof) and is always shown. */
const INNER_RADIUS = 0.4;
/** Cosine between the hotspot's outward side and the camera direction below which it hides (slightly past edge-on). */
const HIDE_COS = -0.05;
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Vector3();

/**
 * Hides a hotspot whose side of the car faces away from the camera, so options
 * on the far side don't show "through" the body. Outward direction = normal of
 * the footprint ellipse at the anchor's position; cabin/roof spots stay visible.
 * Runs per frame and only touches the DOM when visibility flips.
 *
 * Must live OUTSIDE <Html>: drei renders Html children in a separate React
 * root, so R3F hooks (useFrame) would throw there. The ref still works across
 * roots, so the per-frame loop here drives the DOM wrapper inside Html.
 */
function FacingGate({
  anchor,
  root,
  extents,
  children,
}: {
  anchor: THREE.Object3D;
  root: THREE.Object3D;
  extents: { hx: number; hz: number };
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef(true);
  const inv = useMemo(() => new THREE.Matrix4(), []);
  useFrame(({ camera }) => {
    const el = ref.current;
    if (!el) return;
    anchor.getWorldPosition(_p);
    inv.copy(root.matrixWorld).invert();
    const local = _n.copy(_p).applyMatrix4(inv);
    const nx = local.x / extents.hx;
    const nz = local.z / extents.hz;
    let visible = true;
    if (Math.hypot(nx, nz) >= INNER_RADIUS) {
      _n.set(nx / extents.hx, 0, nz / extents.hz).transformDirection(
        root.matrixWorld,
      );
      camera.getWorldPosition(_c).sub(_p).normalize();
      visible = _n.dot(_c) > HIDE_COS;
    }
    if (visible === shown.current) return;
    shown.current = visible;
    el.style.opacity = visible ? "1" : "0";
    el.style.pointerEvents = visible ? "auto" : "none";
  });
  return (
    <Html center zIndexRange={[20, 0]} style={{ pointerEvents: "auto" }}>
      <div ref={ref} style={{ transition: "opacity 200ms ease" }}>
        {children}
      </div>
    </Html>
  );
}
