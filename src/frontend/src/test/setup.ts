import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetAntiforgeryToken } from "../api/client";

vi.mock("../submissions/CodeEditor", () => import("./codeEditorStub"));

beforeEach(() => resetAntiforgeryToken());
afterEach(() => cleanup());
