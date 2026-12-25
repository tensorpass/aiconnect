// The demo's authenticator app secret, which a person adds to an authenticator app to type the shop's codes. The demo
// server gives it (server/approval/totp.ts): a real site gives each account its own secret once, at enrolment. The
// secret is long, so the demo offers a Copy button that writes the whole key to the clipboard and says so briefly,
// rather than leaving the visitor to select a long string by hand (#1241).

import { useEffect, useRef, useState } from 'react';

export function DemoTotpSecret() {
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/approval/totp', { signal: controller.signal })
      .then((response) => response.json() as Promise<{ secret: string }>)
      .then(({ secret: given }) => setSecret(given), () => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => () => {
    if (copiedTimer.current) {
      clearTimeout(copiedTimer.current);
    }
  }, []);
  if (!secret) {
    return null;
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      return;
    }
    setCopied(true);
    if (copiedTimer.current) {
      clearTimeout(copiedTimer.current);
    }
    copiedTimer.current = setTimeout(() => setCopied(false), 2_000);
  };
  return (
    <span className="playground-secret">
      Authenticator secret <code dir="ltr">{secret}</code>{' '}
      <button
        type="button"
        aria-label={copied ? 'Copied' : 'Copy the authenticator secret'}
        onClick={copy}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
