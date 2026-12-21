import { describe, expect, test } from "bun:test";

import {
  DEFAULT_SETTINGS,
  FIXED_TIME_STEP,
  areBodiesFinite,
  bodySpeed,
  createRandomBodies,
  integrateBodies,
  isBeyondResetDistance,
  maxPairwiseDistance,
  validateSettings,
} from "./physics";
import type { Body, SimulationSettings, Vec3 } from "./physics";

const seededRandom = (seed: number) => {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const makeSettings = (overrides: Partial<SimulationSettings> = {}): SimulationSettings => ({
  ...DEFAULT_SETTINGS,
  ...overrides,
});

const bodyAt = (
  id: number,
  mass: number,
  position: Vec3,
  velocity: Vec3 = { x: 0, y: 0, z: 0 },
): Body => ({ id, mass, position, velocity });

const momentum = (bodies: Body[]): Vec3 =>
  bodies.reduce(
    (sum, body) => ({
      x: sum.x + body.mass * body.velocity.x,
      y: sum.y + body.mass * body.velocity.y,
      z: sum.z + body.mass * body.velocity.z,
    }),
    { x: 0, y: 0, z: 0 },
  );

describe("createRandomBodies", () => {
  test("creates three bodies", () => {
    expect(createRandomBodies(makeSettings(), seededRandom(1))).toHaveLength(3);
  });

  test("keeps masses within the configured range", () => {
    const bodies = createRandomBodies(makeSettings({ massMin: 2, massMax: 3 }), seededRandom(2));

    for (const body of bodies) {
      expect(body.mass).toBeGreaterThanOrEqual(2);
      expect(body.mass).toBeLessThanOrEqual(3);
    }
  });

  test("keeps speeds within the configured range", () => {
    const bodies = createRandomBodies(
      makeSettings({ speedMin: 0.5, speedMax: 0.8 }),
      seededRandom(3),
    );

    for (const body of bodies) {
      expect(bodySpeed(body)).toBeGreaterThanOrEqual(0.5);
      expect(bodySpeed(body)).toBeLessThanOrEqual(0.8);
    }
  });

  test("centers positions on the center of mass", () => {
    const bodies = createRandomBodies(makeSettings(), seededRandom(4));
    const totalMass = bodies.reduce((sum, body) => sum + body.mass, 0);
    const center = bodies.reduce(
      (sum, body) => ({
        x: sum.x + (body.position.x * body.mass) / totalMass,
        y: sum.y + (body.position.y * body.mass) / totalMass,
        z: sum.z + (body.position.z * body.mass) / totalMass,
      }),
      { x: 0, y: 0, z: 0 },
    );

    expect(Math.abs(center.x)).toBeLessThan(1e-9);
    expect(Math.abs(center.y)).toBeLessThan(1e-9);
    expect(Math.abs(center.z)).toBeLessThan(1e-9);
  });

  test("creates different setups for different seeds", () => {
    const first = createRandomBodies(makeSettings(), seededRandom(5));
    const second = createRandomBodies(makeSettings(), seededRandom(6));

    expect(first[0]!.position).not.toEqual(second[0]!.position);
  });

  test("creates only finite values", () => {
    const bodies = createRandomBodies(makeSettings(), seededRandom(7));

    expect(areBodiesFinite(bodies)).toBe(true);
  });
});

describe("integrateBodies", () => {
  test("zero dt leaves the state unchanged", () => {
    const bodies = createRandomBodies(makeSettings(), seededRandom(8));

    expect(integrateBodies(bodies, 0)).toEqual(bodies);
  });

  test("keeps values finite over many steps", () => {
    let bodies = createRandomBodies(makeSettings(), seededRandom(9));

    for (let step = 0; step < 500; step += 1) {
      bodies = integrateBodies(bodies, FIXED_TIME_STEP);
    }

    expect(areBodiesFinite(bodies)).toBe(true);
  });

  test("pulls two bodies toward each other", () => {
    const bodies = [bodyAt(0, 1, { x: -1, y: 0, z: 0 }), bodyAt(1, 1, { x: 1, y: 0, z: 0 })];
    const next = integrateBodies(bodies, 0.01);

    expect(next[0]!.velocity.x).toBeGreaterThan(0);
    expect(next[1]!.velocity.x).toBeLessThan(0);
  });

  test("conserves total momentum", () => {
    const bodies = createRandomBodies(makeSettings(), seededRandom(10));
    const before = momentum(bodies);
    const after = momentum(integrateBodies(bodies, 0.01));

    expect(after.x).toBeCloseTo(before.x, 8);
    expect(after.y).toBeCloseTo(before.y, 8);
    expect(after.z).toBeCloseTo(before.z, 8);
  });
});

describe("reset distance", () => {
  const bodies = [
    bodyAt(0, 1, { x: 0, y: 0, z: 0 }),
    bodyAt(1, 1, { x: 3, y: 4, z: 0 }),
    bodyAt(2, 1, { x: 0, y: 0, z: 12 }),
  ];

  test("computes the largest pairwise distance", () => {
    expect(maxPairwiseDistance(bodies)).toBe(13);
  });

  test("detects a exceeded threshold", () => {
    expect(isBeyondResetDistance(bodies, 10)).toBe(true);
  });

  test("accepts a larger threshold", () => {
    expect(isBeyondResetDistance(bodies, 20)).toBe(false);
  });
});

describe("validateSettings", () => {
  test("accepts the defaults", () => {
    expect(validateSettings(DEFAULT_SETTINGS)).toBeNull();
  });

  test("rejects a non-positive minimum mass", () => {
    expect(validateSettings(makeSettings({ massMin: 0 }))).not.toBeNull();
  });

  test("rejects a reversed mass range", () => {
    expect(validateSettings(makeSettings({ massMin: 3, massMax: 2 }))).not.toBeNull();
  });

  test("rejects a negative minimum speed", () => {
    expect(validateSettings(makeSettings({ speedMin: -1 }))).not.toBeNull();
  });

  test("rejects a reversed speed range", () => {
    expect(validateSettings(makeSettings({ speedMin: 2, speedMax: 1 }))).not.toBeNull();
  });

  test("rejects a non-positive reset distance", () => {
    expect(validateSettings(makeSettings({ resetDistance: 0 }))).not.toBeNull();
  });

  test("rejects a non-positive time scale", () => {
    expect(validateSettings(makeSettings({ timeScale: 0 }))).not.toBeNull();
  });

  test("rejects non-finite values", () => {
    expect(validateSettings(makeSettings({ massMin: Number.NaN }))).not.toBeNull();
  });
});
