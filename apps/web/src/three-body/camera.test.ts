import { describe, expect, test } from "bun:test";

import { DEFAULT_CAMERA, panCamera, projectPoint, rotateCamera, zoomCamera } from "./camera";
import type { Camera } from "./camera";

const camera: Camera = {
  ...DEFAULT_CAMERA,
  yaw: 0,
  pitch: 0,
  distance: 10,
  target: { x: 0, y: 0, z: 0 },
};

describe("camera projection", () => {
  test("projects the target to the viewport center", () => {
    const point = projectPoint({ x: 0, y: 0, z: 0 }, camera, 800, 600);

    expect(point.x).toBe(400);
    expect(point.y).toBe(300);
  });

  test("projects a point in front of the camera", () => {
    const point = projectPoint({ x: 1, y: 0, z: 0 }, camera, 800, 600);

    expect(point.x).toBeGreaterThan(400);
    expect(point.visible).toBe(true);
  });

  test("rotation changes the projected position", () => {
    const position = { x: 1, y: 2, z: 3 };
    const before = projectPoint(position, camera, 800, 600);
    const after = projectPoint(position, rotateCamera(camera, 100, 0), 800, 600);

    expect(after.x).not.toBe(before.x);
  });

  test("clamps the pitch", () => {
    expect(rotateCamera(camera, 0, 10000).pitch).toBeLessThanOrEqual(1.45);
  });

  test("clamps zoom to the allowed range", () => {
    expect(zoomCamera(camera, -100000).distance).toBe(8);
    expect(zoomCamera(camera, 100000).distance).toBe(160);
  });

  test("panning moves the camera target", () => {
    const panned = panCamera(camera, 10, 0, 600);

    expect(panned.target.x).not.toBe(0);
  });

  test("marks points behind the camera as invisible", () => {
    const point = projectPoint({ x: 0, y: 0, z: 20 }, camera, 800, 600);

    expect(point.visible).toBe(false);
  });
});
