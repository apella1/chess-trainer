import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import RequireAuth from "@/components/RequireAuth";
import * as authApi from "@/api/auth";

vi.mock("@/api/auth", () => ({ fetchMe: vi.fn() }));
const auth = vi.mocked(authApi);

function Login() {
  const { search } = useLocation();
  return <p data-testid="login">{search}</p>;
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<RequireAuth><p>secret page</p></RequireAuth>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RequireAuth", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends a signed-out visitor to sign in and remembers where they were going", async () => {
    auth.fetchMe.mockResolvedValue(null);
    renderAt("/games/abc?ply=3");
    expect(await screen.findByTestId("login")).toHaveTextContent(`?next=${encodeURIComponent("/games/abc?ply=3")}`);
    expect(screen.queryByText("secret page")).not.toBeInTheDocument();
  });

  it("shows the app to a signed-in account", async () => {
    auth.fetchMe.mockResolvedValue({ email: "a@b.c", displayName: "A", players: [] });
    renderAt("/sessions");
    expect(await screen.findByText("secret page")).toBeInTheDocument();
  });
});
