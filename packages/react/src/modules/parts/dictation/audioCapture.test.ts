// Unit tests for microphone capture (audioCapture.ts): speech constraints, PCM worklet wiring,
// frame forwarding, cleanup when worklet loading fails, and idempotent stopping.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startCapture } from './audioCapture.ts';
import { PCM_WORKLET_URL } from './pcmWorkletUrl.ts';

interface FrameEvent {
  data: { pcm: Int16Array; level: number };
}

interface Harness {
  constraintCalls: MediaStreamConstraints[];
  addedModules: string[];
  workletArgs: { context: unknown; name: string }[];
  sourceConnections: unknown[];
  nodeConnections: unknown[];
  sourceCreatedWith: unknown[];
  trackStops: number;
  contextConstructs: number;
  contextCloses: number;
  sourceDisconnects: number;
  nodeDisconnects: number;
  destination: object;
  latestNode: { port: { onmessage: ((event: FrameEvent) => void) | null } } | null;
}

function restoreGlobals(t: { after: (fn: () => void) => void }, keys: readonly string[]) {
  const descriptors = keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  t.after(() => {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) {
        Object.defineProperty(globalThis, key, descriptor);
      } else {
        Reflect.deleteProperty(globalThis, key);
      }
    }
  });
}

function createHarnessState(): Harness {
  return {
    constraintCalls: [],
    addedModules: [],
    workletArgs: [],
    sourceConnections: [],
    nodeConnections: [],
    sourceCreatedWith: [],
    trackStops: 0,
    contextConstructs: 0,
    contextCloses: 0,
    sourceDisconnects: 0,
    nodeDisconnects: 0,
    destination: { kind: 'destination' },
    latestNode: null,
  };
}

function fakeAudioContextClass(state: Harness, addModuleError?: unknown) {
  const source = {
    connect: (target: unknown) => {
      state.sourceConnections.push(target);
      return target;
    },
    disconnect: () => {
      state.sourceDisconnects += 1;
    },
  };
  return class FakeAudioContext {
    destination = state.destination;
    audioWorklet = {
      addModule: (url: string) => {
        state.addedModules.push(url);
        return addModuleError ? Promise.reject(addModuleError) : Promise.resolve();
      },
    };
    constructor() {
      state.contextConstructs += 1;
    }
    createMediaStreamSource(mediaStream: unknown) {
      state.sourceCreatedWith.push(mediaStream);
      return source;
    }
    close() {
      state.contextCloses += 1;
      return Promise.resolve();
    }
  };
}

function fakeWorkletNodeClass(state: Harness) {
  return class FakeAudioWorkletNode {
    port: { onmessage: ((event: FrameEvent) => void) | null } = { onmessage: null };
    constructor(context: unknown, name: string) {
      state.workletArgs.push({ context, name });
      state.latestNode = this;
    }
    connect(target: unknown) {
      state.nodeConnections.push(target);
      return target;
    }
    disconnect() {
      state.nodeDisconnects += 1;
    }
  };
}

function installAudioHarness(
  t: { after: (fn: () => void) => void },
  options: { getUserMediaError?: unknown; addModuleError?: unknown } = {},
): Harness {
  restoreGlobals(t, ['navigator', 'AudioContext', 'AudioWorkletNode']);
  const state = createHarnessState();
  const tracks = [
    { stop: () => { state.trackStops += 1; } },
    { stop: () => { state.trackStops += 1; } },
  ];
  const stream = { getTracks: () => tracks };

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: (constraints: MediaStreamConstraints) => {
          state.constraintCalls.push(constraints);
          return options.getUserMediaError
            ? Promise.reject(options.getUserMediaError)
            : Promise.resolve(stream);
        },
      },
    },
  });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: fakeAudioContextClass(state, options.addModuleError),
  });
  Object.defineProperty(globalThis, 'AudioWorkletNode', {
    configurable: true,
    value: fakeWorkletNodeClass(state),
  });
  return state;
}

test('opens the microphone with speech constraints, wires the worklet and forwards frames', async (t) => {
  const harness = installAudioHarness(t);
  const frames: { pcm: Int16Array; level: number }[] = [];

  await startCapture({ onFrame: (pcm, level) => frames.push({ pcm, level }) });

  assert.deepEqual(harness.constraintCalls, [{
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  }]);
  assert.deepEqual(harness.addedModules, [PCM_WORKLET_URL]);
  assert.equal(harness.sourceCreatedWith.length, 1);
  assert.equal(harness.workletArgs.length, 1);
  assert.equal(harness.workletArgs[0].name, 'aiconnect-pcm');
  assert.equal(harness.sourceConnections[0], harness.latestNode);
  assert.deepEqual(harness.nodeConnections, [harness.destination]);

  const pcm = new Int16Array([120, -340]);
  harness.latestNode?.port.onmessage?.({ data: { pcm, level: 0.42 } });
  assert.deepEqual(frames, [{ pcm, level: 0.42 }]);
});

test('stopping clears the worklet handler, disconnects nodes, releases tracks and closes once', async (t) => {
  const harness = installAudioHarness(t);
  const capture = await startCapture({ onFrame: () => {} });

  capture.stop();
  capture.stop();

  assert.equal(harness.latestNode?.port.onmessage, null);
  assert.equal(harness.sourceDisconnects, 1);
  assert.equal(harness.nodeDisconnects, 1);
  assert.equal(harness.trackStops, 2);
  assert.equal(harness.contextCloses, 1);
});

test('releases microphone tracks and closes the context when worklet loading fails', async (t) => {
  const harness = installAudioHarness(t, { addModuleError: new Error('worklet failed') });

  await assert.rejects(startCapture({ onFrame: () => {} }), { message: 'worklet failed' });

  assert.equal(harness.trackStops, 2);
  assert.equal(harness.contextCloses, 1);
  assert.equal(harness.sourceCreatedWith.length, 0);
  assert.equal(harness.workletArgs.length, 0);
});

test('propagates a microphone error without creating an AudioContext', async (t) => {
  const harness = installAudioHarness(t, {
    getUserMediaError: new DOMException('Permission denied', 'NotAllowedError'),
  });

  await assert.rejects(startCapture({ onFrame: () => {} }), { name: 'NotAllowedError' });

  assert.equal(harness.contextConstructs, 0);
});