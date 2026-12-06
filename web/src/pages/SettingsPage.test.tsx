import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import SettingsPage from "@/pages/SettingsPage";
import { TextSizeSync } from "@/lib/preferences";

vi.mock("@/hooks/usePlayer", () => ({ useMe: () => ({ data: null }) }));
vi.mock("@/hooks/useSignOut", () => ({ useSignOut: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/components/DataExportSection", () => ({ default: () => null }));
vi.mock("@/components/LichessLinkSection", () => ({ default: () => null }));
vi.mock("react-chessboard", () => ({ Chessboard: () => <div data-testid="board" /> }));

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <TextSizeSync />
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SettingsPage text size (ADR 0042)", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.textSize;
  });

  it("scales the whole app's text and remembers the choice", () => {
    renderPage();
    const group = screen.getByRole("group", { name: "Text size" });
    expect(screen.getByRole("radio", { name: "Default" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Larger" }));
    expect(screen.getByRole("radio", { name: "Larger" })).toBeChecked();
    expect(document.documentElement.dataset.textSize).toBe("larger");
    fireEvent.click(screen.getByRole("radio", { name: "Default" }));
    expect(document.documentElement.dataset.textSize).toBeUndefined();
    expect(group).toBeInTheDocument();
  });
});
