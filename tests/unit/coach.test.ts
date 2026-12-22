import { describe, expect, it } from 'vitest';
import { getTrack } from '@/drive/trackInstance';
import { COACH_DECEL, cornerSpeed, DriveCoach, findCorners, type CoachEvent, type CoachInput } from '@/drive/coach';

const track = getTrack();
const base: CoachInput = { dt: 0.15, speed: 0, s: 0, offTrack: false, wrongWay: false, assist: false, lapTime: null };

/** Drive the coach along the lap at a constant speed from `s0` for `seconds`; collect what it says. */
function run(coach: DriveCoach, s0: number, speed: number, seconds: number, extra: Partial<CoachInput> = {}) {
  const said: CoachEvent[] = [];
  let s = s0;
  for (let t = 0; t < seconds; t += base.dt) {
    s = (s + speed * base.dt) % track.length;
    const e = coach.update({ ...base, ...extra, speed, s });
    if (e) said.push(e);
  }
  return said;
}

describe('driving coach', () => {
  const corners = findCorners(track);

  it('finds the bends of the Giro di Vallemira (both ways, the tightest a left-hander)', () => {
    expect(corners.length).toBeGreaterThanOrEqual(6);
    expect(corners.some((c) => c.dir === 'left')).toBe(true);
    expect(corners.some((c) => c.dir === 'right')).toBe(true);
    const tightest = corners.reduce((a, b) => (b.radius < a.radius ? b : a));
    expect(tightest.dir).toBe('left');
    expect(tightest.radius).toBeLessThan(40);
  });

  it('warns to brake when arriving at a corner far too fast — and in time to stop for it', () => {
    // the first bend after the long straight through the start line
    const bend = corners[0];
    const coach = new DriveCoach(track, corners);
    run(coach, 0, 0, 1); // settle the start-up state
    const v = 50; // 180 km/h
    let s = (bend.start - 260 + track.length) % track.length;
    let warnedAt: number | null = null;
    let hard = false;
    for (let t = 0; t < 260 / v && warnedAt === null; t += base.dt) {
      s = (s + v * base.dt) % track.length;
      const e = coach.update({ ...base, speed: v, s });
      if (e?.kind === 'brake' && e.corner === bend) {
        warnedAt = s;
        hard = e.hard;
      }
    }
    expect(warnedAt).not.toBeNull();
    expect(hard).toBe(true);
    // early enough to brake down to the bend's speed before it begins
    const dist = (bend.start - warnedAt! + track.length) % track.length;
    const vc = cornerSpeed(bend.radius);
    expect(dist).toBeGreaterThan((v * v - vc * vc) / (2 * COACH_DECEL));
  });

  it('stays quiet at a sensible corner speed', () => {
    const coach = new DriveCoach(track, corners);
    run(coach, 0, 0, 1);
    const c = corners[0];
    const v = cornerSpeed(c.radius) * 0.95;
    const said = run(coach, (c.start - 150 + track.length) % track.length, v, 150 / v);
    expect(said.filter((e) => e.kind === 'brake')).toHaveLength(0);
  });

  it('helps back from the grass, then suggests a reset when stuck', () => {
    const coach = new DriveCoach(track, corners);
    const off = run(coach, 100, 5, 2, { offTrack: true });
    expect(off.map((e) => e.kind)).toContain('offTrack');
    const stuck = run(coach, 100, 0.5, 8, { offTrack: true });
    expect(stuck.map((e) => e.kind)).toContain('stuckOff');
  });

  it('says each thing once per excursion onto the grass, however long the car sits there', () => {
    const coach = new DriveCoach(track, corners);
    const kinds = run(coach, 100, 0.5, 40, { offTrack: true, assist: true }).map((e) => e.kind);
    expect(kinds.filter((k) => k === 'offTrack')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'stuckOff')).toHaveLength(1);
    expect(kinds).not.toContain('traction');
    // back on the asphalt for a while, then off again: one new remark
    run(coach, 100, 15, 3);
    expect(run(coach, 160, 10, 2, { offTrack: true }).map((e) => e.kind)).toContain('offTrack');
  });

  it('calls out driving the wrong way', () => {
    const coach = new DriveCoach(track, corners);
    expect(run(coach, 50, 10, 3, { wrongWay: true }).map((e) => e.kind)).toContain('wrongWay');
  });

  it('says milestones only once, with a pause between remarks', () => {
    const coach = new DriveCoach(track, corners);
    const cruise = run(coach, 0, 20, 12, { lapTime: 5 }).map((e) => e.kind);
    expect(cruise.filter((k) => k === 'moving')).toHaveLength(1);
    expect(cruise.filter((k) => k === 'timing')).toHaveLength(1);
    // the straight from the start line: flat out once past 200 km/h
    const fast = run(coach, 0, 60, 3, { lapTime: 9 }).map((e) => e.kind);
    expect(fast.filter((k) => k === 'fast')).toHaveLength(1);
    expect(run(coach, 0, 60, 3, { lapTime: 12 }).filter((e) => e.kind === 'fast')).toHaveLength(0);
  });
});
