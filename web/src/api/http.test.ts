import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, getJson, HttpError, UNAUTHORIZED_EVENT } from "@/api/http";

const fetchMock = vi.fn();

describe("apiFetch", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    document.cookie = "XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the session cookie and no CSRF header on reads", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await apiFetch("/api/games");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.credentials).toBe("same-origin");
    expect(new Headers(init.headers).has("X-XSRF-TOKEN")).toBe(false);
  });

  it("echoes the CSRF cookie on writes, fetching it first when missing", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/auth/csrf") document.cookie = "XSRF-TOKEN=tok%3D1";
      return new Response(null, { status: 204 });
    });
    await apiFetch("/api/auth/login", { method: "POST" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/csrf");
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("/api/auth/login");
    expect(new Headers(init.headers).get("X-XSRF-TOKEN")).toBe("tok=1");
  });

  it("announces a 401 so the auth gate can send the user to sign in", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    const heard = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, heard);
    await apiFetch("/api/games");
    window.removeEventListener(UNAUTHORIZED_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("throws the API's error message with the status", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: "Player bob not found" }), { status: 404 }));
    const err = await getJson("/api/games?player=bob", "Failed").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(404);
    expect((err as HttpError).message).toBe("Player bob not found");
  });
});
