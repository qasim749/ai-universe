"use client";
import { useState } from "react";
import type { Voice } from "@/lib/types";

function pickVoice(v: Voice): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const sameLang = voices.filter((x) => x.lang.replace("_", "-").toLowerCase().startsWith(v.lang.toLowerCase()));
  const pool = sameLang.length ? sameLang : voices.filter((x) => x.lang.toLowerCase().startsWith("en"));
  if (!pool.length) return undefined;
  const hint = v.gender === "feminine" ? /female|woman|samantha|victoria|zira|susan|karen|moira|tessa|serena|libby|sonia|natasha/i
    : v.gender === "masculine" ? /male|man|daniel|david|george|alex|fred|ryan|thomas|guy|william/i : /./;
  const matches = pool.filter((x) => hint.test(x.name));
  const list = matches.length ? matches : pool;
  // Stable per-voice choice so each AI keeps the same voice.
  const idx = Math.abs([...v.label].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % list.length;
  return list[idx];
}

/** Plays a line in the character's configured voice (server TTS if configured, else the browser). */
export default function VoiceButton({ text, voice, characterId, serverTts, label = "Play voice" }: { text: string; voice: Voice; characterId: string; serverTts?: boolean; label?: string }) {
  const [playing, setPlaying] = useState(false);
  const play = async () => {
    if (playing) { window.speechSynthesis?.cancel(); setPlaying(false); return; }
    setPlaying(true);
    if (serverTts) {
      try {
        const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ characterId, text }) });
        if (res.ok) {
          const url = URL.createObjectURL(await res.blob());
          const audio = new Audio(url);
          audio.onended = () => { setPlaying(false); URL.revokeObjectURL(url); };
          await audio.play();
          return;
        }
      } catch { /* fall back to browser speech */ }
    }
    if (!("speechSynthesis" in window)) { setPlaying(false); return; }
    const u = new SpeechSynthesisUtterance(text);
    const chosen = pickVoice(voice);
    if (chosen) u.voice = chosen;
    u.lang = voice.lang;
    u.pitch = Math.min(2, Math.max(0, voice.pitch));
    u.rate = Math.min(1.5, Math.max(0.5, voice.rate));
    u.onend = () => setPlaying(false);
    u.onerror = () => setPlaying(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };
  return (
    <button type="button" onClick={play} className="rounded-md px-1.5 py-0.5 text-xs text-muted hover:bg-white/10 hover:text-white" aria-label={playing ? "Stop voice" : label} title={`${voice.label} · ${voice.lang}`}>
      {playing ? "⏹" : "🔊"}
    </button>
  );
}
