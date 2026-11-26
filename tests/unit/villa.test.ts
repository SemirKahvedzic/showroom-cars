import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setActiveVenueId } from '@/config/venueState';
import { activeVehicles, getVehicle } from '@/config/vehicles';
import { activeArt, mountOf } from '@/config/gallery';
import { activeNpcs } from '@/config/npcs';
import { activeVenue } from '@/config/venues';
import { HALL, POOL, PORTALS, VILLA_START } from '@/config/villa';
import { PLAYER_RADIUS } from '@/config/showroom';
import { buildColliders, resolveCollisions } from '@/scene/camera/collision';

/** Walk in small steps from a to b like the explore camera does; returns where the walker ends up. */
function walk(from: [number, number], to: [number, number]) {
  const colliders = buildColliders();
  const p = { x: from[0], z: from[1] };
  const steps = 400;
  for (let i = 1; i <= steps; i++) {
    p.x += (to[0] - from[0]) / steps;
    p.z += (to[1] - from[1]) / steps;
    resolveCollisions(p, PLAYER_RADIUS, colliders);
  }
  return p;
}

describe('villa venue', () => {
  beforeEach(() => setActiveVenueId('villa'));
  afterEach(() => setActiveVenueId('piazza'));

  it('shows one car — Argento GT on its plinth — and the other cars are not here', () => {
    expect(activeVehicles().map((v) => v.id)).toEqual(['argento']);
    expect(getVehicle('rosso')).toBeNull();
    expect(getVehicle('argento')!.position[2]).toBeLessThan(HALL.maxZ); // inside the hall
  });

  it('hangs the paintings on the walls and keeps the sculptures on plinths inside the hall', () => {
    const art = activeArt().filter((a) => a.kind !== 'product');
    expect(art).toHaveLength(12);
    for (const a of art) {
      const [x, z] = a.position;
      expect(x).toBeGreaterThanOrEqual(HALL.minX);
      expect(x).toBeLessThanOrEqual(HALL.maxX);
      expect(z).toBeGreaterThanOrEqual(HALL.minZ);
      expect(z).toBeLessThanOrEqual(HALL.maxZ);
      expect(mountOf(a)).toBe(a.kind === 'painting' ? 'wall' : 'plinth');
    }
  });

  it('features the bag and the sneakers on the boutique island, with their details', () => {
    const products = activeArt().filter((a) => a.kind === 'product');
    expect(products.map((p) => p.id).sort()).toEqual(['handbag', 'sneakers']);
    for (const p of products) {
      expect(mountOf(p)).toBe('product');
      expect(p.description.length).toBeGreaterThan(60);
      expect(p.facts.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('starts the visitor on the terrace, in the clear', () => {
    const p = { x: VILLA_START.position[0], z: VILLA_START.position[2] };
    resolveCollisions(p, PLAYER_RADIUS, buildColliders());
    expect(Math.hypot(p.x - VILLA_START.position[0], p.z - VILLA_START.position[2])).toBeLessThan(0.01);
  });

  it('lets the visitor in through a portal, but not through the glass between portals', () => {
    for (const x of PORTALS.x) expect(walk([x, 5], [x, -1.5]).z).toBeLessThan(0);
    const between = (PORTALS.x[1] + PORTALS.x[2]) / 2;
    expect(walk([between, 5], [between, -1.5]).z).toBeGreaterThan(HALL.maxZ);
  });

  it('closes the sides and the back of the house with fences', () => {
    for (const x of [-19.5, 19.5]) expect(walk([x, 8], [x, -10]).z).toBeGreaterThan(HALL.maxZ);
  });

  it('keeps the visitor out of the pool and inside the site', () => {
    const p = walk([(POOL.minX + POOL.maxX) / 2, 6], [(POOL.minX + POOL.maxX) / 2, 12]);
    expect(p.z).toBeLessThan(POOL.minZ);
    const far = walk([18, 10], [18, 40]);
    expect(far.z).toBeLessThanOrEqual(activeVenue().walk.maxZ);
  });

  it('has its own visitors, standing clear of the walls', () => {
    const npcs = activeNpcs();
    expect(npcs.length).toBeGreaterThanOrEqual(6);
    for (const n of npcs.filter((m) => m.behavior !== 'walk')) {
      const p = { x: n.position[0], z: n.position[1] };
      const walls = activeVenue().obstacles;
      resolveCollisions(p, 0.2, walls);
      expect(Math.hypot(p.x - n.position[0], p.z - n.position[1])).toBeLessThan(0.3);
    }
  });
});
