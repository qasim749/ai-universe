"use client";
import { useEffect } from "react";

/**
 * Keeps the city alive while the user has the site open: asks the server to
 * run a simulation tick every ~15s (the server rate-limits and dedupes ticks),
 * then notifies live components. Background cron can also drive ticks.
 */
export default function SimulationPulse({ intervalMs = 15000 }: { intervalMs?: number }) {
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const beat = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/simulation/tick", { method: "POST" });
          const data = await res.json().catch(() => ({}));
          window.dispatchEvent(new CustomEvent("universe:tick", { detail: data }));
        } catch {
          /* offline — try again next beat */
        }
      }
      timer = setTimeout(beat, intervalMs);
    };
    timer = setTimeout(beat, 1500);
    return () => { stopped = true; clearTimeout(timer); };
  }, [intervalMs]);
  return null;
}
