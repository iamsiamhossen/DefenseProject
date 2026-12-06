import { Pill, type PillTone } from "../components/Pill";
import { phaseLabels } from "./contestFormat";
import type { ContestPhase } from "./contestsApi";

const phaseTones: Record<ContestPhase, PillTone> = {
  Draft: "limit",
  Published: "action",
  Running: "success",
  Ended: "neutral",
  Finalized: "neutral",
};

export function PhasePill({ phase }: { phase: ContestPhase }) {
  return (
    <Pill tone={phaseTones[phase]} live={phase === "Running"}>
      {phaseLabels[phase]}
    </Pill>
  );
}
