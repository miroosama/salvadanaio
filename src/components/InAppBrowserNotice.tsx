"use client";

import { useEffect, useState } from "react";

// In-app browsers (X, Instagram, Facebook, TikTok…) open the Coinbase Smart
// Wallet popup in a disconnected context, severing window.opener — the connect
// fails. iOS/X don't allow a site to force-open Safari, so the reliable paths are
// copy-link or the in-app browser's own "Open in …" menu. The redirect button is
// a best-effort try (works in IG/FB, ignored by X).
export function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const markers =
    /(Twitter|FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|Telegram|MicroMessenger|Line\/|GSA|Bytedance|TikTok|musical_ly)/i;
  if (markers.test(ua)) return true;
  if (/iPhone|iPad|iPod/i.test(ua) && !/Safari/i.test(ua)) return true;
  if (/Android/i.test(ua) && /;\s*wv\)/i.test(ua)) return true;
  return false;
}

const SITE_URL = "https://salvadanaio.app";

export default function InAppBrowserNotice({
  connectFailed = false,
}: {
  connectFailed?: boolean;
}) {
  const [detected, setDetected] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    setIsAndroid(/Android/i.test(ua));
    setDetected(isInAppBrowser());
  }, []);

  // Show when we detect an in-app browser OR when a connect attempt failed
  // (catches in-app browsers our UA sniff misses, e.g. some X builds).
  if (!detected && !connectFailed) return null;

  const browser = isAndroid ? "Chrome" : "Safari";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(SITE_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // clipboard blocked — the menu instruction below still works
    }
  };

  // Best-effort escape: honored by some in-app browsers (IG/FB), ignored by X.
  const openExternally = () => {
    window.location.href = isAndroid
      ? "intent://salvadanaio.app/#Intent;scheme=https;package=com.android.chrome;end"
      : "x-safari-https://salvadanaio.app";
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900 leading-relaxed space-y-3">
      <p className="font-semibold">Apri in {browser} per collegarti</p>
      <p className="text-amber-800">
        Il browser dentro le app (X, Instagram…) non permette di collegare il
        wallet. Copia il link e incollalo in {browser} — oppure tocca il menu
        (⋯ o l&apos;icona di condivisione) e scegli &ldquo;Apri in {browser}&rdquo;.
      </p>
      <button
        onClick={copyLink}
        className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold transition active:scale-[0.98]"
      >
        {copied ? `Copiato! Ora incollalo in ${browser}` : "Copia il link"}
      </button>
      <button
        onClick={openExternally}
        className="w-full text-center text-xs text-amber-700 underline underline-offset-2"
      >
        Prova ad aprire direttamente in {browser}
      </button>
    </div>
  );
}
