'use client';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type * as THREE from 'three';
import { createPortal, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { ActionId, CarModelDefinition, PartId } from '@/config/carModel';
import { defaultCarState, selectCar, selectFocusCar, useShowroomStore } from '@/store/useShowroomStore';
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
} from '@/ui/icons';
import { requestShadowUpdate } from '../../lighting/Lighting';
import { vehicleRegistry } from '../registry';
import { CarController } from './CarController';

const DEFAULT = defaultCarState();

/**
 * Mounts a CarController for one car instance, drives it from the store every
 * frame and renders the 3D hotspots. Unmount disposes everything it created and
 * restores the model to its loaded state.
 */
export function CarInteractionSystem({ carId, root, def }: { carId: string; root: THREE.Object3D; def: CarModelDefinition }) {
  const [controller, setController] = useState<CarController | null>(null);

  useEffect(() => {
    const c = new CarController(carId, root, def);
    vehicleRegistry.setController(carId, c);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- controller wraps imperative three.js objects
    setController(c);
    return () => {
      vehicleRegistry.setController(carId, null);
      c.dispose();
      requestShadowUpdate(3);
    };
  }, [carId, root, def]);

  // Wall-clock timing: animations keep their configured duration and the blink
  // stays at its frequency even when frames are slow or irregular.
  const last = useRef<number | null>(null);
  useFrame(() => {
    if (!controller) return;
    const now = performance.now();
    const dt = last.current === null ? 0 : Math.min(1, (now - last.current) / 1000);
    last.current = now;
    const s = useShowroomStore.getState().cars[carId] ?? DEFAULT;
    controller.update(dt, now / 1000, s);
    if (controller.moving) requestShadowUpdate(1);
  });

  if (!controller) return null;
  return (
    <>
      <Hotspots carId={carId} controller={controller} />
      <InteriorExit carId={carId} controller={controller} />
    </>
  );
}

/** EXIT button floating above the steering wheel while seated in this car. */
function InteriorExit({ carId, controller }: { carId: string; controller: CarController }) {
  const visible = useShowroomStore((s) => s.mode === 'interior' && s.occupiedCarId === carId);
  const anchor = controller.registry.anchors.get('ui:exit');
  if (!visible || !anchor) return null;
  return createPortal(
    <Html center zIndexRange={[20, 0]} style={{ pointerEvents: 'auto' }}>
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

type Spot = { key: string; label: string; active: boolean; icon: ReactNode; onClick: () => void };

const PART_LABELS: Record<PartId, string> = {
  driverDoor: 'Driver door',
  passengerDoor: 'Passenger door',
  rearLeftDoor: 'Rear left door',
  rearRightDoor: 'Rear right door',
  hood: 'Front clamshell',
  trunk: 'Rear clamshell',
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
 */
function Hotspots({ carId, controller }: { carId: string; controller: CarController }) {
  const visible = useShowroomStore((s) => selectFocusCar(s) === carId);
  const car = useShowroomStore(selectCar(carId));
  if (!visible) return null;
  const st = useShowroomStore.getState();
  const caps = controller.registry.caps;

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
  const action = (id: ActionId, label: string, active: boolean, icon: ReactNode, onClick: () => void, ok = true) => {
    const anchor = controller.registry.anchors.get(`action:${id}`);
    if (anchor && ok) spots.push({ key: id, label, active, icon, onClick, anchor });
  };
  action('headlights', 'Headlights', car.headlights, <IconHeadlight />, () => st.toggleLight(carId, 'headlights'), caps.headlights);
  action('taillights', 'Tail lights', car.taillights, <IconTaillight />, () => st.toggleLight(carId, 'taillights'), caps.taillights);
  action('hazard', 'Hazard lights', car.hazard, <IconHazard />, () => st.toggleHazard(carId), caps.indicators);
  // pressing an active indicator again switches it off (store rule)
  action('indicatorLeft', 'Left indicator', car.indicator === 'left', <IconSignalLeft />, () => st.setIndicator(carId, 'left'), caps.indicators);
  action('indicatorRight', 'Right indicator', car.indicator === 'right', <IconSignalRight />, () => st.setIndicator(carId, 'right'), caps.indicators);
  action('dashboard', 'Dashboard', car.dashboard, <IconGaugeDash />, () => st.toggleLight(carId, 'dashboard'), caps.dashboard);
  action('cabin', 'Cabin light', car.cabin, <IconBulb />, () => st.toggleLight(carId, 'cabin'), caps.cabin);
  // wheel dots: steer toward that side; press again to centre
  action('steerLeft', 'Steer left', car.steer > 0, <IconSteer className="-rotate-45" />, () => st.setSteer(carId, car.steer > 0 ? 0 : 1), caps.steering);
  action('steerRight', 'Steer right', car.steer < 0, <IconSteer className="rotate-45" />, () => st.setSteer(carId, car.steer < 0 ? 0 : -1), caps.steering);
  action('enter', 'Enter car', false, <IconEnter />, () => st.enterCar(carId), caps.interior);

  return (
    <>
      {spots.map((s) =>
        s.anchor ? (
          <Fragment key={s.key}>
            {createPortal(
              <Html center zIndexRange={[20, 0]} style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  data-hotspot={s.key}
                  aria-label={s.label}
                  aria-pressed={s.active}
                  title={s.label}
                  onClick={s.onClick}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 bg-black/90 text-white transition duration-200 hover:scale-110 hover:border-[var(--accent)] hover:text-[var(--accent)] [&_svg]:h-4 [&_svg]:w-4 ${
                    s.active ? 'border-black shadow-[0_0_0_1px_rgba(255,255,255,0.35)]' : 'border-white/70 shadow-[0_2px_10px_rgba(0,0,0,0.6)]'
                  }`}
                >
                  {s.icon}
                  {/* current state: a lit dot inside the black circle while the option is on */}
                  {s.active && (
                    <span className="absolute bottom-[3px] right-[3px] h-2 w-2 rounded-full bg-[var(--accent)] shadow-[0_0_6px_rgba(226,183,122,0.95)]" />
                  )}
                </button>
              </Html>,
              s.anchor,
            )}
          </Fragment>
        ) : null,
      )}
    </>
  );
}
