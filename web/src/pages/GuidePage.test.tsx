import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import GuidePage from "@/pages/GuidePage";
import { GUIDE_TOPICS } from "@/guide/topics";

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/guide/:topicId" element={<GuidePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("GuidePage", () => {
  it("lists every topic by group and searches them", () => {
    renderAt("/guide");
    expect(screen.getByRole("heading", { name: "Guide" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").length).toBeGreaterThanOrEqual(GUIDE_TOPICS.length);
    expect(screen.getByRole("heading", { name: "Getting started" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the guide" }), { target: { value: "blunder check" } });
    expect(screen.getByRole("link", { name: /Practice games against the engine/ })).toHaveAttribute("href", "/guide/play");
    expect(screen.queryByRole("link", { name: /Your daily plan/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the guide" }), { target: { value: "zzzz" } });
    expect(screen.getByText(/No topic matches/)).toBeInTheDocument();
  });

  it("shows a topic with its tips, its feature link and the next topic", () => {
    renderAt("/guide/play");
    expect(screen.getByRole("heading", { level: 1, name: "Practice games against the engine" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Tips" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Play →" })).toHaveAttribute("href", "/play");
    expect(screen.getByRole("navigation", { name: "More topics" })).toBeInTheDocument();
  });

  it("says when a topic does not exist and links back", () => {
    renderAt("/guide/nope");
    expect(screen.getByRole("heading", { name: "Topic not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All guide topics" })).toHaveAttribute("href", "/guide");
  });
});
