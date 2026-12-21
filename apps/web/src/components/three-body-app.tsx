import { useCallback, useEffect, useRef, useState } from "react";

import { DEFAULT_CAMERA, panCamera, rotateCamera, zoomCamera } from "@/three-body/camera";
import type { Camera } from "@/three-body/camera";
import {
  BODY_COLORS,
  DEFAULT_SETTINGS,
  FIXED_TIME_STEP,
  areBodiesFinite,
  bodySpeed,
  createRandomBodies,
  integrateBodies,
  isBeyondResetDistance,
  maxPairwiseDistance,
  validateSettings,
} from "@/three-body/physics";
import type { Body, SimulationSettings, Vec3 } from "@/three-body/physics";
import { renderScene } from "@/three-body/renderer";

interface Snapshot {
  readonly bodies: Body[];
  readonly elapsed: number;
  readonly maxDistance: number;
  readonly resetDistance: number;
  readonly resetPending: boolean;
}

interface PointerState {
  readonly id: number;
  x: number;
  y: number;
  readonly mode: "rotate" | "pan";
}

interface SettingInputProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly step?: number;
}

const RESET_GRACE_MS = 1500;
const SNAPSHOT_INTERVAL_MS = 100;
const TRAIL_INTERVAL_MS = 50;
const MAX_TRAIL_POINTS = 140;

const freshCamera = (): Camera => ({
  ...DEFAULT_CAMERA,
  target: { ...DEFAULT_CAMERA.target },
});

const makeSnapshot = (
  bodies: Body[],
  elapsed: number,
  resetDistance: number,
  resetPending: boolean,
): Snapshot => ({
  bodies,
  elapsed,
  maxDistance: maxPairwiseDistance(bodies),
  resetDistance,
  resetPending,
});

const SettingInput = ({ label, value, onChange, min = 0, step = 0.1 }: SettingInputProps) => (
  <label className="flex flex-col gap-1 text-xs text-slate-300">
    <span>{label}</span>
    <input
      type="number"
      min={min}
      step={step}
      value={Number.isFinite(value) ? value : ""}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-400"
    />
  </label>
);

export const ThreeBodyApp = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bodiesRef = useRef<Body[]>([]);
  const trailsRef = useRef<Vec3[][]>([[], [], []]);
  const cameraRef = useRef<Camera>(freshCamera());
  const elapsedRef = useRef(0);
  const aboveThresholdSinceRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const activeSettingsRef = useRef<SimulationSettings>(DEFAULT_SETTINGS);
  const [settings, setSettings] = useState<SimulationSettings>(DEFAULT_SETTINGS);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>(() =>
    makeSnapshot([], 0, DEFAULT_SETTINGS.resetDistance, false),
  );

  const resetSimulation = useCallback((nextSettings: SimulationSettings) => {
    activeSettingsRef.current = nextSettings;
    const bodies = createRandomBodies(nextSettings);
    bodiesRef.current = bodies;
    trailsRef.current = bodies.map(() => []);
    elapsedRef.current = 0;
    aboveThresholdSinceRef.current = null;
    runningRef.current = true;
    setRunning(true);
    setSnapshot(makeSnapshot(bodies, 0, nextSettings.resetDistance, false));
    setError(null);
  }, []);

  const applyAndStart = useCallback(() => {
    const validationError = validateSettings(settings);

    if (validationError) {
      setError(validationError);
      return;
    }

    resetSimulation(settings);
  }, [resetSimulation, settings]);

  const toggleRunning = useCallback(() => {
    if (bodiesRef.current.length === 0) {
      applyAndStart();
      return;
    }

    runningRef.current = !runningRef.current;
    setRunning(runningRef.current);
  }, [applyAndStart]);

  const resetCamera = useCallback(() => {
    cameraRef.current = freshCamera();
  }, []);

  const updateSetting = (key: keyof SimulationSettings, value: number) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setError(null);
  };

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    resetSimulation(DEFAULT_SETTINGS);

    let animationFrame = 0;
    let previousTime = performance.now();
    let accumulator = 0;
    let previousSnapshotTime = 0;
    let previousTrailTime = 0;
    let pointer: PointerState | null = null;

    const resize = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.button !== 2) {
        return;
      }

      canvas.setPointerCapture(event.pointerId);
      pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        mode: event.button === 2 || event.shiftKey ? "pan" : "rotate",
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!pointer || pointer.id !== event.pointerId) {
        return;
      }

      const deltaX = event.clientX - pointer.x;
      const deltaY = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;

      if (pointer.mode === "rotate") {
        cameraRef.current = rotateCamera(cameraRef.current, deltaX, deltaY);
      } else {
        cameraRef.current = panCamera(cameraRef.current, deltaX, deltaY, canvas.clientHeight);
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      if (pointer?.id === event.pointerId) {
        pointer = null;
      }

      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      cameraRef.current = zoomCamera(cameraRef.current, event.deltaY);
    };

    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        cameraRef.current = rotateCamera(cameraRef.current, -20, 0);
      } else if (event.key === "ArrowRight") {
        cameraRef.current = rotateCamera(cameraRef.current, 20, 0);
      } else if (event.key === "ArrowUp") {
        cameraRef.current = rotateCamera(cameraRef.current, 0, -20);
      } else if (event.key === "ArrowDown") {
        cameraRef.current = rotateCamera(cameraRef.current, 0, 20);
      } else if (event.key === "+" || event.key === "=") {
        cameraRef.current = zoomCamera(cameraRef.current, -100);
      } else if (event.key === "-") {
        cameraRef.current = zoomCamera(cameraRef.current, 100);
      } else {
        return;
      }

      event.preventDefault();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);
    canvas.addEventListener("keydown", onKeyDown);

    const animate = (time: number) => {
      const delta = Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      const activeSettings = activeSettingsRef.current;

      if (runningRef.current && bodiesRef.current.length === 3) {
        accumulator += delta * activeSettings.timeScale;
        let steps = 0;

        while (accumulator >= FIXED_TIME_STEP && steps < 40) {
          bodiesRef.current = integrateBodies(bodiesRef.current, FIXED_TIME_STEP);
          elapsedRef.current += FIXED_TIME_STEP;
          accumulator -= FIXED_TIME_STEP;
          steps += 1;
        }

        if (steps === 40) {
          accumulator = 0;
        }

        if (!areBodiesFinite(bodiesRef.current)) {
          resetSimulation(activeSettings);
        } else if (isBeyondResetDistance(bodiesRef.current, activeSettings.resetDistance)) {
          if (aboveThresholdSinceRef.current === null) {
            aboveThresholdSinceRef.current = time;
          }

          if (time - aboveThresholdSinceRef.current >= RESET_GRACE_MS) {
            resetSimulation(activeSettings);
          }
        } else {
          aboveThresholdSinceRef.current = null;
        }

        if (time - previousTrailTime >= TRAIL_INTERVAL_MS) {
          bodiesRef.current.forEach((body, index) => {
            const trail = trailsRef.current[index] ?? [];
            trail.push(body.position);

            if (trail.length > MAX_TRAIL_POINTS) {
              trail.shift();
            }

            trailsRef.current[index] = trail;
          });
          previousTrailTime = time;
        }
      } else {
        accumulator = 0;
      }

      if (time - previousSnapshotTime >= SNAPSHOT_INTERVAL_MS) {
        setSnapshot(
          makeSnapshot(
            bodiesRef.current,
            elapsedRef.current,
            activeSettingsRef.current.resetDistance,
            aboveThresholdSinceRef.current !== null,
          ),
        );
        previousSnapshotTime = time;
      }

      renderScene(canvas, bodiesRef.current, trailsRef.current, cameraRef.current);
      animationFrame = requestAnimationFrame(animate);
    };

    animationFrame = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("keydown", onKeyDown);
    };
  }, [resetSimulation]);

  return (
    <main className="flex min-h-full flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Gravitation im Raum</p>
          <h1 className="text-2xl font-semibold">Dreikörper-Simulation</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleRunning}
            disabled={snapshot.bodies.length === 0}
            className="rounded-md border border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            {running ? "Pause" : "Weiter"}
          </button>
          <button
            type="button"
            onClick={resetCamera}
            className="rounded-md border border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-800"
          >
            Kamera zurücksetzen
          </button>
        </div>
      </header>

      <div className="flex flex-1 flex-col lg:flex-row">
        <section className="relative min-h-[520px] flex-1 overflow-hidden">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            aria-label="Interaktive 3D-Ansicht der Dreikörper-Simulation"
            className="absolute inset-0 h-full w-full cursor-grab outline-none active:cursor-grabbing"
          />
          <div className="pointer-events-none absolute left-4 top-4 rounded-lg border border-slate-700/70 bg-slate-950/75 px-3 py-2 text-xs text-slate-300 backdrop-blur">
            <p className="font-medium text-slate-100">
              {running ? "Simulation läuft" : "Simulation pausiert"}
            </p>
            <p>Zeit: {snapshot.elapsed.toFixed(1)} s</p>
            <p>
              Max. Abstand: {snapshot.maxDistance.toFixed(1)} / {snapshot.resetDistance.toFixed(1)}
            </p>
            {snapshot.resetPending && (
              <p className="mt-1 text-amber-300">Neuer zufälliger Start…</p>
            )}
          </div>
          <div className="pointer-events-none absolute bottom-4 left-4 rounded-lg bg-slate-950/75 px-3 py-2 text-xs text-slate-400 backdrop-blur">
            <p>Ziehen: Drehen · Mausrad: Zoomen · Shift+Ziehen: Verschieben</p>
            <p>Pfeiltasten und +/− funktionieren ebenfalls bei fokussiertem Canvas.</p>
          </div>
          {snapshot.bodies.length === 0 && (
            <div className="absolute inset-0 grid place-items-center text-slate-300">
              Simulation wird initialisiert…
            </div>
          )}
        </section>

        <aside className="w-full border-t border-slate-800 bg-slate-900/80 p-5 lg:w-80 lg:border-l lg:border-t-0">
          <h2 className="text-lg font-semibold">Simulation steuern</h2>
          <p className="mt-1 text-xs text-slate-400">
            Werte ändern und mit einem zufälligen Setup neu starten.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <SettingInput
              label="Mindestmasse"
              min={0.1}
              value={settings.massMin}
              onChange={(value) => updateSetting("massMin", value)}
            />
            <SettingInput
              label="Maximalmasse"
              min={0.1}
              value={settings.massMax}
              onChange={(value) => updateSetting("massMax", value)}
            />
            <SettingInput
              label="Mindestgeschwindigkeit"
              value={settings.speedMin}
              onChange={(value) => updateSetting("speedMin", value)}
            />
            <SettingInput
              label="Maximalgeschwindigkeit"
              value={settings.speedMax}
              onChange={(value) => updateSetting("speedMax", value)}
            />
            <SettingInput
              label="Reset-Abstand"
              min={1}
              value={settings.resetDistance}
              onChange={(value) => updateSetting("resetDistance", value)}
            />
            <SettingInput
              label="Zeitfaktor"
              min={0.1}
              value={settings.timeScale}
              onChange={(value) => updateSetting("timeScale", value)}
            />
          </div>

          {error && (
            <p role="alert" className="mt-3 text-sm text-red-300">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={applyAndStart}
            className="mt-4 w-full rounded-md bg-blue-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-blue-400"
          >
            Zufällig mit diesen Werten starten
          </button>

          <div className="mt-6">
            <h3 className="text-sm font-semibold">Körper</h3>
            <div className="mt-2 space-y-2">
              {snapshot.bodies.map((body, index) => (
                <div
                  key={body.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-slate-800/60 px-3 py-2 text-sm"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: BODY_COLORS[index] ?? "#ffffff",
                      }}
                    />
                    Körper {body.id + 1}
                  </span>
                  <span className="text-xs text-slate-400">
                    m {body.mass.toFixed(2)} · |v| {bodySpeed(body).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
};
