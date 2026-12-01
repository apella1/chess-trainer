import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import RedirectIfSignedIn from "@/components/RedirectIfSignedIn";
import RequireAuth from "@/components/RequireAuth";
import * as authApi from "@/api/auth";
import { STORAGE_KEYS } from "@/lib/brand";

vi.mock("@/api/auth", () => ({ fetchMe: vi.fn() }));
const auth = vi.mocked(authApi);

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

/** The real route shape from App.tsx: public pages wrapped, the app behind RequireAuth. */
function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<RedirectIfSignedIn><p>landing</p><Where /></RedirectIfSignedIn>} />
          <Route path="/login" element={<RedirectIfSignedIn><p>login form</p><Where /></RedirectIfSignedIn>} />
          <Route path="/register" element={<RedirectIfSignedIn><p>register form</p></RedirectIfSignedIn>} />
          <Route path="*" element={<RequireAuth><p>the app</p><Where /></RequireAuth>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RedirectIfSignedIn (S7, item 1.1)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("shows the landing page to a signed-out visitor without calling the API", () => {
    renderAt("/");
    expect(screen.getByText("landing")).toBeInTheDocument();
    expect(auth.fetchMe).not.toHaveBeenCalled();
  });

  it.each(["/", "/login", "/register"])("sends a signed-in browser from %s to the app", async (path) => {
    localStorage.setItem(STORAGE_KEYS.signedInHint, "1");
    auth.fetchMe.mockResolvedValue({ onboarded: true, email: "a@b.c", displayName: "A", players: [] });
    renderAt(path);
    expect(await screen.findByText("the app")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/sessions");
  });

  it("honours ?next= on the sign-in page", async () => {
    localStorage.setItem(STORAGE_KEYS.signedInHint, "1");
    auth.fetchMe.mockResolvedValue({ onboarded: true, email: "a@b.c", displayName: "A", players: [] });
    renderAt("/login?next=%2Fgames");
    expect(await screen.findByText("the app")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/games");
  });

  it("with an expired session, ends on the sign-in form instead of looping", async () => {
    localStorage.setItem(STORAGE_KEYS.signedInHint, "1");
    auth.fetchMe.mockResolvedValue(null);
    renderAt("/");
    expect(await screen.findByText("login form")).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEYS.signedInHint)).toBeNull());
    expect(auth.fetchMe).toHaveBeenCalledTimes(1);
  });
});
