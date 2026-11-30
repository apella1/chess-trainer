import { useEffect, useState } from "react";

function isVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

/**
 * True while the page is visible (its tab is in front). Used to request work only for the page
 * the user is actually looking at, such as on-demand reviews (ADR 0014).
 */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(isVisible);

  useEffect(() => {
    const handler = () => setVisible(isVisible());
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  return visible;
}
