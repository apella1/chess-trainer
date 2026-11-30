import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Breadcrumbs from "@/components/Breadcrumbs";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

describe("Breadcrumbs", () => {
  it("links each level and marks the last one as the current page", () => {
    render(
      <MemoryRouter initialEntries={["/games/g1"]}>
        <Breadcrumbs items={[{ label: "Games", to: "/games" }, { label: "vs bob", to: "/games/g1" }, { label: "Move 24" }]} />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </MemoryRouter>,
    );
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(trail).toHaveTextContent("Games›vs bob›Move 24");
    expect(screen.getByText("Move 24")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Move 24" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Games" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/games");
  });
});
