import type { Metadata } from "next";
import StressSpikeView from "@/ui/StressSpike";

export const metadata: Metadata = {
  description:
    "P0 canvas stress microbenchmark for CORE LINE: 5,000 enemies, 100 towers, 1,000 projectiles.",
  title: "Stress Spike — CORE LINE",
};

export default function StressPage() {
  return <StressSpikeView />;
}
