"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Tv } from "lucide-react";

interface SignInViewProps {
  devAuthEnabled: boolean;
}

export function SignInView({ devAuthEnabled }: SignInViewProps) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "waiting" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [devUsername, setDevUsername] = useState("admin");
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  function stopPolling() {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }

  async function startPlexSignIn() {
    stopPolling();
    setStatus("waiting");
    setErrorMsg(null);

    try {
      const res = await fetch("/api/auth/plex/pin", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not start Plex sign-in");
      }

      setAuthUrl(data.authUrl);
      window.open(data.authUrl, "_blank", "noopener,noreferrer");

      const pinId: number = data.pinId;
      const startedAt = Date.now();

      pollTimerRef.current = setInterval(async () => {
        if (Date.now() - startedAt > 5 * 60 * 1000) {
          stopPolling();
          setStatus("error");
          setErrorMsg("Sign-in timed out. Please try again.");
          return;
        }

        try {
          const pollRes = await fetch("/api/auth/plex/poll", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pinId }),
          });
          const pollData = await pollRes.json();

          if (!pollRes.ok) {
            stopPolling();
            setStatus("error");
            setErrorMsg(pollData.error || "Sign-in was denied.");
            return;
          }

          if (pollData.authenticated) {
            stopPolling();
            router.refresh();
          }
        } catch {
          // Keep polling across transient network hiccups
        }
      }, 2000);
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Unable to connect to Plex");
    }
  }

  async function handleDevLogin(asAdmin: boolean) {
    setErrorMsg(null);
    const res = await fetch("/api/auth/dev-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: devUsername || "dev-user", asAdmin }),
    });
    if (res.ok) {
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      setErrorMsg(data.error || "Dev login failed");
    }
  }

  return (
    <main className="auth-wrapper">
      <section className="auth-card" aria-labelledby="signin-heading">
        <div className="auth-logo">
          <span className="brand-mark">A</span>
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 19 }}>
            Arrquest
          </span>
        </div>

        <h1 id="signin-heading" className="auth-title">
          Request movies &amp; shows for Plex
        </h1>
        <p className="auth-subtitle">
          Sign in with your Plex account to browse what&apos;s available and request
          new titles for the server.
        </p>

        <div className="auth-actions">
          <button
            type="button"
            id="btn-plex-signin"
            className="btn btn-primary auth-btn-full"
            onClick={startPlexSignIn}
            disabled={status === "waiting"}
          >
            {status === "waiting" ? (
              <>
                <Loader2 size={18} className="spin" />
                <span>Waiting for Plex authorization…</span>
              </>
            ) : (
              <>
                <Tv size={18} />
                <span>Sign in with Plex</span>
              </>
            )}
          </button>

          {status === "waiting" && authUrl && (
            <div className="auth-status">
              <p style={{ marginBottom: 8 }}>
                Complete sign-in in the Plex tab that opened. This page will
                automatically continue once approved.
              </p>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <a
                  href={authUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                  style={{ padding: "7px 12px", fontSize: 13 }}
                >
                  <ExternalLink size={14} />
                  <span>Open Plex Sign-In</span>
                </a>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ fontSize: 13 }}
                  onClick={() => {
                    stopPolling();
                    setStatus("idle");
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="auth-error" role="alert">
              {errorMsg}
            </div>
          )}
        </div>

        {devAuthEnabled && (
          <>
            <div className="auth-divider">Local Dev Login</div>
            <div className="field" style={{ marginBottom: 10 }}>
              <label htmlFor="dev-username">Mock Username</label>
              <input
                id="dev-username"
                className="input"
                value={devUsername}
                onChange={(e) => setDevUsername(e.target.value)}
                placeholder="e.g. admin or friend"
              />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                id="btn-dev-admin"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => handleDevLogin(true)}
              >
                Sign in (Admin)
              </button>
              <button
                type="button"
                id="btn-dev-user"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => handleDevLogin(false)}
              >
                Sign in (User)
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
