# Reproduce: the sign-in return page under a nonce CSP in Next.js

This builds a throwaway app with three copies of the return page and opens each one in Chromium:

| Route | Page | CSP | Expected |
| --- | --- | --- | --- |
| `/aiconnect/before` | static | nonce | scripts blocked, `finishSignIn()` never runs |
| `/aiconnect/after` | awaits `connection()` | nonce | `finishSignIn()` runs |
| `/aiconnect/control` | static | none | `finishSignIn()` runs |

No sign-in is waiting in a fresh browser, so `finishSignIn()` returns `'none'`. No account or site key is needed.

The app leaves `cacheComponents` off. Run the blocks in order in one shell, with Node.js 26 and port 39170 free. They install from npm and download Chromium.

## 1. Create the app

```bash
cd "$(mktemp -d)"
mkdir -p app/aiconnect/before app/aiconnect/after app/aiconnect/control

cat > package.json <<'EOF'
{
  "private": true,
  "dependencies": {
    "@tensorpass/aiconnect": "0.1.26",
    "next": "16.5.3",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "devDependencies": {
    "@types/node": "26.6.12",
    "@types/react": "19.3.4",
    "@types/react-dom": "19.3.0",
    "playwright": "1.66.1",
    "typescript": "6.0.3"
  }
}
EOF

cat > app/layout.tsx <<'EOF'
import type { ReactNode } from 'react';

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
EOF

cat > app/aiconnect/SignInReturn.tsx <<'EOF'
'use client';

import { useEffect } from 'react';
import { finishSignIn } from '@tensorpass/aiconnect/callback';

export function SignInReturn() {
  useEffect(() => {
    document.documentElement.dataset.signIn = String(finishSignIn());
  }, []);
  return null;
}
EOF

cat > app/aiconnect/before/page.tsx <<'EOF'
import { SignInReturn } from '../SignInReturn';

export default function Page() {
  return <SignInReturn />;
}
EOF
cp app/aiconnect/before/page.tsx app/aiconnect/control/page.tsx

cat > app/aiconnect/after/page.tsx <<'EOF'
import { connection } from 'next/server';
import { SignInReturn } from '../SignInReturn';

export default async function Page() {
  await connection();
  return <SignInReturn />;
}
EOF

cat > proxy.ts <<'EOF'
import { type NextRequest, NextResponse } from 'next/server';

// The nonce policy of Next.js's CSP guide, on every route but the control.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; object-src 'none'`;
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = { matcher: ['/aiconnect/before', '/aiconnect/after'] };
EOF
```

## 2. Write the browser test

```bash
cat > check.mjs <<'EOF'
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.argv[2];
const browser = await chromium.launch();
const parser = await browser.newPage();

async function open(route) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => window.violations.push(event.effectiveDirective));
  });
  const response = await page.goto(`${origin}/aiconnect/${route}`);
  assert.equal(response.status(), 200);
  // The browser's own HTML parser reads the script tags of the document as the server sent it.
  const nonces = await parser.evaluate((html) => [...new DOMParser().parseFromString(html, 'text/html').scripts]
    .map((script) => script.getAttribute('nonce')), await response.text());
  assert.ok(nonces.length > 0);
  const headers = response.headers();
  const nonce = headers['content-security-policy']?.match(/'nonce-([^']+)'/)[1];
  return { context, page, nonces, nonce, cache: headers['cache-control'] };
}

const signIn = (page) => page.evaluate(() => document.documentElement.dataset.signIn ?? null);
const violations = (page) => page.evaluate(() => window.violations);

async function runs(page) {
  await page.waitForSelector('html[data-sign-in="none"]', { state: 'attached' });
  assert.deepEqual(await violations(page), []);
}

try {
  const before = await open('before');
  assert.ok(before.nonce);
  assert.match(before.cache, /s-maxage/);
  assert.ok(before.nonces.every((nonce) => nonce === null));
  // Once every script tag is refused, no script is left that could call finishSignIn().
  await before.page.waitForFunction((count) => window.violations.length >= count, before.nonces.length);
  assert.ok((await violations(before.page)).every((directive) => directive === 'script-src-elem'));
  assert.equal(await signIn(before.page), null);
  console.log(`before:  ${before.nonces.length} scripts, 0 with a nonce, blocked, finishSignIn() not run`);
  await before.context.close();

  const seen = new Set();
  for (let visit = 0; visit < 2; visit++) {
    const after = await open('after');
    assert.ok(after.nonce);
    assert.match(after.cache, /no-store/);
    assert.ok(after.nonces.every((nonce) => nonce === after.nonce));
    await runs(after.page);
    seen.add(after.nonce);
    console.log(`after:   ${after.nonces.length} scripts, all with the request's nonce, finishSignIn() returned none`);
    await after.context.close();
  }
  assert.equal(seen.size, 2);

  const control = await open('control');
  assert.equal(control.nonce, undefined);
  assert.match(control.cache, /s-maxage/);
  await runs(control.page);
  console.log('control: static, no CSP, finishSignIn() returned none');
  await control.context.close();

  console.log('PASS');
} finally {
  await browser.close();
}
EOF
```

## 3. Build and run

```bash
cat > run.sh <<'EOF'
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
npm install --no-fund
npm audit --audit-level=high
npx playwright install chromium
npx next build

./node_modules/.bin/next start -H 127.0.0.1 -p 39170 > server.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; wait $SERVER || true' EXIT

# Ready means that this server says so and serves the control page: another listener on the port does not count.
ready=
for _ in $(seq 60); do
  kill -0 $SERVER 2>/dev/null || break
  grep -q 'Ready in' server.log && curl -fs -m 2 -o /dev/null http://127.0.0.1:39170/aiconnect/control && ready=1 && break
  sleep 0.5
done
[ -n "$ready" ] || { cat server.log >&2; echo 'server not ready' >&2; exit 1; }

node check.mjs http://127.0.0.1:39170
EOF
bash run.sh
```

The build marks `/aiconnect/before` and `/aiconnect/control` as static (`○`) and `/aiconnect/after` as dynamic (`ƒ`). The test ends with `PASS`. `bash run.sh` exits 0 then, and nonzero when the install, the audit, the build, the server or the test fails. It stops the server it started, whether it passes or fails.
