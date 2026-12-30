"use client";
import Link from "next/link";
import { useActionState } from "react";
import type { AuthState } from "@/lib/actions/account";

export default function AuthForm({ mode, action, next }: { mode: "login" | "signup"; action: (s: AuthState, fd: FormData) => Promise<AuthState>; next?: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="card w-full max-w-md space-y-4">
      <div>
        <h1 className="h1">{mode === "login" ? "Welcome back" : "Become the landlord"}</h1>
        <p className="mt-1 text-sm text-muted">{mode === "login" ? "Sign in to return to your AI Universe." : "Create an account and your own living AI city will be founded for you."}</p>
      </div>
      {mode === "signup" ? (<div><label className="label" htmlFor="displayName">Display name</label><input id="displayName" name="displayName" className="input" maxLength={40} required /></div>) : null}
      <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" autoComplete="email" required /></div>
      <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" className="input" minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} required /></div>
      <input type="hidden" name="next" value={next ?? "/"} />
      {state.error ? <p className="rounded-lg bg-rose-500/15 p-2 text-sm text-rose-200" role="alert">{state.error}</p> : null}
      {state.message ? <p className="rounded-lg bg-emerald-500/15 p-2 text-sm text-emerald-200">{state.message}</p> : null}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create my universe"}</button>
      <p className="text-center text-sm text-muted">
        {mode === "login" ? <>New here? <Link className="link" href="/signup">Create an account</Link></> : <>Already a landlord? <Link className="link" href="/login">Sign in</Link></>}
      </p>
    </form>
  );
}
