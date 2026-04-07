"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FiChevronsLeft,
  FiChevronsRight,
  FiCloud,
  FiClipboard,
  FiBarChart2,
  FiDatabase,
  FiFileText,
  FiGrid,
  FiLogIn,
  FiLogOut,
  FiMenu,
  FiMoon,
  FiSun,
  FiUser,
  FiWifiOff,
  FiX,
} from "react-icons/fi";
import { useFirebase } from "@/components/FirebaseProvider";
import { RENTFLOW_STORAGE_KEY, normalizeState, readInitialRentflowState } from "@/lib/rentflow-defaults";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Workspace",
    subtitle: "Overview and tenant ops",
    icon: FiGrid,
  },
  {
    href: "/invoice",
    label: "Billing Studio",
    subtitle: "Invoices and analytics",
    icon: FiFileText,
  },
  {
    href: "/receipt",
    label: "Quick Receipts",
    subtitle: "Fast receipts and QR share",
    icon: FiClipboard,
  },
  {
    href: "/reports",
    label: "Reports",
    subtitle: "Ledger analytics and exports",
    icon: FiBarChart2,
  },
];

function getUserLabel(user) {
  if (!user) return "";
  return user.displayName || user.email || "Authenticated User";
}

const SYNC_KEY = RENTFLOW_STORAGE_KEY;
const THEME_KEY = "rentflow_theme";
const SIDEBAR_MODE_KEY = "rentflow_sidebar_mode";
const DEFAULT_SYNC_DATA = { tenants: 0, invoices: 0, receipts: 0, updatedLabel: "Not synced yet" };

function readPreferredTheme() {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(THEME_KEY);
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(nextTheme) {
  if (typeof window === "undefined") return;
  document.documentElement.setAttribute("data-theme", nextTheme);
  window.localStorage.setItem(THEME_KEY, nextTheme);
}

function readSidebarMode() {
  if (typeof window === "undefined") return "expanded";
  const stored = window.localStorage.getItem(SIDEBAR_MODE_KEY);
  return stored === "compact" ? "compact" : "expanded";
}

function applySidebarMode(nextMode) {
  if (typeof window === "undefined") return;
  document.documentElement.setAttribute("data-sidebar", nextMode);
  window.localStorage.setItem(SIDEBAR_MODE_KEY, nextMode);
}

function readSyncData() {
  if (typeof window === "undefined") {
    return DEFAULT_SYNC_DATA;
  }

  try {
    const raw = window.localStorage.getItem(SYNC_KEY);
    const parsed = raw ? normalizeState(JSON.parse(raw)) : readInitialRentflowState();
    const tenants = Array.isArray(parsed.tenants) ? parsed.tenants.length : 0;
    const invoices = Array.isArray(parsed.invoices) ? parsed.invoices.length : 0;
    const receipts = Array.isArray(parsed.receipts) ? parsed.receipts.length : 0;
    const updated =
      typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
        ? new Date(parsed.updatedAt)
        : null;
    const updatedLabel = updated
      ? "Synced " +
        updated.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Not synced yet";
    return { tenants, invoices, receipts, updatedLabel };
  } catch (_error) {
    return { tenants: 0, invoices: 0, receipts: 0, updatedLabel: "Sync unavailable" };
  }
}

export default function Navbar() {
  const pathname = usePathname();
  const { currentUser, loading, actionLoading, authError, signInWithGoogle, signOut } = useFirebase();
  const [syncData, setSyncData] = useState(DEFAULT_SYNC_DATA);
  const [theme, setTheme] = useState("light");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarMode, setSidebarMode] = useState("expanded");

  const isConnected = Boolean(currentUser);
  const statusText = loading
    ? "Checking Firebase..."
    : isConnected
      ? "Cloud connected"
      : "Local mode only";
  const syncText = useMemo(
    () => `${syncData.tenants} tenants | ${syncData.invoices} invoices | ${syncData.receipts} receipts`,
    [syncData.invoices, syncData.receipts, syncData.tenants],
  );

  const refreshSyncData = useCallback(() => {
    setSyncData((previous) => {
      const next = readSyncData();
      if (
        previous.tenants === next.tenants &&
        previous.invoices === next.invoices &&
        previous.receipts === next.receipts &&
        previous.updatedLabel === next.updatedLabel
      ) {
        return previous;
      }
      return next;
    });
  }, []);

  const navLinks = useMemo(
    () =>
      NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || (item.href !== "/dashboard" && pathname?.startsWith(item.href));
        return (
          <Link key={item.href} href={item.href} className={`sidebar-link ${active ? "sidebar-link-active" : ""}`}>
            <span className="sidebar-link-icon" aria-hidden="true">
              <Icon />
            </span>
            <span>
              <strong>{item.label}</strong>
              <small>{item.subtitle}</small>
            </span>
          </Link>
        );
      }),
    [pathname],
  );

  const handleAuthClick = useCallback(async () => {
    if (isConnected) {
      await signOut();
      return;
    }
    await signInWithGoogle();
  }, [isConnected, signInWithGoogle, signOut]);

  const toggleTheme = useCallback(() => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    applyTheme(nextTheme);
  }, [theme]);

  const toggleSidebarMode = useCallback(() => {
    const nextMode = sidebarMode === "compact" ? "expanded" : "compact";
    setSidebarMode(nextMode);
    applySidebarMode(nextMode);
  }, [sidebarMode]);

  useEffect(() => {
    const initialTheme = readPreferredTheme();
    setTheme(initialTheme);
    applyTheme(initialTheme);

    const initialSidebarMode = readSidebarMode();
    setSidebarMode(initialSidebarMode);
    applySidebarMode(initialSidebarMode);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    function handleStorage(event) {
      if (event.key && event.key === THEME_KEY) {
        const nextTheme = readPreferredTheme();
        setTheme(nextTheme);
        applyTheme(nextTheme);
        return;
      }
      if (event.key && event.key === SIDEBAR_MODE_KEY) {
        const nextSidebarMode = readSidebarMode();
        setSidebarMode(nextSidebarMode);
        applySidebarMode(nextSidebarMode);
        return;
      }
      if (event.key && event.key !== SYNC_KEY) return;
      refreshSyncData();
    }
    function handleStateChanged() {
      refreshSyncData();
    }
    function handleFocus() {
      refreshSyncData();
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        refreshSyncData();
      }
    }
    function handleWindowResize() {
      if (window.innerWidth > 1024) {
        setMenuOpen(false);
      }
    }

    refreshSyncData();

    window.addEventListener("storage", handleStorage);
    window.addEventListener("rentflow:state-changed", handleStateChanged);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("resize", handleWindowResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("rentflow:state-changed", handleStateChanged);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("resize", handleWindowResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshSyncData]);

  return (
    <>
      <header className="app-topbar">
        <div className="topbar-group">
          <button
            type="button"
            className="topbar-icon-button topbar-menu-toggle"
            onClick={() => setMenuOpen((value) => !value)}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="rentflow-sidebar"
          >
            {menuOpen ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="topbar-icon-button topbar-compact-toggle"
            onClick={toggleSidebarMode}
            aria-label={sidebarMode === "compact" ? "Expand sidebar" : "Compact sidebar"}
            title={sidebarMode === "compact" ? "Expand sidebar" : "Compact sidebar"}
          >
            {sidebarMode === "compact" ? <FiChevronsRight aria-hidden="true" /> : <FiChevronsLeft aria-hidden="true" />}
          </button>
          <Link href="/dashboard" className="topbar-brand">
            <span className="topbar-brand-mark">RF</span>
            <span>RentFlow Pro</span>
          </Link>
        </div>

        <div className="topbar-meta">
          <span className="topbar-pill">{statusText}</span>
          <span className="topbar-pill" title={syncData.updatedLabel}>
            {syncText}
          </span>
        </div>

        <div className="topbar-group">
          <button
            type="button"
            className="topbar-icon-button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="topbar-auth-button"
            onClick={handleAuthClick}
            disabled={loading || actionLoading}
          >
            {isConnected ? <FiLogOut aria-hidden="true" /> : <FiLogIn aria-hidden="true" />}
            <span>{loading ? "Loading..." : isConnected ? "Sign Out" : "Sign In"}</span>
          </button>
        </div>
      </header>

      <button
        type="button"
        className={`sidebar-overlay ${menuOpen ? "sidebar-overlay-active" : ""}`}
        onClick={() => setMenuOpen(false)}
        aria-label="Close sidebar"
        tabIndex={menuOpen ? 0 : -1}
      />

      <aside id="rentflow-sidebar" className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-header">
          <div className="sidebar-header-row">
            <Link href="/dashboard" className="sidebar-brand">
              <span className="sidebar-brand-mark">RF</span>
              <span>
                <strong>RentFlow Pro</strong>
                <small>Unified rental workspace</small>
              </span>
            </Link>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          {navLinks}
        </nav>

        <div className="sidebar-footer">
          <p className="sidebar-section-title">Sync & Account</p>
          <div className={`sidebar-chip ${isConnected ? "sidebar-chip-online" : "sidebar-chip-offline"}`}>
            {isConnected ? <FiCloud aria-hidden="true" /> : <FiWifiOff aria-hidden="true" />}
            <span>{statusText}</span>
          </div>
          <div className="sidebar-chip" title={syncData.updatedLabel}>
            <FiDatabase aria-hidden="true" />
            <span>{syncText}</span>
          </div>
          {currentUser ? (
            <div className="sidebar-user">
              <FiUser aria-hidden="true" />
              <span>{getUserLabel(currentUser)}</span>
            </div>
          ) : null}

          <div className="sidebar-actions">
            <button type="button" className="sidebar-button sidebar-button-theme" onClick={toggleTheme}>
              {theme === "dark" ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
              <span>{theme === "dark" ? "Light Theme" : "Dark Theme"}</span>
            </button>
            <button
              type="button"
              className="sidebar-button sidebar-button-auth"
              onClick={handleAuthClick}
              disabled={loading || actionLoading}
            >
              {isConnected ? <FiLogOut aria-hidden="true" /> : <FiLogIn aria-hidden="true" />}
              <span>{loading ? "Loading..." : isConnected ? "Sign Out" : "Sign In with Google"}</span>
            </button>
          </div>
          {authError ? <p className="sidebar-error">{authError}</p> : null}
        </div>
      </aside>
    </>
  );
}
