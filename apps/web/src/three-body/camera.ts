import type { Vec3 } from "./physics";

export interface Camera {
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
  readonly target: Vec3;
}

export interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly scale: number;
  readonly visible: boolean;
}

export const DEFAULT_CAMERA: Camera = {
  yaw: 0.65,
  pitch: 0.35,
  distance: 35,
  target: { x: 0, y: 0, z: 0 },
};

export const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export const rotateCamera = (camera: Camera, deltaX: number, deltaY: number): Camera => ({
  ...camera,
  yaw: camera.yaw + deltaX * 0.006,
  pitch: clamp(camera.pitch + deltaY * 0.006, -1.45, 1.45),
});

export const zoomCamera = (camera: Camera, deltaY: number): Camera => ({
  ...camera,
  distance: clamp(camera.distance * Math.exp(deltaY * 0.001), 8, 160),
});

export const panCamera = (
  camera: Camera,
  deltaX: number,
  deltaY: number,
  viewportHeight: number,
): Camera => {
  const cosineYaw = Math.cos(camera.yaw);
  const sineYaw = Math.sin(camera.yaw);
  const cosinePitch = Math.cos(camera.pitch);
  const sinePitch = Math.sin(camera.pitch);
  const right: Vec3 = { x: cosineYaw, y: 0, z: sineYaw };
  const up: Vec3 = {
    x: sinePitch * sineYaw,
    y: cosinePitch,
    z: -sinePitch * cosineYaw,
  };
  const worldUnitsPerPixel = (camera.distance / Math.max(viewportHeight, 1)) * 1.2;

  return {
    ...camera,
    target: {
      x:
        camera.target.x -
        right.x * deltaX * worldUnitsPerPixel +
        up.x * deltaY * worldUnitsPerPixel,
      y:
        camera.target.y -
        right.y * deltaX * worldUnitsPerPixel +
        up.y * deltaY * worldUnitsPerPixel,
      z:
        camera.target.z -
        right.z * deltaX * worldUnitsPerPixel +
        up.z * deltaY * worldUnitsPerPixel,
    },
  };
};

export const projectPoint = (
  point: Vec3,
  camera: Camera,
  width: number,
  height: number,
): ProjectedPoint => {
  const relative = {
    x: point.x - camera.target.x,
    y: point.y - camera.target.y,
    z: point.z - camera.target.z,
  };
  const cosineYaw = Math.cos(camera.yaw);
  const sineYaw = Math.sin(camera.yaw);
  const cosinePitch = Math.cos(camera.pitch);
  const sinePitch = Math.sin(camera.pitch);
  const x = cosineYaw * relative.x + sineYaw * relative.z;
  const z = -sineYaw * relative.x + cosineYaw * relative.z;
  const y = cosinePitch * relative.y - sinePitch * z;
  const cameraZ = sinePitch * relative.y + cosinePitch * z;
  const depth = camera.distance - cameraZ;
  const visible = depth > 0.2;
  const focalLength = Math.min(width, height) * 0.9;
  const pointScale = visible ? focalLength / depth : 0;

  return {
    x: width / 2 + x * pointScale,
    y: height / 2 - y * pointScale,
    depth,
    scale: pointScale,
    visible,
  };
};
