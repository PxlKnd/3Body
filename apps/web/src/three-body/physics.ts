export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Body {
  readonly id: number;
  readonly mass: number;
  readonly position: Vec3;
  readonly velocity: Vec3;
}

export interface SimulationSettings {
  readonly massMin: number;
  readonly massMax: number;
  readonly speedMin: number;
  readonly speedMax: number;
  readonly resetDistance: number;
  readonly timeScale: number;
}

export const DEFAULT_SETTINGS: SimulationSettings = {
  massMin: 1,
  massMax: 4,
  speedMin: 0.4,
  speedMax: 1.4,
  resetDistance: 80,
  timeScale: 1,
};

export const FIXED_TIME_STEP = 0.008;
export const BODY_COLORS = ["#60a5fa", "#fb923c", "#34d399"] as const;

const GRAVITATIONAL_CONSTANT = 1;
const SOFTENING = 0.35;

const add = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x + b.x,
  y: a.y + b.y,
  z: a.z + b.z,
});

const subtract = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});

const scale = (vector: Vec3, factor: number): Vec3 => ({
  x: vector.x * factor,
  y: vector.y * factor,
  z: vector.z * factor,
});

export const vecLength = (vector: Vec3): number => Math.hypot(vector.x, vector.y, vector.z);

export const vecDistance = (a: Vec3, b: Vec3): number => vecLength(subtract(a, b));

export const bodySpeed = (body: Body): number => vecLength(body.velocity);

const randomUnitVector = (random: () => number): Vec3 => {
  const y = random() * 2 - 1;
  const angle = random() * Math.PI * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));

  return {
    x: radius * Math.cos(angle),
    y,
    z: radius * Math.sin(angle),
  };
};

export const createRandomBodies = (
  settings: SimulationSettings,
  random: () => number = Math.random,
): Body[] => {
  const bodies: Body[] = [];

  for (let id = 0; id < 3; id += 1) {
    let position: Vec3 = { x: 0, y: 0, z: 0 };

    for (let attempt = 0; attempt < 80; attempt += 1) {
      const direction = randomUnitVector(random);
      const radius = 6 + random() * 6;
      position = scale(direction, radius);

      if (bodies.every((body) => vecDistance(position, body.position) >= 2.5)) {
        break;
      }
    }

    const mass = settings.massMin + random() * (settings.massMax - settings.massMin);
    const speed = settings.speedMin + random() * (settings.speedMax - settings.speedMin);

    bodies.push({
      id,
      mass,
      position,
      velocity: scale(randomUnitVector(random), speed),
    });
  }

  const totalMass = bodies.reduce((sum, body) => sum + body.mass, 0);
  const center = bodies.reduce(
    (sum, body) => add(sum, scale(body.position, body.mass / totalMass)),
    { x: 0, y: 0, z: 0 },
  );

  return bodies.map((body) => ({
    ...body,
    position: subtract(body.position, center),
  }));
};

const accelerationsAt = (bodies: Body[], positions: Vec3[]): Vec3[] => {
  const accelerations: Vec3[] = bodies.map(() => ({ x: 0, y: 0, z: 0 }));

  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const delta = subtract(positions[j]!, positions[i]!);
      const distanceSquared =
        delta.x * delta.x + delta.y * delta.y + delta.z * delta.z + SOFTENING * SOFTENING;
      const inverseDistance = 1 / Math.sqrt(distanceSquared);
      const inverseDistanceCubed = inverseDistance * inverseDistance * inverseDistance;
      const factor = GRAVITATIONAL_CONSTANT * inverseDistanceCubed;

      accelerations[i] = add(accelerations[i]!, scale(delta, factor * bodies[j]!.mass));
      accelerations[j] = add(accelerations[j]!, scale(delta, -factor * bodies[i]!.mass));
    }
  }

  return accelerations;
};

export const integrateBodies = (bodies: Body[], dt: number): Body[] => {
  if (dt === 0) {
    return bodies.map((body) => ({ ...body }));
  }

  const positions = bodies.map((body) => body.position);
  const accelerations = accelerationsAt(bodies, positions);
  const halfVelocities = bodies.map((body, index) =>
    add(body.velocity, scale(accelerations[index]!, dt / 2)),
  );
  const nextPositions = bodies.map((body, index) =>
    add(body.position, scale(halfVelocities[index]!, dt)),
  );
  const nextAccelerations = accelerationsAt(bodies, nextPositions);

  return bodies.map((body, index) => ({
    ...body,
    position: nextPositions[index]!,
    velocity: add(halfVelocities[index]!, scale(nextAccelerations[index]!, dt / 2)),
  }));
};

export const areBodiesFinite = (bodies: Body[]): boolean =>
  bodies.every(
    (body) =>
      Number.isFinite(body.mass) &&
      Number.isFinite(body.position.x) &&
      Number.isFinite(body.position.y) &&
      Number.isFinite(body.position.z) &&
      Number.isFinite(body.velocity.x) &&
      Number.isFinite(body.velocity.y) &&
      Number.isFinite(body.velocity.z),
  );

export const maxPairwiseDistance = (bodies: Body[]): number => {
  let maximum = 0;

  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      maximum = Math.max(maximum, vecDistance(bodies[i]!.position, bodies[j]!.position));
    }
  }

  return maximum;
};

export const isBeyondResetDistance = (bodies: Body[], threshold: number): boolean =>
  maxPairwiseDistance(bodies) > threshold;

export const validateSettings = (settings: SimulationSettings): string | null => {
  if (!Object.values(settings).every((value) => Number.isFinite(value))) {
    return "Bitte alle Werte als endliche Zahlen eingeben.";
  }

  if (settings.massMin <= 0 || settings.massMax < settings.massMin) {
    return "Massen müssen positiv sein und Minimum ≤ Maximum erfüllen.";
  }

  if (settings.speedMin < 0 || settings.speedMax < settings.speedMin) {
    return "Geschwindigkeiten müssen nicht negativ sein und Minimum ≤ Maximum erfüllen.";
  }

  if (settings.resetDistance <= 0) {
    return "Der Reset-Abstand muss positiv sein.";
  }

  if (settings.timeScale <= 0) {
    return "Die Simulationsgeschwindigkeit muss positiv sein.";
  }

  return null;
};
