"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Compass, Inbox, LayoutGrid, LogOut, Settings } from "lucide-react";
import { PushNotificationBell } from "@/components/PushNotificationBell";
import type { SessionUser } from "@/lib/auth/session";
import { RESET_DISCOVER_EVENT } from "@/lib/navigation-history";

interface AppHeaderProps {
  user: SessionUser;
}

export function AppHeader({ user }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  function handleDiscoverNavClick() {
    if (pathname === "/") {
      window.dispatchEvent(new Event(RESET_DISCOVER_EVENT));
    }
  }

  return (
    <header className="app-header">
      <div className="header-inner">
        <Link
          href="/"
          className="brand-link"
          id="nav-brand"
          onClick={handleDiscoverNavClick}
        >
          <span className="brand-mark">A</span>
          <span>Arrquest</span>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          <Link
            href="/"
            id="nav-discover"
            className={`nav-link ${pathname === "/" ? "active" : ""}`}
            onClick={handleDiscoverNavClick}
          >
            <Compass size={16} />
            <span>Discover</span>
          </Link>

          <Link
            href="/browse"
            id="nav-browse"
            className={`nav-link ${pathname.startsWith("/browse") ? "active" : ""}`}
          >
            <LayoutGrid size={16} />
            <span>Browse</span>
          </Link>

          <Link
            href="/requests"
            id="nav-requests"
            className={`nav-link ${pathname.startsWith("/requests") ? "active" : ""}`}
          >
            <Inbox size={16} />
            <span>My Requests</span>
          </Link>

          {user.role === "admin" && (
            <Link
              href="/admin"
              id="nav-admin"
              className={`nav-link ${pathname.startsWith("/admin") ? "active" : ""}`}
            >
              <Settings size={16} />
              <span>Admin</span>
            </Link>
          )}
        </nav>

        <div className="header-user">
          <div
            className={`user-chip${user.role === "admin" ? " user-chip-admin" : ""}`}
            title={`${user.username} (${user.role})`}
          >
            <span className="user-avatar">
              {user.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.avatar_url} alt={user.username} />
              ) : (
                user.username.slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="user-name-text">{user.username}</span>
            {user.role === "admin" && (
              <span className="badge badge-amber">Admin</span>
            )}
          </div>

          <PushNotificationBell isAdmin={user.role === "admin"} />

          <button
            type="button"
            id="btn-sign-out"
            className="btn btn-ghost"
            onClick={handleSignOut}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </header>
  );
}
