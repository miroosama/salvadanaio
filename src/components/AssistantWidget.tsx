"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import ModalPortal from "./ModalPortal";
import { useAssistant, type AssistantTopic } from "./AssistantContext";

type Msg = { role: "user" | "assistant"; content: string };

// Starter chips per friction point. Screens set the topic; the metamask set is
// chosen here from the connected wallet.
const CHIPS: Record<AssistantTopic, string[]> = {
  default: ["Come carico i fondi?", "Come prelevo i miei soldi?", "È sicuro?"],
  funding: [
    "Come compro USDC?",
    "Posso usare Apple Pay?",
    "Quanto ci mette ad arrivare?",
  ],
  withdraw: [
    "I miei soldi sono al sicuro?",
    "Perché non è tutto disponibile ora?",
    "Quanto ci mette?",
  ],
  metamask: [
    "Perché devo pagare il gas?",
    "Ho un account smart?",
    "Come passo alla via Coinbase?",
  ],
};

function ChatIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-5A8 8 0 1 1 21 11.5z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SendArrow({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12h13M12 5l7 7-7 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Minimal, safe renderer: keeps line breaks and bolds **text** — the model
// answers in light markdown. No HTML is injected; we only wrap plain strings.
function formatAnswer(text: string) {
  return text.split("\n").map((line, i) => (
    <span key={i} className="block min-h-[0.5em]">
      {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={j} className="font-semibold text-ink">
            {part.slice(2, -2)}
          </strong>
        ) : (
          part
        )
      )}
    </span>
  ));
}

export default function AssistantWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Starter chips follow the screen. A modal sets the topic; otherwise a
  // MetaMask (injected) user gets the gas/account chips, everyone else default.
  const { topic } = useAssistant();
  const { connector, isConnected } = useAccount();
  const isInjected =
    isConnected && !!connector && connector.id !== "coinbaseWalletSDK";
  const effectiveTopic: AssistantTopic =
    topic !== "default" ? topic : isInjected ? "metamask" : "default";
  const chips = CHIPS[effectiveTopic];

  // Keep the newest message in view.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, loading]);

  // Focus the input when the panel opens.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Mobile: size the sheet straight from the visual viewport so the keyboard
  // never covers the input. iOS doesn't shrink the layout viewport for the
  // keyboard, so CSS units (vh/dvh) can't be trusted — we measure the visible
  // area and set height + bottom in px. Desktop (sm+) ignores all of this.
  const [isMobile, setIsMobile] = useState(false);
  const [vp, setVp] = useState<{ height: number; offsetTop: number } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Mobile is a full-screen sheet sized to the visual viewport. iOS doesn't shrink
  // the layout viewport for the keyboard, so we measure it: the sheet shrinks from
  // the bottom as the keyboard opens, keeping the input just above the keys.
  useEffect(() => {
    if (!open || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onChange = () => setVp({ height: vv.height, offsetTop: vv.offsetTop });
    onChange();
    vv.addEventListener("resize", onChange);
    vv.addEventListener("scroll", onChange);
    return () => {
      vv.removeEventListener("resize", onChange);
      vv.removeEventListener("scroll", onChange);
    };
  }, [open]);

  // Lock the page behind so dragging the sheet never scrolls or "pulls back" the app.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const sheetStyle: React.CSSProperties =
    isMobile && vp
      ? { top: vp.offsetTop, height: vp.height, transition: "height 0.2s ease-out" }
      : {};

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || loading) return;
    setInput("");
    // Send recent history so follow-ups ("sì, spiegami") keep context.
    const convo: Msg[] = [...messages, { role: "user", content: question }];
    setMessages(convo);
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: convo.slice(-10) }),
      });

      // Errors (rate limit / forbidden / bad input) come back as JSON, not a
      // stream — surface the server's Italian message if there is one.
      if (!res.ok || !res.body) {
        let msg = "Problema momentaneo. Riprova tra poco.";
        try {
          const d = await res.json();
          if (typeof d?.error === "string") msg = d.error;
        } catch {}
        setMessages((m) => [...m, { role: "assistant", content: msg }]);
        return;
      }

      // Stream the answer in, typing it out live.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      let started = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        if (!started) {
          started = true;
          setLoading(false);
          setMessages((m) => [...m, { role: "assistant", content: acc }]);
        } else {
          setMessages((m) => {
            const copy = m.slice();
            copy[copy.length - 1] = { role: "assistant", content: acc };
            return copy;
          });
        }
      }
      if (!started) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            content: "Scusa, non sono riuscito a rispondere. Riprova tra poco.",
          },
        ]);
      }
    } catch {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: "Problema momentaneo. Riprova tra poco." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      {/* Collapsed launcher — looks like an input, reads "Una domanda?". Full-width
          bar on mobile, compact pill on web (bottom-right). */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="Apri l'assistente"
          className="fixed z-40 bottom-4 right-4 left-4 sm:left-auto flex items-center gap-3 bg-mint-50 border-[1.5px] border-mint-300 rounded-full pl-4 pr-2 py-2 shadow-card hover:shadow-modal hover:border-mint-400 transition active:scale-[0.98]"
        >
          <ChatIcon className="w-5 h-5 text-mint-600 shrink-0" />
          <span className="flex-1 text-left text-sm text-warmGray-600 sm:pr-4">
            Una domanda?
          </span>
          <span className="w-8 h-8 rounded-full bg-terracotta-500 text-white flex items-center justify-center shrink-0">
            <SendArrow className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Open panel — full-screen sheet on mobile, floating card bottom-right on web. */}
      {open && (
        <div
          style={sheetStyle}
          className="fixed z-50 flex flex-col bg-card overflow-hidden shadow-modal inset-x-0 top-0 h-[100dvh] sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:left-auto sm:w-[380px] sm:h-[560px] sm:max-h-[calc(100vh-2.5rem)] sm:rounded-2xl sm:border-[1.5px] sm:border-mint-200"
        >
          {/* Verde-menta header — vintage Italian mint (Vespa / F40), NOT clinical
              teal. Soft pastel + ink text reads elegant; white-on-saturated read
              like scrubs. Swatch is local on purpose (doesn't touch app-wide mint).
              To taste other greens, change the bg-[...] hex only:
                #B7E3D2 lighter/airier (current) · #A6DAC5 verde menta
                #93D3BA F40 (cooler) · #B9D9A6 pistachio · #A6C9B6 sage (dustier) */}
          <div className="flex items-center justify-between px-5 py-3.5 bg-[#B7E3D2] text-ink shrink-0">
            <div>
              <p className="font-display text-lg leading-none">Assistente</p>
              <p className="text-ink/55 text-xs mt-1.5">
                Qui per aiutarti · al sicuro
              </p>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Chiudi"
              className="text-ink/45 hover:text-ink text-3xl leading-none -mt-1"
            >
              ×
            </button>
          </div>

          {/* Messages — bottom-anchored (min-h-full + justify-end) so a short
              conversation sits just above the input instead of stranded at the top. */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain">
            <div className="min-h-full flex flex-col justify-end gap-3 px-4 py-4">
            {messages.length === 0 && (
              <div className="space-y-4">
                <p className="text-warmGray-600 text-sm leading-relaxed">
                  Ciao! Sono qui per aiutarti con Salvadanaio. Chiedimi pure come
                  caricare o prelevare i fondi.
                </p>
                <div className="flex flex-wrap gap-2">
                  {chips.map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s)}
                      className="text-xs text-mint-700 bg-mint-50 hover:bg-mint-100 border border-mint-200 rounded-full px-3 py-1.5 transition active:scale-[0.97]"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div
                key={i}
                className={m.role === "user" ? "flex justify-end" : "flex justify-start"}
              >
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] bg-warmGray-100 text-ink rounded-2xl rounded-br-sm px-3.5 py-2.5 text-sm leading-relaxed"
                      : "max-w-[92%] bg-mint-50 text-ink rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-sm leading-relaxed"
                  }
                >
                  {m.role === "assistant" ? formatAnswer(m.content) : m.content}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-mint-50 rounded-2xl rounded-bl-sm px-4 py-3 flex gap-1.5">
                  <span className="w-1.5 h-1.5 bg-mint-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1.5 h-1.5 bg-mint-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1.5 h-1.5 bg-mint-400 rounded-full animate-bounce" />
                </div>
              </div>
            )}
            </div>
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="shrink-0 border-t border-warmGray-200/70 p-3 flex items-center gap-2 bg-card"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Scrivi una domanda…"
              maxLength={1000}
              autoComplete="off"
              enterKeyHint="send"
              inputMode="text"
              autoCapitalize="sentences"
              className="flex-1 bg-warmGray-50 border border-warmGray-200 rounded-full px-4 py-2.5 text-sm text-ink placeholder:text-warmGray-400 outline-none focus:border-mint-300 focus:ring-2 focus:ring-mint-100 transition"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Invia"
              className="shrink-0 w-10 h-10 rounded-full bg-terracotta-500 hover:bg-terracotta-600 disabled:bg-warmGray-200 disabled:text-warmGray-400 text-white flex items-center justify-center transition active:scale-95"
            >
              <SendArrow className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </ModalPortal>
  );
}
