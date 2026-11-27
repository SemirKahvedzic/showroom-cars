'use client';
import { useRef, useState, useSyncExternalStore } from 'react';
import { virtualInput } from '@/scene/camera/virtualInput';
import { useShowroomStore } from '@/store/useShowroomStore';

/** knob travel as a share of the pad's width */
const TRAVEL = 0.38;

const coarseQuery = () => window.matchMedia('(pointer: coarse)');
const subscribe = (cb: () => void) => {
  const mq = coarseQuery();
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/** On-screen walk joystick, shown only on touch-first devices in Explore mode. */
export function TouchJoystick() {
  const isTouch = useSyncExternalStore(subscribe, () => coarseQuery().matches, () => false);
  const mode = useShowroomStore((s) => s.mode);
  const tapToWalk = useShowroomStore((s) => s.walkTouch === 'point');
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const origin = useRef<{ x: number; y: number; id: number; r: number } | null>(null);

  if (!isTouch || mode !== 'explore' || tapToWalk) return null;

  const update = (cx: number, cy: number) => {
    if (!origin.current) return;
    let dx = cx - origin.current.x;
    let dy = cy - origin.current.y;
    const len = Math.hypot(dx, dy);
    if (len > origin.current!.r) {
      dx = (dx / len) * origin.current!.r;
      dy = (dy / len) * origin.current!.r;
    }
    setKnob({ x: dx, y: dy });
    virtualInput.x = dx / origin.current!.r;
    virtualInput.y = -dy / origin.current!.r;
  };
  const release = () => {
    origin.current = null;
    setKnob({ x: 0, y: 0 });
    virtualInput.x = 0;
    virtualInput.y = 0;
  };

  return (
    <div
      className="pointer-events-auto absolute bottom-6 left-6 flex h-[120px] w-[120px] touch-none short:bottom-3 short:left-3 short:h-[88px] short:w-[88px] items-center justify-center rounded-full border border-white/15 bg-black/30 backdrop-blur-sm"
      aria-label="Walk joystick"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        origin.current = { x: r.left + r.width / 2, y: r.top + r.height / 2, id: e.pointerId, r: r.width * TRAVEL };
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => origin.current?.id === e.pointerId && update(e.clientX, e.clientY)}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div
        className="h-12 w-12 rounded-full border border-white/30 bg-white/15 short:h-9 short:w-9"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}
