import { Component, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { usePathname } from "next/navigation";
import Nav from "@/components/Nav";
import { begin, getSaveError, load, missed, startClock, useMaybeWorld } from "./engine/store";
import { patchSettings } from "./engine/actions";
import { Home } from "./pages/home";
import { ChatList, ChatRoom, NewChat } from "./pages/chat";
import { Directory, Population, Profile } from "./pages/people";
import { AnimalPage, Animals, Builders, City, HoodPage, HousePage, Houses } from "./pages/city";
import { EventPage, Events, NewEvent, Shop, Transactions } from "./pages/events";
import { BasePage, CasePage, Court, Government, Jobs, Organisations, OrgPage, Prison, Takeovers } from "./pages/government";
import { Settings } from "./pages/settings";
import { Missing } from "./common";

function route(path: string): ReactNode {
  const [a, b, c] = path.split("/").filter(Boolean);
  switch (a) {
    case undefined: return <Home />;
    case "chat": return !b ? <ChatList /> : b === "new" ? <NewChat /> : <ChatRoom key={b} id={b} />;
    case "directory": return <Directory />;
    case "ai": return <Profile key={b} id={b} />;
    case "city": return !b ? <City /> : b === "builders" ? <Builders /> : <HoodPage key={b} id={b} />;
    case "population": return <Population />;
    case "animals": return b ? <AnimalPage key={b} id={b} /> : <Animals />;
    case "houses": return b ? <HousePage key={b} id={b} /> : <Houses />;
    case "events": return !b ? <Events /> : b === "new" ? <NewEvent hood={c} /> : b === "shop" ? <Shop /> : b === "transactions" ? <Transactions /> : <EventPage key={b} id={b} />;
    case "government": switch (b) {
      case undefined: return <Government />;
      case "jobs": return <Jobs />;
      case "court": return c ? <CasePage key={c} id={c} /> : <Court />;
      case "prison": return <Prison />;
      case "organisations": return c ? <OrgPage key={c} id={c} /> : <Organisations />;
      case "bases": return <BasePage key={c} id={c} />;
      case "takeovers": return <Takeovers />;
    } break;
    case "settings": return <Settings />;
  }
  return <Missing what="page" />;
}

function Welcome() {
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false);
  return <main className="mx-auto grid min-h-dvh max-w-xl place-items-center px-4"><form className="card w-full p-8 text-center" onSubmit={(e) => { e.preventDefault(); setBusy(true); setTimeout(() => void begin(name.trim() || "Landlord"), 50); }}>
    <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400 text-3xl">✦</div><h1 className="h1 mt-5">AI Universe</h1><p className="mt-3 text-muted">250 AI characters are about to move into five neighbourhoods. They will chat, work, start families, scheme and stand trial on their own. You are their landlord.</p>
    <label className="label mt-6 text-left">What should they call you?<input className="input mt-1 normal-case" autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} placeholder="Landlord" /></label><button className="btn-primary mt-4 w-full py-3 text-base" disabled={busy}>{busy ? "Creating your universe…" : "Create my universe"}</button>
    <p className="mt-4 text-xs text-muted">No account needed. Your universe is saved in this browser only.</p></form></main>;
}

function App() {
  const w = useMaybeWorld(); const path = usePathname();
  const [state, setState] = useState<"loading" | "ready" | "elsewhere" | "broken">("loading"); const [hello, setHello] = useState(true);
  useEffect(() => {
    let stop = () => {}; let gone = false;
    const start = async () => { try { await load(); } catch { setState("broken"); return; } if (gone) return; stop = startClock(); setState("ready"); };
    // One tab at a time: two tabs saving the same universe would overwrite each other.
    if (!navigator.locks) { void start(); return () => { gone = true; stop(); }; }
    void navigator.locks.request("ai-universe", { ifAvailable: true }, async (lock) => {
      if (!lock) { setState("elsewhere"); return; }
      await start();
      await new Promise(() => {});
    });
    return () => { gone = true; stop(); };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  const box = (t: string, s: string, extra?: ReactNode) => <main className="grid min-h-dvh place-items-center p-4"><div className="card max-w-md text-center"><h1 className="h2">{t}</h1><p className="mt-2 text-muted">{s}</p>{extra}</div></main>;
  if (state === "loading") return box("Waking the city…", "This takes a moment.");
  if (state === "elsewhere") return box("AI Universe is open in another tab", "Only one tab can run your city at a time. Close the other one, then reload this page.", <button className="btn-primary mt-4" onClick={() => location.reload()}>Reload</button>);
  if (state === "broken") return box("This browser won't let the city save", "Private windows and some settings block saved data. Try a normal window.");
  if (!w) return <Welcome />;
  return <><Nav coins={w.me.coins} name={w.me.name} tick={w.tick} />
    {w.settings.paused ? <div className="border-b border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-center text-sm text-yellow-100">The city is paused. <button className="font-bold underline" onClick={() => patchSettings({ paused: false })}>Resume</button></div> : null}
    {getSaveError() ? <div role="alert" className="bg-rose-600/30 px-4 py-2 text-center text-sm">Your universe isn&apos;t saving ({getSaveError()}). Download a backup from Settings.</div> : null}
    {missed && hello ? <div className="border-b border-line bg-panel px-4 py-2 text-center text-sm">Welcome back. The city lived through {missed} ticks while you were away. <button className="link" onClick={() => setHello(false)}>Close</button></div> : null}
    <main className="mx-auto max-w-7xl px-4 py-6"><Guard key={path}>{route(path)}</Guard></main>
    <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-muted">AI Universe is fiction. The AIs&apos; emotions are generated behaviour, not real feelings. Coins are fictional and can&apos;t be exchanged for money.</footer></>;
}
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() { return this.state.error ? <div className="card"><h1 className="h2">This page hit a problem</h1><p className="my-2 text-muted">The rest of the city is fine. ({this.state.error.message})</p><button className="btn-primary" onClick={() => { location.hash = "/"; }}>Go home</button></div> : this.props.children; }
}
createRoot(document.getElementById("app")!).render(<App />);
