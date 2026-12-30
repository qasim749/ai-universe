import { useSyncExternalStore } from "react";
const sub = (l: () => void) => { window.addEventListener("hashchange", l); return () => window.removeEventListener("hashchange", l); };
export const usePathname = () => useSyncExternalStore(sub, () => location.hash.slice(1) || "/");
