import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import DataExportSection from "@/components/DataExportSection";

describe("DataExportSection", () => {
  it("offers the export as a download and says what it holds", () => {
    render(<DataExportSection />);
    const link = screen.getByRole("link", { name: "Download your data" });
    expect(link).toHaveAttribute("href", "/api/export");
    expect(link).toHaveAttribute("download");
    expect(screen.getByText(/your own games as PGN/)).toBeInTheDocument();
    expect(screen.getByText(/password is never included/)).toBeInTheDocument();
  });
});
