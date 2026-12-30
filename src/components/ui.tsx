import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow ? <div className="mb-1 text-xs font-bold uppercase tracking-widest text-cyan-300">{eyebrow}</div> : null}
        <h1 className="h1">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card-tight">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold">{value}</div>
      {hint ? <div className="text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export function Section({ title, children, action }: { title: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="h2">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const STATUS_STYLE: Record<string, string> = {
  active: "border-emerald-500/40 text-emerald-300", imprisoned: "border-orange-500/50 text-orange-300", escaped: "border-yellow-500/50 text-yellow-300",
  deceased: "border-slate-500/50 text-slate-400", convicted: "border-rose-500/50 text-rose-300", clear: "border-emerald-500/30 text-emerald-300",
  reported: "border-yellow-500/40 text-yellow-300", under_investigation: "border-yellow-500/50 text-yellow-200", on_trial: "border-orange-500/50 text-orange-200",
  acquitted: "border-cyan-500/40 text-cyan-300", villainous: "border-red-500/60 text-red-300",
};

export function Badge({ kind, children }: { kind: string; children?: ReactNode }) {
  return <span className={`chip ${STATUS_STYLE[kind] ?? ""}`}>{children ?? kind.replaceAll("_", " ")}</span>;
}

export function TabLinks({ tabs, current }: { tabs: { href: string; label: string; key: string }[]; current: string }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-line bg-panel/60 p-1">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${t.key === current ? "bg-violet-500/25 text-white" : "text-muted hover:text-white"}`}>{t.label}</Link>
      ))}
    </div>
  );
}

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function legalLabel(s: string) {
  return { clear: "Legally clear", reported: "Reported", under_investigation: "Under investigation", on_trial: "On trial", convicted: "Legally guilty (convicted)", acquitted: "Acquitted" }[s] ?? s;
}
