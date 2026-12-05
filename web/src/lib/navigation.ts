import { Activity, BookMarked, BookOpen, LifeBuoy, Swords, CalendarCheck, ClipboardList, FileText, GraduationCap, LineChart, List, Settings, Target, TrendingDown, Users, type LucideIcon } from "lucide-react";

/** The app's main sections, in sidebar order. `key` is the second key of the "g" shortcut. */
export interface NavItem {
  to: string;
  label: string;
  key: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/plan", label: "Plan", key: "d", icon: ClipboardList },
  { to: "/sessions", label: "Sessions", key: "s", icon: CalendarCheck },
  { to: "/games", label: "Games", key: "g", icon: List },
  { to: "/train", label: "Train", key: "t", icon: Target },
  { to: "/training", label: "Training", key: "l", icon: GraduationCap },
  { to: "/progress", label: "Progress", key: "r", icon: LineChart },
  { to: "/weaknesses", label: "Weaknesses", key: "w", icon: TrendingDown },
  { to: "/reports", label: "Reports", key: "e", icon: FileText },
  { to: "/repertoire", label: "Repertoire", key: "k", icon: BookMarked },
  { to: "/play", label: "Play", key: "y", icon: Swords },
  { to: "/explorer", label: "Openings", key: "o", icon: BookOpen },
  { to: "/players", label: "Players", key: "p", icon: Users },
  { to: "/guide", label: "Guide", key: "u", icon: LifeBuoy },
  { to: "/status", label: "Status", key: "h", icon: Activity },
  { to: "/settings", label: "Settings", key: ",", icon: Settings },
];

/** How long after "g" the second key still counts. */
export const SHORTCUT_TIMEOUT_MS = 1500;

/** The route for "g" followed by [key], or null. */
export function shortcutTarget(key: string): string | null {
  return NAV_ITEMS.find((item) => item.key === key.toLowerCase())?.to ?? null;
}

/** True when a key press belongs to a text field or uses a modifier, so shortcuts ignore it. */
export function isTypingOrModified(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}
