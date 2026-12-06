import { useEffect, useRef } from "react";

export function reveal(element: Element | null) {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  element?.scrollIntoView?.({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
}

export function useRevealWhen<T extends Element>(trigger: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (trigger) {
      reveal(ref.current);
    }
  }, [trigger]);
  return ref;
}
