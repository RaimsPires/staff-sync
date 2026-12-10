"use client";

import { useEffect } from "react";
import { loadHistory, loadToday } from "@/services/attendance";
import { loadLeave } from "@/services/leave";
import { connectLive } from "@/services/realtime";
import { useAuth } from "@/store/auth";
import { track } from "@/store/load-errors";
import { useLiveFeed } from "@/store/live-feed";

const POLL_MS = 10_000;
const DEBOUNCE_MS = 300;

/**
 * Keeps today's attendance and the leave inbox current. Pushes from the WebSocket trigger a reload; while the
 * socket is down the attendance feed falls back to polling. Pausing the board stops attendance reloads.
 */
export function LiveFeed() {
  const attendance = useAuth((s) => s.me?.permissions.includes("attendance.view") ?? false);
  const leave = useAuth((s) => s.me?.permissions.includes("leave.view") ?? false);
  const allowed = attendance || leave;

  useEffect(() => {
    if (!allowed) return;
    let up = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let leaveDebounce: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      if (attendance && !useLiveFeed.getState().paused) void track("today", loadToday);
    };
    reload();
    if (attendance) void track("history", loadHistory);
    const stop = connectLive(
      (m) => {
        if (m.type === "leave") {
          if (!leave) return;
          clearTimeout(leaveDebounce);
          leaveDebounce = setTimeout(() => loadLeave().catch(() => undefined), DEBOUNCE_MS);
          return;
        }
        clearTimeout(debounce);
        debounce = setTimeout(reload, DEBOUNCE_MS);
      },
      (state) => {
        const wasDown = !up;
        up = state;
        if (state && wasDown) reload(); // catch up on anything missed while disconnected
      },
    );
    const poll = setInterval(() => {
      if (!up && document.visibilityState === "visible") reload();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      clearInterval(poll);
      clearTimeout(debounce);
      clearTimeout(leaveDebounce);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [allowed, attendance, leave]);
  return null;
}
