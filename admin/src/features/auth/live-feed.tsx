"use client";

import { useEffect } from "react";
import { dayRolled, zoneDays } from "@/lib/dates";
import { allZones } from "@/lib/zones";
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
    // Resuming catches up on what arrived while the board was paused.
    const unwatch = useLiveFeed.subscribe((s, prev) => prev.paused && !s.paused && reload());
    if (attendance) void track("history", loadHistory);
    const stop = connectLive(
      (m) => {
        if (m.type === "leave") {
          if (!leave) return;
          clearTimeout(leaveDebounce);
          leaveDebounce = setTimeout(() => void track("leave", loadLeave), DEBOUNCE_MS);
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
    // A tab left open overnight: when any zone passes midnight, yesterday leaves the board for the history.
    let days = zoneDays(allZones());
    const rollOver = () => {
      const now = zoneDays(allZones());
      const rolled = dayRolled(days, now);
      days = now;
      if (!rolled || !attendance) return;
      void track("today", loadToday);
      void track("history", loadHistory);
    };
    const poll = setInterval(() => {
      rollOver();
      if (!up && document.visibilityState === "visible") reload();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      rollOver();
      reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      unwatch();
      clearInterval(poll);
      clearTimeout(debounce);
      clearTimeout(leaveDebounce);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [allowed, attendance, leave]);
  return null;
}
