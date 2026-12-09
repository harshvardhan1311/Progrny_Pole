"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS, speechLang, t, type Lang } from "@/lib/i18n";
import { speechCopy } from "./messages";

export interface SpeechState {
  speaking: boolean;
  /** Visible limitation text. Never null while Dogri is selected and speaking. */
  note: string | null;
  speak: (text: string, hindiText: string) => void;
  stop: () => void;
}

function synth(): SpeechSynthesis | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return window.speechSynthesis;
}

/**
 * Speech is opt-in only. Dogri uses a separate Hindi summary and says so; the
 * on-screen text is always the authoritative copy. Everything is cancelled on
 * unmount and when the language changes.
 */
export function useSpeech(lang: Lang, fieldId: string): SpeechState {
  const [speaking, setSpeaking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    synth()?.cancel();
    setSpeaking(false);
    setNote(null);
    return () => {
      generation.current += 1;
      synth()?.cancel();
    };
  }, [lang, fieldId]);

  const stop = useCallback(() => {
    generation.current += 1;
    synth()?.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string, hindiText: string) => {
      const engine = synth();
      if (!engine || typeof SpeechSynthesisUtterance === "undefined") {
        setSpeaking(false);
        setNote(t(lang, "today.speechUnavailable"));
        return;
      }

      const wanted = speechLang(lang);
      const prefix = wanted.slice(0, 2);
      const voices = engine.getVoices();
      const match =
        voices.find((voice) => voice.lang === wanted) ??
        voices.find((voice) => voice.lang.startsWith(prefix));

      engine.cancel();
      const token = ++generation.current;
      const utterance = new SpeechSynthesisUtterance(speechCopy(lang, text, hindiText));
      utterance.lang = wanted;
      utterance.rate = 0.92;
      if (match) utterance.voice = match;

      utterance.onstart = () => { if (generation.current === token) setSpeaking(true); };
      utterance.onend = () => { if (generation.current === token) setSpeaking(false); };
      utterance.onerror = () => {
        if (generation.current !== token) return;
        setSpeaking(false);
        setNote(t(lang, "today.speechFailed"));
      };

      // The limitation is stated before playback: Dogri has no dependable voice.
      if (lang === "doi") {
        setNote(t(lang, "lang.dogriSpeech"));
      } else if (!match) {
        const native = LANGS.find((entry) => entry.id === lang)?.native ?? lang;
        setNote(t(lang, "today.speechNoVoice", { language: native }));
      } else {
        setNote(null);
      }

      engine.speak(utterance);
    },
    [lang],
  );

  return { speaking, note: note ?? (lang === "doi" ? t(lang, "lang.dogriSpeech") : null), speak, stop };
}
