import { clamp, projectPoint } from "./camera";
import type { Camera, ProjectedPoint } from "./camera";
import { BODY_COLORS } from "./physics";
import type { Body, Vec3 } from "./physics";

const drawSegment = (
  context: CanvasRenderingContext2D,
  start: ProjectedPoint,
  end: ProjectedPoint,
) => {
  if (!start.visible || !end.visible) {
    return;
  }

  context.beginPath();
  context.moveTo(start.x, start.y);
  context.lineTo(end.x, end.y);
  context.stroke();
};

const drawAxes = (
  context: CanvasRenderingContext2D,
  camera: Camera,
  width: number,
  height: number,
) => {
  const length = 18;
  const axes: { vector: Vec3; color: string; label: string }[] = [
    { vector: { x: 1, y: 0, z: 0 }, color: "#f87171", label: "X" },
    { vector: { x: 0, y: 1, z: 0 }, color: "#4ade80", label: "Y" },
    { vector: { x: 0, y: 0, z: 1 }, color: "#60a5fa", label: "Z" },
  ];

  context.lineWidth = 1;
  context.font = "12px system-ui";

  for (const axis of axes) {
    const negative = projectPoint(
      {
        x: -axis.vector.x * length,
        y: -axis.vector.y * length,
        z: -axis.vector.z * length,
      },
      camera,
      width,
      height,
    );
    const positive = projectPoint(
      {
        x: axis.vector.x * length,
        y: axis.vector.y * length,
        z: axis.vector.z * length,
      },
      camera,
      width,
      height,
    );

    context.strokeStyle = axis.color;
    context.globalAlpha = 0.25;
    drawSegment(context, negative, positive);
    context.globalAlpha = 0.8;

    if (positive.visible) {
      context.fillStyle = axis.color;
      context.fillText(axis.label, positive.x + 6, positive.y - 6);
    }
  }

  context.globalAlpha = 1;
};

const drawTrails = (
  context: CanvasRenderingContext2D,
  bodies: Body[],
  trails: Vec3[][],
  camera: Camera,
  width: number,
  height: number,
) => {
  context.lineWidth = 1.5;

  bodies.forEach((_, index) => {
    const points = trails[index] ?? [];
    let started = false;

    context.beginPath();

    for (const point of points) {
      const projected = projectPoint(point, camera, width, height);

      if (!projected.visible) {
        started = false;
        continue;
      }

      if (started) {
        context.lineTo(projected.x, projected.y);
      } else {
        context.moveTo(projected.x, projected.y);
        started = true;
      }
    }

    context.strokeStyle = BODY_COLORS[index] ?? "#ffffff";
    context.globalAlpha = 0.35;
    context.stroke();
  });

  context.globalAlpha = 1;
};

export const renderScene = (
  canvas: HTMLCanvasElement,
  bodies: Body[],
  trails: Vec3[][],
  camera: Camera,
) => {
  const context = canvas.getContext("2d");
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  if (!context || width === 0 || height === 0) {
    return;
  }

  const pixelRatio = canvas.width / width;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

  const background = context.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, "#050816");
  background.addColorStop(1, "#0f172a");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  for (let index = 0; index < 90; index += 1) {
    const x = (((index * 73) % 101) / 101) * width;
    const y = (((index * 47) % 97) / 97) * height;
    const alpha = 0.12 + ((index * 17) % 50) / 100;
    context.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    context.fillRect(x, y, 1, 1);
  }

  drawAxes(context, camera, width, height);
  drawTrails(context, bodies, trails, camera, width, height);

  const projectedBodies = bodies
    .map((body, index) => ({
      body,
      index,
      point: projectPoint(body.position, camera, width, height),
    }))
    .filter(({ point }) => point.visible)
    .sort((a, b) => b.point.depth - a.point.depth);

  for (const { body, index, point } of projectedBodies) {
    const worldRadius = 0.32 + 0.16 * Math.sqrt(body.mass);
    const radius = clamp(worldRadius * point.scale, 3, 42);
    const gradient = context.createRadialGradient(
      point.x - radius * 0.35,
      point.y - radius * 0.35,
      radius * 0.1,
      point.x,
      point.y,
      radius,
    );
    const color = BODY_COLORS[index] ?? "#ffffff";

    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.25, color);
    gradient.addColorStop(1, "#111827");

    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fillStyle = gradient;
    context.fill();
    context.strokeStyle = "rgba(255, 255, 255, 0.35)";
    context.lineWidth = 1;
    context.stroke();
  }
};
