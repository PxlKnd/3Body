import { createFileRoute } from "@tanstack/react-router";

import { ThreeBodyApp } from "@/components/three-body-app";

const Simulation = () => <ThreeBodyApp />;

export const Route = createFileRoute("/simulation")({
  component: Simulation,
  staticData: { landing: true },
});
