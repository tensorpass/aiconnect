// The refund example of the skill's SKILL.md, run as a site copies it. The browser may send one approved call again
// when the connection drops before the answer, and the copy carries the same idempotency key and approval token.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import {
  APPROVAL_TOKEN_META, IDEMPOTENCY_KEY_META, issueApprovalToken, MemoryApprovalTokenStore, verifyApprovalToken,
} from '@tensorpass/aiconnect/approval-token';

const APPROVAL_KEY = 'a key of 32 bytes for these tests';

// The handler of issue_refund as the code block of SKILL.md registers it, with `db` and `refund` given by the test.
async function refundHandler(scope) {
  const skill = await readFile(new URL('../SKILL.md', import.meta.url), 'utf8');
  const block = [...skill.matchAll(/```ts\r?\n([\s\S]*?)```/g)].map(([, code]) => code)
    .find((code) => code.includes('registerTool(\'issue_refund\''));
  let handler;
  const server = { registerTool: (name, config, run) => { handler = run; } };
  const names = {
    ...scope, server, APPROVAL_KEY, randomUUID, APPROVAL_TOKEN_META, IDEMPOTENCY_KEY_META, verifyApprovalToken,
  };
  const code = stripTypeScriptTypes(block.replace(/^import .*$/gm, ''));
  new Function(...Object.keys(names), code)(...Object.values(names));
  return handler;
}

// The refunds table, whose idempotency_key column is unique. A transaction that throws takes its rows back.
function refundsTable() {
  let rows = [];
  const query = async (sql, [key, visitor, order]) => {
    if (sql.startsWith('SELECT')) {
      return { rows: rows.filter((row) => row.key === key && row.visitor === visitor) };
    }
    const held = rows.some((row) => row.key === key);
    rows = held ? rows : [...rows, { key, visitor, order_id: order }];
    return { rows: [], rowCount: held ? 0 : 1 };
  };
  const transaction = async (work) => {
    const before = rows;
    try {
      return await work(query);
    } catch (error) {
      rows = before;
      throw error;
    }
  };
  return { query, transaction };
}

test('an approved refund the browser sends twice refunds once, and the copy reads the same answer', async () => {
  const refunds = [];
  const refund = async ({ order }, options) => {
    refunds.push({ order, idempotencyKey: options?.idempotencyKey });
  };
  const issueRefund = await refundHandler({
    db: refundsTable(), inputSchema: {}, session: { id: 'ada' }, store: new MemoryApprovalTokenStore(), refund,
  });
  const token = issueApprovalToken(
    { toolName: 'issue_refund', arguments: { order: 7 }, visitorId: 'ada', expiresAt: Date.now() + 60_000 },
    APPROVAL_KEY,
  );
  const extra = { _meta: { [APPROVAL_TOKEN_META]: token, [IDEMPOTENCY_KEY_META]: 'call-1' } };
  const first = await issueRefund({ order: 7 }, extra);
  const copy = await issueRefund({ order: 7 }, extra);
  assert.deepEqual(first, { content: [{ type: 'text', text: 'Order 7 is refunded' }] });
  assert.deepEqual(copy, first);
  assert.deepEqual(refunds, [{ order: 7, idempotencyKey: 'call-1' }]);
});
