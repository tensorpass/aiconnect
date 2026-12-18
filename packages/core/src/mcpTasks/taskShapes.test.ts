// Unit tests for MCP task shape readers, stop-signal detection, and task outcome mapping (taskShapes.ts).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createdLegacyTask, createdTask, isCallToolResult, readTask, stoppedByVisitor, taskEnd } from './taskShapes.ts';

const aborted = (reason?: unknown) => {
  const controller = new AbortController();
  controller.abort(reason);
  return controller.signal;
};

test('stoppedByVisitor is true only for an AbortError DOMException on an aborted signal', () => {
  assert.equal(stoppedByVisitor(undefined), false);
  assert.equal(stoppedByVisitor(new AbortController().signal), false);
  assert.equal(stoppedByVisitor(aborted()), true);
  assert.equal(stoppedByVisitor(aborted(new Error('left page'))), false);
  assert.equal(stoppedByVisitor(aborted(new DOMException('timed out', 'TimeoutError'))), false);
  assert.equal(stoppedByVisitor(aborted(Object.assign(new Error('x'), { name: 'AbortError' }))), false);
});

test('isCallToolResult accepts records with an array content and rejects other values', () => {
  assert.equal(isCallToolResult({ content: [] }), true);
  assert.equal(isCallToolResult({}), false);
  assert.equal(isCallToolResult(null), false);
  assert.equal(isCallToolResult([]), false);
  assert.equal(isCallToolResult({ content: 'x' }), false);
});

test('readTask normalizes ttlMs from either revision and rejects invalid task shapes', () => {
  const working = (extra: Record<string, unknown>) => readTask({ taskId: 't1', status: 'working', ...extra });
  assert.deepEqual(working({ ttlMs: 5000 }), { taskId: 't1', status: 'working', ttlMs: 5000 });
  assert.deepEqual(working({ ttl: 3000 }), { taskId: 't1', status: 'working', ttlMs: 3000 });
  assert.equal(working({ ttlMs: 0, ttl: 500 })?.ttlMs, 0);
  assert.equal(working({ ttlMs: null, ttl: 300 })?.ttlMs, 300);
  for (const extra of [{ ttlMs: '5000' }, { ttl: '3000' }, { ttl: null }, {}]) {
    assert.equal(working(extra)?.ttlMs, null);
  }
  for (const bad of [null, [], {}, { status: 'working' }, { taskId: 123, status: 'working' }]) {
    assert.equal(readTask(bad), null);
  }
  assert.equal(readTask({ taskId: 't4', status: 'done' }), null);
});

test('readTask attaches valid completed results and resolves failed error text by precedence', () => {
  const result = { content: [] };
  assert.deepEqual(readTask({ taskId: 'c1', status: 'completed', result })?.result, result);
  for (const extra of [{ result: { content: 'x' } }, {}]) {
    const state = readTask({ taskId: 'c2', status: 'completed', ...extra });
    assert.ok(state !== null && !('result' in state));
  }
  const working = readTask({ taskId: 'w1', status: 'working', result });
  assert.ok(working !== null && !('result' in working));
  const failed = (extra: Record<string, unknown>) => readTask({ taskId: 'f1', status: 'failed', ...extra })?.error;
  assert.equal(failed({ error: { message: 'boom' }, statusMessage: 'status' }), 'boom');
  assert.equal(failed({ error: { message: 1 }, statusMessage: 'status' }), 'status');
  assert.equal(failed({ error: { message: '' }, statusMessage: 'status' }), 'the task failed');
  for (const extra of [{ statusMessage: '' }, { error: { message: '' } }, {}]) {
    assert.equal(failed(extra), 'the task failed');
  }
});

test('createdTask requires resultType task and createdLegacyTask reads the nested task field', () => {
  const task = { taskId: 't1', status: 'working', ttlMs: 1000 };
  assert.deepEqual(createdTask({ resultType: 'task', ...task }), task);
  assert.equal(createdTask({ ...task }), null);
  assert.equal(createdTask({ resultType: 'other', ...task }), null);
  assert.deepEqual(createdLegacyTask({ task }), task);
  assert.equal(createdLegacyTask({}), null);
  assert.equal(createdLegacyTask({ task: { taskId: 1, status: 'working' } }), null);
});

test('taskEnd maps every task status to its chat outcome', () => {
  const result = { content: [] };
  assert.equal(taskEnd({ taskId: 't1', status: 'working', ttlMs: null }), null);
  assert.deepEqual(taskEnd({ taskId: 't2', status: 'completed', ttlMs: null, result }), { result });
  assert.deepEqual(taskEnd({ taskId: 't3', status: 'completed', ttlMs: null }), {
    error: 'the task completed with no result',
  });
  assert.deepEqual(taskEnd({ taskId: 't4', status: 'cancelled', ttlMs: null }), { error: 'the task was cancelled' });
  assert.deepEqual(taskEnd({ taskId: 't5', status: 'input_required', ttlMs: null }), {
    error: 'the task asked for input the chat cannot give', open: true,
  });
  assert.deepEqual(taskEnd({ taskId: 't6', status: 'failed', ttlMs: null, error: 'custom' }), { error: 'custom' });
  assert.deepEqual(taskEnd({ taskId: 't7', status: 'failed', ttlMs: null }), { error: 'the task failed' });
});
