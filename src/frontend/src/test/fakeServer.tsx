import { render } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router";
import { vi } from "vitest";
import type { CurrentUser } from "../auth/authApi";
import { AuthProvider } from "../auth/AuthProvider";
import { routes } from "../routes";

export interface FakeCall {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

type Handler = (call: FakeCall) => Response | Promise<Response>;

export function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  });
}

export const student: CurrentUser = {
  id: "0198b6a0-0000-7000-8000-00000000aaaa",
  email: null,
  fullName: "Anika Rahman",
  studentId: "221-15-001",
  batch: "52",
  department: "CSE",
  approvalStatus: "Approved",
  approvalReason: null,
  roles: ["Student"],
  mustChangePassword: false,
};

export const organizer: CurrentUser = {
  id: "0198b6a0-0000-7000-8000-00000000bbbb",
  email: "organizer@kyau.test",
  fullName: "Club Organizer",
  studentId: null,
  batch: null,
  department: null,
  approvalStatus: null,
  approvalReason: null,
  roles: ["Organizer"],
  mustChangePassword: false,
};

export const organizerProfileRoutes = {
  "GET /api/organizer/me": () =>
    json(200, {
      id: organizer.id,
      fullName: organizer.fullName,
      email: organizer.email,
      designation: null,
      department: null,
      phone: null,
      activity: {
        clarificationsAnswered: 0,
        studentsReviewed: 0,
        participantActions: 0,
        submissionsCancelled: 0,
        accountsDisabled: 0,
        pendingStudents: 0,
        contests: { draft: 0, upcoming: 0, running: 0, ended: 0, finalized: 0 },
      },
    }),
  "GET /api/organizer/team": () => json(200, []),
};

export const unauthorized = () => json(401, { title: "Unauthorized", status: 401 });

export function installFakeServer(handlers: Record<string, Handler>): FakeCall[] {
  const calls: FakeCall[] = [];
  let tokenNumber = 0;
  const allHandlers: Record<string, Handler> = {
    "GET /api/auth/antiforgery": () => json(200, { requestToken: `token-${++tokenNumber}`, headerName: "X-XSRF-TOKEN" }),
    ...handlers,
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const call: FakeCall = {
        method: init.method ?? "GET",
        path: String(input),
        headers: { ...(init.headers as Record<string, string> | undefined) },
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      };
      calls.push(call);
      const handler = allHandlers[`${call.method} ${call.path}`];
      return handler ? handler(call) : json(404, { title: "Not Found", status: 404 });
    }),
  );

  return calls;
}

export function renderApp(path: string, routeObjects: RouteObject[] = routes) {
  const router = createMemoryRouter(routeObjects, { initialEntries: [path] });
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  return router;
}

export async function cleared(user: ReturnType<typeof userEvent.setup>, editor: HTMLElement): Promise<HTMLElement> {
  await user.clear(editor);
  return editor;
}
