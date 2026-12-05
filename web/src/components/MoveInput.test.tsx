import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MoveInput from "@/components/MoveInput";
import { expectAccessible } from "@/test/a11y";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("MoveInput", () => {
  it("plays a typed move through the board's handler and clears the field", async () => {
    const onMove = vi.fn();
    const { container } = render(<MoveInput fen={START} onMove={onMove} />);
    await expectAccessible(container);
    const field = screen.getByLabelText("Type your move");
    fireEvent.change(field, { target: { value: "Nf3" } });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onMove).toHaveBeenCalledWith("g1f3");
    expect(field).toHaveValue("");
  });

  it("says why a move cannot be played, and does not play it", async () => {
    const onMove = vi.fn();
    render(<MoveInput fen={START} onMove={onMove} />);
    fireEvent.change(screen.getByLabelText("Type your move"), { target: { value: "Qh5" } });
    fireEvent.submit(screen.getByLabelText("Type your move"));
    expect(screen.getByRole("alert")).toHaveTextContent("Qh5 is not a legal move here.");
    expect(screen.getByLabelText("Type your move")).toHaveAttribute("aria-invalid", "true");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("is off while the board is", () => {
    render(<MoveInput fen={START} onMove={vi.fn()} disabled />);
    expect(screen.getByLabelText("Type your move")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Play" })).toBeDisabled();
  });
});
