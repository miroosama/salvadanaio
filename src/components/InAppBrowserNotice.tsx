"use client";

import { useEffect, useState } from "react";

// In-app browsers (X/Twitter, Instagram, Facebook, TikTok, etc.) open the
// Coinbase Smart Wallet popup in a disconnected context, severing window.opener
// — so the wallet connect fails with Coinbase's "COOP / window.opener" error.
// Nothing on our side fixes the webview; the fix is to send users to a real browser.
function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const markers =
    /(Twitter|FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|Telegram|MicroMessenger|Line\/|GSA|Bytedance|TikTok|musical_ly)/i;
  if (markers.test(ua)) return true;
  // iOS in-app WKWebViews lack "Safari" in the UA (real Safari / SFSafariVC keep it).
  if (/iPhone|iPad|iPod/i.test(ua) && !/Safari/i.test(ua)) return true;
  // Android in-app WebViews report "; wv)".
  if (/Android/i.test(ua) && /;\s*wv\)/i.test(ua)) return true;
  return false;
}

const SITE_URL = "https://salvadanaio.app";

export default function InAppBrowserNotice() {
  const [show, setShow] = useState(false);
  // The in-app "Open in…" menu names the system browser: Safari on iOS, Chrome
  // on Android. Naming the right one makes the instruction tappable.
  const [browser, setBrowser] = useState("Safari");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    setBrowser(/Android/i.test(ua) ? "Chrome" : "Safari");
    setShow(isInAppBrowser());
  }, []);

  if (!show) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(SITE_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable — the instruction below still works
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900 leading-relaxed space-y-3">
      <div>
        <p className="font-semibold">Apri nel browser per collegarti</p>
        <p className="mt-1 text-amber-800">
          Questo browser non permette di collegare il wallet. Tocca il menu (⋯ o
          l&apos;icona di condivisione) e scegli &ldquo;Apri in {browser}&rdquo;,
          oppure copia il link e incollalo nel browser che preferisci.
        </p>
      </div>
      <button
        onClick={copyLink}
        className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold transition active:scale-[0.98]"
      >
        {copied ? "Link copiato!" : "Copia il link"}
      </button>
    </div>
  );
}
