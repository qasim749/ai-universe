// Holds the one live world, saves it in this browser (IndexedDB) and runs the clock.
import { useSyncExternalStore } from "react";
import { liveRng } from "@/lib/rng";
import { createWorld } from "./bootstrap";
import { tick } from "./tick";
import type { World } from "./types";

export const TICK_MS = 12_000;
const DB = "ai-universe", STORE = "world", KEY = "current";
let world: World | null = null;
let version = 0;
let dirty = false;
let saving: Promise<void> | null = null;
let saveError: string | null = null;
export let missed = 0;
const listeners = new Set<() => void>();
export const rng = liveRng();

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => ok(req.result);
      t.onerror = t.onabort = () => no(t.error ?? req.error);
    });
  } finally { db.close(); }
}

export async function save(): Promise<void> {
  if (saving) await saving;
  if (!world || !dirty) return;
  dirty = false;
  saving = idb("readwrite", (s) => s.put(world, KEY)).then(() => { if (saveError) { saveError = null; emit(); } }, (e) => { dirty = true; saveError = e instanceof Error ? e.message : "unknown error"; emit(); }).finally(() => { saving = null; });
  await saving;
}
const emit = () => { version++; for (const l of listeners) l(); };
export const getSaveError = () => saveError;

/** Change the world, then redraw. Player actions are saved straight away. */
export function act<T>(fn: (w: World) => T): T {
  const out = fn(world!);
  dirty = true; emit(); void save();
  return out;
}
export function step() { act((w) => tick(w, rng)); }

export async function load(): Promise<boolean> {
  const w = await idb<World | undefined>("readonly", (s) => s.get(KEY));
  if (!w || w.version !== 1) return false;
  world = w;
  const away = Math.floor((Date.now() - w.lastTickAt) / TICK_MS);
  if (!w.settings.paused && w.settings.catchUp && away > 5) { missed = Math.min(60, away); for (let i = 0; i < missed; i++) tick(w, rng); dirty = true; void save(); }
  emit();
  return true;
}
export async function begin(name: string) {
  world = createWorld(name, `${Date.now()}-${Math.random()}`);
  dirty = true; emit();
  await save();
}
export async function erase() { if (saving) await saving; dirty = false; await idb("readwrite", (s) => s.delete(KEY)); world = null; emit(); }
export const exportWorld = () => JSON.stringify(world);
export function importWorld(text: string) {
  const w = JSON.parse(text) as World;
  const maps = ["chars", "houses", "hoods", "animals", "me", "settings"] as const;
  const lists = ["convs", "events", "tx", "orgs", "bases", "takeovers", "cases", "sentences", "projects", "births", "log", "policies"] as const;
  if (w?.version !== 1 || typeof w.tick !== "number" || maps.some((k) => !w[k] || typeof w[k] !== "object") || lists.some((k) => !Array.isArray(w[k])) || !Object.keys(w.chars).length)
    throw new Error("That file isn't an AI Universe backup.");
  w.lastTickAt = Date.now();
  world = w; dirty = true; emit(); void save();
}

export function startClock() {
  const t = setInterval(() => { if (world && !world.settings.paused) step(); }, TICK_MS);
  const flush = () => { if (document.visibilityState === "hidden") void save(); };
  document.addEventListener("visibilitychange", flush);
  return () => { clearInterval(t); document.removeEventListener("visibilitychange", flush); };
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Re-renders on every change. The version is part of the snapshot because the world is edited in place. */
export function useVersion() { return useSyncExternalStore(subscribe, () => version); }
export function useMaybeWorld() { useVersion(); return world; }
export function useWorld(): World { useVersion(); return world!; }
