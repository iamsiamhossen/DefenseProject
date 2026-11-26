import { useState } from "react";
import { Button } from "./Button";

interface ConfirmActionProps {
  label: string;
  question: string;
  confirmLabel: string;
  cancelLabel: string;
  busy: boolean;
  onConfirm: () => void;
}

export function ConfirmAction({ label, question, confirmLabel, cancelLabel, busy, onConfirm }: ConfirmActionProps) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button variant="secondary" onClick={() => setConfirming(true)}>
        {label}
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="w-full font-semibold">{question}</p>
      <Button variant="danger" busy={busy} onClick={onConfirm}>
        {confirmLabel}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
        {cancelLabel}
      </Button>
    </div>
  );
}
