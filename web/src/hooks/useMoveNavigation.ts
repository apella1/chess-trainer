import { useEffect, type RefObject } from "react";
import { isTypingOrModified } from "@/lib/navigation";

export interface MoveNavigation {
  prev: () => void;
  next: () => void;
  first: () => void;
  last: () => void;
}

/** The arrow key → move mapping shared by every game view (S7, item 1.2). */
export const MOVE_KEYS: Record<string, keyof MoveNavigation> = {
  ArrowLeft: "prev",
  ArrowRight: "next",
  ArrowUp: "first",
  ArrowDown: "last",
};

/**
 * ←/→ step through the moves, ↑/↓ jump to the first and last. With `scope`, only key presses
 * inside that element count (the landing page, where ↑/↓ must keep scrolling the page);
 * without it, the whole window. Ignored while typing, with a modifier held, or while a modal is
 * open.
 */
export function useMoveNavigation(nav: MoveNavigation, scope?: RefObject<HTMLElement | null>) {
  const { prev, next, first, last } = nav;
  useEffect(() => {
    const target: HTMLElement | Window | null = scope ? scope.current : window;
    if (!target) return;
    const onKey = (e: Event) => {
      const ke = e as KeyboardEvent;
      const action = MOVE_KEYS[ke.key];
      if (!action || isTypingOrModified(ke) || document.querySelector("dialog[open]")) return;
      ke.preventDefault();
      ({ prev, next, first, last })[action]();
    };
    target.addEventListener("keydown", onKey);
    return () => target.removeEventListener("keydown", onKey);
  }, [prev, next, first, last, scope]);
}
