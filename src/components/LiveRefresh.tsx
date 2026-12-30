"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-render the server component tree after each simulation tick (and optionally on a timer). */
export default function LiveRefresh({ everyMs }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const onTick = () => router.refresh();
    window.addEventListener("universe:tick", onTick);
    const t = everyMs ? setInterval(() => document.visibilityState === "visible" && router.refresh(), everyMs) : undefined;
    return () => { window.removeEventListener("universe:tick", onTick); if (t) clearInterval(t); };
  }, [router, everyMs]);
  return null;
}
