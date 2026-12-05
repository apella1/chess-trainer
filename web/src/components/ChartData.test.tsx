import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ChartData from "@/components/ChartData";
import { expectAccessible } from "@/test/a11y";

describe("ChartData (WCAG 1.1.1)", () => {
  it("names the chart by its summary and shows the numbers as a table on request", async () => {
    const { container } = render(
      <ChartData summary="Rating from 1200 to 1250 over 2 games" columns={["Date", "Rating"]} rows={[["Jan 1", 1200], ["Jan 2", 1250]]}>
        <svg />
      </ChartData>,
    );
    expect(screen.getByRole("img", { name: "Rating from 1200 to 1250 over 2 games" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    const details = container.querySelector("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(screen.getByRole("rowheader", { name: "Jan 2" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "1250" })).toBeInTheDocument();
    await expectAccessible(container);
  });
});
