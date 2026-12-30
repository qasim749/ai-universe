"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import Avatar from "./Avatar";
import VoiceButton from "./VoiceButton";
import type { Appearance, Outfit, Voice } from "@/lib/types";

export type ChatMsg = { id: string; content: string; created_at: string; source: string; character_id: string | null; user_id: string | null };
export type ChatChar = { id: string; name: string; appearance: Appearance; outfit: Outfit; prisoner_badge: string | null; voice: Voice; status: string; life_stage: "baby" | "child" | "adult" };

function Send() {
  const { pending } = useFormStatus();
  return <button className="btn-primary" disabled={pending}>{pending ? "…" : "Send"}</button>;
}

export default function ChatRoom({ messages, chars, userNames, me, send, ttsEnabled, serverTts, canSend }: {
  messages: ChatMsg[]; chars: Record<string, ChatChar>; userNames: Record<string, string>; me: string;
  send: (fd: FormData) => Promise<void>; ttsEnabled: boolean; serverTts: boolean; canSend: boolean;
}) {
  const end = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);
  return (
    <div className="card flex h-[70vh] flex-col p-0">
      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.map((m) => {
          if (m.source === "system") return <p key={m.id} className="text-center text-xs text-muted">{m.content}</p>;
          const c = m.character_id ? chars[m.character_id] : null;
          const mine = m.user_id === me;
          return (
            <div key={m.id} className={`pop flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              {c ? <Link href={`/ai/${c.id}`} className="shrink-0"><Avatar appearance={c.appearance} outfit={c.outfit} badge={c.prisoner_badge} idSeed={c.id + m.id} size={36} lifeStage={c.life_stage} archived={c.status === "deceased"} /></Link>
                : <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-violet-500/30 text-sm">{(userNames[m.user_id ?? ""] ?? "?").slice(0, 1)}</div>}
              <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-violet-600/70" : "bg-panel-2"}`}>
                <div className="mb-0.5 flex items-center gap-2 text-xs text-muted">
                  <span className="font-bold text-white/90">{c ? c.name : userNames[m.user_id ?? ""] ?? "Someone"}</span>
                  {c?.status === "deceased" ? <span>(archived)</span> : null}
                  {m.source === "ai" ? <span title="Written by the AI model">✨</span> : null}
                  {c && ttsEnabled ? <VoiceButton text={m.content} voice={c.voice} characterId={c.id} serverTts={serverTts} /> : null}
                </div>
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {canSend ? (
        <form ref={form} action={async (fd) => { await send(fd); form.current?.reset(); }} className="flex gap-2 border-t border-line p-3">
          <input name="text" className="input" placeholder="Say something… (mention an AI by name to address them)" maxLength={2000} required autoComplete="off" />
          <Send />
        </form>
      ) : <p className="border-t border-line p-3 text-center text-sm text-muted">This is an AI-to-AI conversation. Invite yourself in by sending a message.</p>}
    </div>
  );
}
