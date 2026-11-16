import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { CAR_CONCEPT } from '@/config/models/carconcept';
import { FERRARI_458 } from '@/config/models/ferrari458';
import { VEHICLES } from '@/config/vehicles';
import type { CarModelDefinition } from '@/config/carModel';

/** Node names present in the PREPARED GLB (dumped by scripts/inspect-model.mjs). */
const nodesOf = (file: string) =>
  new Set<string>(JSON.parse(fs.readFileSync(`docs/models/${file}`, 'utf8')).nodes.map((n: { name: string }) => n.name));

const referenced = (d: CarModelDefinition) => [
  ...Object.values(d.parts).map((p) => p!.node),
  ...Object.values(d.wheels.nodes),
  ...d.steeringWheel.nodes,
  ...Object.values(d.lamps).flatMap((l) => l?.nodes ?? []),
  ...Object.values(d.actionHotspots).flatMap((a) => (a?.parent ? [a.parent] : [])),
];

describe.each([
  ['CarConcept', CAR_CONCEPT, 'carconcept.inspect.json'],
  ['Ferrari 458', FERRARI_458, 'ferrari.inspect.json'],
])('%s mapping', (_name, def, dump) => {
  it('references only nodes that exist in the prepared model (no guessed names)', () => {
    const nodes = nodesOf(dump);
    const missing = referenced(def).filter((n) => !nodes.has(n));
    expect(missing).toEqual([]);
  });
  it('defines a hotspot for every option and an interior', () => {
    expect(Object.keys(def.actionHotspots).sort()).toEqual(
      ['cabin', 'dashboard', 'enter', 'hazard', 'headlights', 'indicatorLeft', 'indicatorRight', 'steerLeft', 'steerRight', 'taillights'].sort(),
    );
    expect(def.interior.exitButton).toHaveLength(3);
  });
  it('aims the headlight beam forward and down onto the floor', () => {
    const { position: p, target: t } = def.lights.headBeam;
    expect(Math.sign(t[2] - p[2])).toBe(def.forwardZ);
    expect(t[1]).toBeLessThan(p[1]);
  });
});

describe('vehicles', () => {
  it('every car in the showroom is interactive', () => {
    expect(VEHICLES.every((v) => !!v.model)).toBe(true);
  });
});
