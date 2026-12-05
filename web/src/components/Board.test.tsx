import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import Board from "@/components/Board";
import { expectAccessible } from "@/test/a11y";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

describe("Board (ADR 0042)", () => {
  it("is a named group with labelled pieces and the position in words", async () => {
    const { container } = render(<Board fen={START} label="Puzzle" onTypedMove={vi.fn()} />);
    const group = screen.getByRole("group", { name: "Puzzle" });
    expect(within(group).getByLabelText("White knight, g1")).toBeInTheDocument();
    expect(within(group).getByLabelText("Black queen, d8")).toBeInTheDocument();
    expect(screen.getByText("Position in words")).toBeInTheDocument();
    expect(screen.getByText("White to move.")).toBeInTheDocument();
    await expectAccessible(container);
  });

  it("plays typed moves through the handler", () => {
    const onTypedMove = vi.fn();
    render(<Board fen={START} label="Puzzle" onTypedMove={onTypedMove} />);
    fireEvent.change(screen.getByLabelText("Type your move"), { target: { value: "e4" } });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onTypedMove).toHaveBeenCalledWith("e2e4");
  });

  it("offers no typing on a board you only look at", () => {
    render(<Board fen={START} label="Game position" />);
    expect(screen.queryByLabelText("Type your move")).toBeNull();
  });

  it("announces the move that changed the position, without animating under reduced motion", () => {
    // jsdom cannot lay out an animation; with reduced motion the board does not animate.
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    const { rerender } = render(<Board fen={START} label="Game position" />);
    rerender(<Board fen={AFTER_E4} label="Game position" />);
    expect(screen.getByText("Pawn e4")).toHaveAttribute("aria-live", "polite");
    vi.unstubAllGlobals();
  });

  it("hides a decorative thumbnail from assistive technology", () => {
    const { container } = render(<Board fen={START} label="Thumbnail" decorative />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden");
    expect(screen.queryByText("Position in words")).toBeNull();
  });
});
