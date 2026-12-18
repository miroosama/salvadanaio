"use client";

import { useEffect, useState } from "react";

// In-app browsers (X, Instagram, Facebook, TikTok…) can't run the Coinbase Smart
// Wallet connect (the popup's window.opener is severed), and iOS/X don't let a
// site force-open Safari. So the one reliable path is: copy the link, open it in
// a real browser. This banner makes that single step obvious.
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

  // Show when we detect an in-app browser OR when a connect attempt fails
  // (catches in-app browsers our UA sniff misses, e.g. some X builds).
  if (!detected && !connectFailed) return null;

  const browser = isAndroid ? "Chrome" : "Safari";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(SITE_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 4000);
    } catch {
      // clipboard blocked — the instruction below still tells them what to do
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-900 leading-relaxed space-y-3">
      <p className="font-semibold text-base">Apri in {browser} per continuare</p>
      <p className="text-sm text-amber-800">
        Il browser dentro X (e le altre app) non può collegare il wallet. È un
        secondo: <strong>copia il link</strong> qui sotto, apri {browser} e
        incollalo.
      </p>
      <button
        onClick={copyLink}
        className="w-full py-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold text-sm transition active:scale-[0.98]"
      >
        {copied ? `✓ Copiato — ora aprilo in ${browser}` : "Copia il link"}
      </button>
    </div>
  );
}
