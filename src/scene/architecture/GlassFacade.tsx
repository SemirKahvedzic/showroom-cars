'use client';
import { useMemo } from 'react';
import { useMaterials } from '../materials/MaterialsProvider';
import { GlassPane } from './GlassPane';

export interface FacadeOpening {
  from: number;
  to: number;
  height: number;
}

interface FacadeProps {
  /** Axis the facade runs along. 'x' → wall at z = fixed, 'z' → wall at x = fixed. */
  axis: 'x' | 'z';
  fixed: number;
  from: number;
  to: number;
  height: number;
  /** Target mullion spacing (adjusted to divide the length evenly). */
  spacing: number;
  transoms?: number[];
  openings?: FacadeOpening[];
}

const MULLION_W = 0.09;
const MULLION_D = 0.2;

/** Floor-to-ceiling glass wall with black metal mullions/transoms. */
export function GlassFacade({ axis, fixed, from, to, height, spacing, transoms = [], openings = [] }: FacadeProps) {
  const m = useMaterials();

  const { mullions, glass, transomSegs } = useMemo(() => {
    const length = to - from;
    const bays = Math.max(1, Math.round(length / spacing));
    const step = length / bays;
    const inOpening = (p: number, pad = 0) => openings.some((o) => p > o.from - pad && p < o.to + pad);

    const mullions: number[] = [];
    for (let i = 0; i <= bays; i++) {
      const p = from + i * step;
      if (!inOpening(p, 0.3)) mullions.push(p);
    }
    for (const o of openings) mullions.push(o.from, o.to);

    // Glass segments: full height except where an opening cuts the lower part.
    const glass: { a: number; b: number; y0: number; y1: number }[] = [];
    let cursor = from;
    for (const o of [...openings].sort((p, q) => p.from - q.from)) {
      glass.push({ a: cursor, b: o.from, y0: 0, y1: height });
      glass.push({ a: o.from, b: o.to, y0: o.height, y1: height });
      cursor = o.to;
    }
    glass.push({ a: cursor, b: to, y0: 0, y1: height });

    // Transoms run the full length; ones below an opening head are split around it.
    const transomSegs: { a: number; b: number; y: number }[] = [];
    for (const y of [...transoms, 0.04, height - 0.04]) {
      let c = from;
      for (const o of openings) {
        if (y < o.height) {
          // this transom would cross the doorway: split it
          transomSegs.push({ a: c, b: o.from, y });
          c = o.to;
        }
      }
      transomSegs.push({ a: c, b: to, y });
    }
    for (const o of openings) transomSegs.push({ a: o.from, b: o.to, y: o.height });
    return { mullions, glass, transomSegs };
  }, [from, to, spacing, height, transoms, openings]);

  const place = (along: number, y: number): [number, number, number] =>
    axis === 'x' ? [along, y, fixed] : [fixed, y, along];
  const dims = (alongSize: number, h: number, depth: number): [number, number, number] =>
    axis === 'x' ? [alongSize, h, depth] : [depth, h, alongSize];

  return (
    <group>
      {glass.map((g, i) => (
        <GlassPane
          key={`g${i}`}
          width={g.b - g.a}
          height={g.y1 - g.y0}
          position={place((g.a + g.b) / 2, (g.y0 + g.y1) / 2)}
          rotation-y={axis === 'z' ? Math.PI / 2 : 0}
        />
      ))}
      {mullions.map((p, i) => (
        <mesh key={`m${i}`} material={m.metalBlack} position={place(p, height / 2)} castShadow>
          <boxGeometry args={dims(MULLION_W, height, MULLION_D)} />
        </mesh>
      ))}
      {transomSegs.map((t, i) => (
        <mesh key={`t${i}`} material={m.metalBlack} position={place((t.a + t.b) / 2, t.y)} castShadow>
          <boxGeometry args={dims(t.b - t.a, 0.08, MULLION_D * 0.9)} />
        </mesh>
      ))}
    </group>
  );
}
