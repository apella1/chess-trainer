import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Pagination from "@/components/Pagination";

describe("Pagination", () => {
  it("renders nothing for a single page without a range label", () => {
    const { container } = render(<Pagination page={0} totalPages={1} onPage={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the result range and current page", () => {
    render(
      <Pagination page={1} totalPages={3} onPage={() => {}} totalElements={45} pageSize={20} />,
    );
    expect(screen.getByText("21–40 of 45 results")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
  });

  it("disables Prev on the first page and Next on the last page", () => {
    const { rerender } = render(<Pagination page={0} totalPages={2} onPage={() => {}} />);
    expect(screen.getByLabelText("Previous page")).toBeDisabled();
    expect(screen.getByLabelText("Next page")).toBeEnabled();

    rerender(<Pagination page={1} totalPages={2} onPage={() => {}} />);
    expect(screen.getByLabelText("Next page")).toBeDisabled();
  });

  it("calls onPage with the target page index", () => {
    const onPage = vi.fn();
    render(<Pagination page={2} totalPages={5} onPage={onPage} />);

    fireEvent.click(screen.getByLabelText("Next page"));
    fireEvent.click(screen.getByLabelText("Previous page"));
    fireEvent.click(screen.getByLabelText("First page"));
    fireEvent.click(screen.getByLabelText("Last page"));

    expect(onPage.mock.calls.map(([p]) => p)).toEqual([3, 1, 0, 4]);
  });
});
