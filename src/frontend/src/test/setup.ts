import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetAntiforgeryToken } from "../api/client";

vi.mock("../submissions/CodeEditor", () => import("./codeEditorStub"));

beforeEach(() => {
  resetAntiforgeryToken();
  if (typeof window === "undefined") {
    return;
  }

  localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());
