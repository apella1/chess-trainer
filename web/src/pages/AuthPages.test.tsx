import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import * as authApi from "@/api/auth";
import { HttpError } from "@/api/http";
import * as syncApi from "@/api/sync";

vi.mock("@/api/auth", () => ({ login: vi.fn(), register: vi.fn() }));
vi.mock("@/api/sync", () => ({ startSync: vi.fn() }));
const auth = vi.mocked(authApi);
const sync = vi.mocked(syncApi);

const me = { onboarded: true, email: "a@example.com", displayName: "A", players: [] };

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("sign-in and registration", () => {
  beforeEach(() => vi.resetAllMocks());

  it("signs in and returns to the page the user was headed for", async () => {
    auth.login.mockResolvedValue(me);
    renderAt(`/login?next=${encodeURIComponent("/weaknesses")}`);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/weaknesses");
    expect(auth.login.mock.calls[0][0]).toEqual({ email: "a@example.com", password: "correct horse battery" });
  });

  it("shows the API's message when sign-in fails", async () => {
    auth.login.mockRejectedValue(new HttpError(401, "Invalid email or password"));
    renderAt("/login");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "nope nope nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
  });

  it("registers with the user's own chess.com username and starts importing their games", async () => {
    auth.register.mockResolvedValue({
      ...me,
      players: [{ username: "alice_1", displayName: "alice_1", relation: "self", gameCount: 0, lichessUsername: null }],
    });
    sync.startSync.mockResolvedValue({ syncId: "s9", username: "alice_1", status: "running" });
    renderAt("/register");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("Your chess.com username"), { target: { value: "Alice_1" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/sessions");
    expect(auth.register.mock.calls[0][0]).toMatchObject({ chesscomUsername: "Alice_1", password: "correct horse battery" });
    expect(sync.startSync).toHaveBeenCalledWith("alice_1");
    await waitFor(() => expect(sessionStorage.getItem("chess-trainer-active-sync")).toBe("s9"));
  });

  it("still signs in when chess.com cannot be reached, so the wizard can offer to check again", async () => {
    auth.register.mockResolvedValue({
      ...me,
      players: [{ username: "alice_1", displayName: "alice_1", relation: "self", gameCount: 0, lichessUsername: null }],
    });
    sync.startSync.mockRejectedValue(new Error("unreachable"));
    renderAt("/register");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("Your chess.com username"), { target: { value: "Alice_1" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/sessions");
  });
});
