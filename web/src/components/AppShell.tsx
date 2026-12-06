import { useEffect, useRef, useState } from "react";
import { useModal } from "@/hooks/useModal";
import { MOVE_KEYS } from "@/hooks/useMoveNavigation";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import SkipLink, { MAIN_ID } from "@/components/SkipLink";
import { useRouteTitle } from "@/lib/pageTitles";
import { CircleHelp, Keyboard, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from "lucide-react";
import { fetchTodayQueue } from "@/api/sessions";
import ActivityPill from "@/components/ActivityPill";
import ReviewBell from "@/components/ReviewBell";
import PlayerSwitcher from "@/components/PlayerSwitcher";
import { usePlayer } from "@/hooks/usePlayer";
import { useSignOut } from "@/hooks/useSignOut";
import { APP, STORAGE_KEYS } from "@/lib/brand";
import { topicForPath } from "@/guide/match";
import { GUIDE_TOPICS } from "@/guide/topics";
import { useStored, writeStored } from "@/lib/clientStore";
import { MAIN_NAV_ITEMS, NAV_ITEMS, PINNED_NAV_ITEMS, SHORTCUT_TIMEOUT_MS, isTypingOrModified, shortcutTarget, type NavItem } from "@/lib/navigation";
import { POLLING } from "@/lib/polling";
import { saveDarkMode, useDarkMode } from "@/lib/preferences";

/** The queue returns at most one session of due reviews, so a full one means "at least". */
const QUEUE_SIZE = 10;

function useDueReviews(): number | null {
  const username = usePlayer();
  const { data } = useQuery({
    queryKey: ["today-queue", username],
    queryFn: () => fetchTodayQueue(username),
    enabled: username.length > 0,
    refetchInterval: POLLING.DUE_REVIEWS,
  });
  return data ? data.dueReviews : null;
}

function NavList({ items, collapsed = false, due, onNavigate }: {
  items: NavItem[];
  collapsed?: boolean;
  due: number | null;
  onNavigate?: () => void;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ to, label, key, icon: Icon }) => {
        const showBadge = to === "/sessions" && due !== null && due > 0;
        const dueLabel = due !== null && due >= QUEUE_SIZE ? `${QUEUE_SIZE}+` : String(due);
        return (
          <li key={to}>
            <NavLink
              to={to}
              onClick={onNavigate}
              title={`${label} (g then ${key})`}
              aria-label={showBadge ? `${label}, ${dueLabel} reviews due` : label}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                    : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                } ${collapsed ? "justify-center px-2" : ""}`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span aria-hidden className="absolute inset-y-1 left-0 w-1 rounded-full bg-sidebar-primary" />}
                  <Icon size={18} aria-hidden className="shrink-0" />
                  {!collapsed && <span className="flex-1">{label}</span>}
                  {showBadge && (
                    <span
                      aria-hidden
                      className={`rounded-full bg-sidebar-primary px-1.5 text-xs font-semibold leading-5 text-sidebar-primary-foreground ${
                        collapsed ? "absolute -right-1 -top-1" : ""
                      }`}
                    >
                      {dueLabel}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link to="/plan" className="flex items-center gap-2 text-base font-semibold transition hover:opacity-80" title={APP.name}>
      <span aria-hidden className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sidebar-primary text-lg text-sidebar-primary-foreground shadow">{APP.icon}</span>
      {!collapsed && <span>{APP.name}</span>}
    </Link>
  );
}

const ARROWS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓" };
const MOVE_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(MOVE_KEYS).map(([key, action]) => [key, { prev: "Previous move", next: "Next move", first: "First move", last: "Last move" }[action]]),
);

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useModal(open, onClose);
  return (
    <dialog
      ref={ref}
      aria-labelledby="shortcuts-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg border bg-background p-5 text-foreground shadow-lg backdrop:bg-black/40"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex items-center justify-between">
        <h2 id="shortcuts-title" className="font-semibold">Keyboard shortcuts</h2>
        <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-muted-foreground hover:bg-muted">
          <X size={16} />
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Press g, then a key, to jump to a section.</p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {NAV_ITEMS.map((item) => (
          <div key={item.to} className="contents">
            <dt><kbd className="rounded border bg-muted px-1.5 font-mono text-xs">g</kbd> <kbd className="rounded border bg-muted px-1.5 font-mono text-xs">{item.key}</kbd></dt>
            <dd>{item.label}</dd>
          </div>
        ))}
        {Object.entries(MOVE_LABELS).map(([key, label]) => (
          <div key={key} className="contents">
            <dt><kbd className="rounded border bg-muted px-1.5 font-mono text-xs">{ARROWS[key]}</kbd></dt>
            <dd>{label} (game views)</dd>
          </div>
        ))}
        <dt><kbd className="rounded border bg-muted px-1.5 font-mono text-xs">?</kbd></dt>
        <dd>This list</dd>
      </dl>
    </dialog>
  );
}

/** "g" then a key jumps to a section; "?" opens the list. Ignored while typing. */
function useNavShortcuts(onHelp: () => void) {
  const navigate = useNavigate();
  useEffect(() => {
    let gAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingOrModified(e)) return;
      if (e.key === "?") {
        e.preventDefault();
        onHelp();
        return;
      }
      if (gAt > 0 && Date.now() - gAt <= SHORTCUT_TIMEOUT_MS) {
        gAt = 0;
        const to = shortcutTarget(e.key);
        if (to) {
          e.preventDefault();
          navigate(to);
        }
        return;
      }
      gAt = e.key === "g" ? Date.now() : 0;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, onHelp]);
}

/** "How this page works": the guide topic for the current page (ADR 0041), if any. */
function PageHelpLink({ pathname }: { pathname: string }) {
  const topic = pathname.startsWith("/guide") ? null : topicForPath(GUIDE_TOPICS, pathname);
  if (!topic) return null;
  return (
    <Link
      to={`/guide/${topic.id}`}
      title={`Guide: ${topic.title}`}
      aria-label="Help: how this page works"
      className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <CircleHelp size={16} aria-hidden />
      <span className="sm:hidden">Help</span>
      <span className="hidden sm:inline">How this page works</span>
    </Link>
  );
}

/**
 * The app shell: a collapsible sidebar on desktop and a slide-out drawer on mobile, a header with
 * the background-activity pill, and keyboard shortcuts. Pages render in the <Outlet />.
 */
export default function AppShell() {
  const collapsed = useStored(STORAGE_KEYS.sidebarCollapsed, STORAGE_KEYS.sidebarEvent) === "true";
  const setCollapsed = (v: boolean) => writeStored(STORAGE_KEYS.sidebarCollapsed, STORAGE_KEYS.sidebarEvent, String(v));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const dark = useDarkMode();
  const due = useDueReviews();
  const signOut = useSignOut();
  const location = useLocation();
  useRouteTitle(location.pathname);

  const closeDrawer = useRef(() => setDrawerOpen(false)).current;
  const closeHelp = useRef(() => setHelpOpen(false)).current;
  const openHelp = useRef(() => setHelpOpen(true)).current;
  const drawerRef = useModal(drawerOpen, closeDrawer);
  useNavShortcuts(openHelp);

  // Any navigation closes the drawer (links, shortcuts, back button).
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <SkipLink />
      {/* Desktop sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar bg-linear-to-b from-sidebar to-[oklch(0.22_0.1_295)] p-3 text-sidebar-foreground transition-[width] md:flex dark:to-sidebar ${
          collapsed ? "w-16" : "w-56"
        }`}
        aria-label="Main"
      >
        <div className={`mb-6 mt-1 ${collapsed ? "flex justify-center" : "px-3"}`}>
          <Brand collapsed={collapsed} />
        </div>
        <nav aria-label="Sections" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          <NavList items={MAIN_NAV_ITEMS} collapsed={collapsed} due={due} />
        </nav>
        <nav aria-label="Help and settings" className="mb-2 mt-2 border-t border-sidebar-border pt-2">
          <NavList items={PINNED_NAV_ITEMS} collapsed={collapsed} due={due} />
        </nav>
        <div className={`flex gap-1 ${collapsed ? "flex-col items-center" : ""}`}>
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="rounded-md p-2 text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button
            onClick={openHelp}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="rounded-md p-2 text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <Keyboard size={18} />
          </button>
          <button
            onClick={() => signOut.mutate()}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-md p-2 text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-card/70 px-4 py-2.5 shadow-[0_1px_0_oklch(0.6_0.15_280/0.06)] backdrop-blur">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            title="Open menu"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            className="-ml-1 rounded-md p-1.5 text-muted-foreground transition hover:bg-muted md:hidden"
          >
            <Menu size={20} />
          </button>
          <div className="md:hidden"><Brand /></div>
          <PlayerSwitcher />
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <PageHelpLink pathname={location.pathname} />
            <ActivityPill />
            <ReviewBell />
            <button
              onClick={() => saveDarkMode(!dark)}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              title={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>
        <main id={MAIN_ID} tabIndex={-1} className="app-main focus:outline-none">
          <Outlet />
        </main>
      </div>

      {/* Mobile drawer */}
      <dialog
        ref={drawerRef}
        aria-label="Menu"
        className="fixed inset-y-0 left-0 m-0 h-full max-h-none w-72 max-w-[85vw] overflow-y-auto border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground backdrop:bg-black/40"
        onClick={(e) => e.target === e.currentTarget && closeDrawer()}
      >
        <div className="mb-6 mt-1 flex items-center justify-between px-3">
          <Brand />
          <button onClick={closeDrawer} aria-label="Close menu" title="Close menu" className="rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent">
            <X size={18} />
          </button>
        </div>
        <nav aria-label="Sections">
          <NavList items={MAIN_NAV_ITEMS} due={due} onNavigate={closeDrawer} />
        </nav>
        <nav aria-label="Help and settings" className="mt-2 border-t border-sidebar-border pt-2">
          <NavList items={PINNED_NAV_ITEMS} due={due} onNavigate={closeDrawer} />
        </nav>
        <button
          onClick={() => signOut.mutate()}
          className="mt-4 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/75 hover:bg-sidebar-accent"
        >
          <LogOut size={18} aria-hidden /> Sign out
        </button>
      </dialog>

      <ShortcutsDialog open={helpOpen} onClose={closeHelp} />
    </div>
  );
}
