import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PublicLayout from "@/components/PublicLayout";
import LicensesPage from "@/pages/LicensesPage";
import { ATTRIBUTION, PRIVACY } from "@/lib/brand";

/** ADR 0029: the footer and /licenses show the same attribution, with the engines' or-later licence. */
describe("attribution", () => {
  const text = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>).container.textContent ?? "";

  it("the footer and the licenses page carry the same engine licence and data sources", () => {
    const footer = text(<PublicLayout><p>page</p></PublicLayout>);
    const licenses = text(<LicensesPage />);
    for (const page of [footer, licenses]) {
      expect(page).toContain(`${ATTRIBUTION.engines}`.split(" and ")[0]);
      expect(page).toContain(`licensed under the ${ATTRIBUTION.license}`);
      expect(page).toContain(ATTRIBUTION.data);
      expect(page).not.toMatch(/GNU GPL v3\.0(?! or later)/);
    }
  });

  it("the privacy notes name both game sources", () => {
    expect(PRIVACY.join(" ")).toMatch(/chess\.com.*Lichess/);
  });
});
