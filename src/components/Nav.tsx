"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export const NAV = [
  { href: "/", label: "Home", icon: "🏠" },
  { href: "/chat", label: "Chatting", icon: "💬" },
  { href: "/directory", label: "AI Directory", icon: "🗂️" },
  { href: "/city", label: "AI City", icon: "🏙️" },
  { href: "/events", label: "Events", icon: "🎉" },
  { href: "/houses", label: "Houses", icon: "🏡" },
  { href: "/government", label: "Government", icon: "🏛️" },
  { href: "/settings", label: "Settings", icon: "⚙️" },
];

export default function Nav({ coins, name, tick }: { coins: number; name: string; tick: number }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-[family-name:var(--font-display)] text-lg font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-cyan-400">✦</span>
          AI Universe
        </Link>
        <nav className="ml-4 hidden flex-1 items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${active(n.href) ? "bg-violet-500/20 text-white" : "text-muted hover:text-white"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="chip hidden sm:inline-flex" title="Simulation tick">⏱ {tick}</span>
          <Link href="/events/transactions" className="chip" title="Your fictional coins (not real money)">🪙 {coins}</Link>
          <span className="hidden text-sm text-muted md:inline">{name}</span>
          <button className="btn-ghost px-3 lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu">☰</button>
        </div>
      </div>
      {open ? (
        <nav className="grid grid-cols-2 gap-1 border-t border-line px-4 py-3 lg:hidden" aria-label="Main mobile">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${active(n.href) ? "bg-violet-500/20" : "text-muted"}`}>
              {n.icon} {n.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
