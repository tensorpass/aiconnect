// Google's Gen AI SDK, unchanged but for its HTTP options: content streamed, with a function
// calling loop.

import type { ChatTurn } from '@tensorpass/aiconnect-react';
import { GoogleGenAI } from '@google/genai';
import type { Content, Part } from '@google/genai';
import type { ReplayStep } from './sdkHistory.ts';
import { replaySteps } from './sdkHistory.ts';
import { catalogTools, MAX_STEPS, runTool } from './sdkRun.ts';
import type { SdkRunner } from './sdkRun.ts';

function googleStep(step: ReplayStep): Content[] {
  const parts: Part[] = [
    ...(step.text ? [{ text: step.text }] : []),
    ...step.calls.map(({ call }) => ({ functionCall: { id: call.id, name: call.name, args: call.arguments } })),
  ];
  const responses: Part[] = step.calls.map(({ call, result }) => ({
    functionResponse: { id: call.id, name: call.name, response: { output: result } },
  }));
  return [{ role: 'model', parts }, ...(responses.length ? [{ role: 'user' as const, parts: responses }] : [])];
}

function googleTurn(turn: ChatTurn): Content[] {
  return [{ role: 'user', parts: [{ text: turn.question }] }, ...replaySteps(turn).flatMap(googleStep)];
}

// Completed turns and the question just asked, without thought signatures. Those belong to the parts
// streamed during the turn that is still running, which this history does not have.
export function googleContents(history: readonly ChatTurn[], question: string): Content[] {
  return [...history.flatMap(googleTurn), { role: 'user', parts: [{ text: question }] }];
}

export const runGoogle: SdkRunner = async (run) => {
  const { aiconnect } = run;
  const client = new GoogleGenAI({ apiKey: aiconnect.sdkOptions.apiKey, httpOptions: { fetch: aiconnect.fetch } });
  const functionDeclarations = (await catalogTools()).map((tool) => ({
    name: tool.name, description: tool.description, parametersJsonSchema: tool.inputSchema,
  }));
  const config = { systemInstruction: run.system, tools: [{ functionDeclarations }], abortSignal: run.signal };
  const contents = googleContents(run.history, run.question);
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const parts: Part[] = [];
    for await (const chunk of await client.models.generateContentStream({ model: 'gemini-3-pro', contents, config })) {
      for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
        if (part.text && !part.thought) {
          run.onText(part.text);
        }
        // The part goes back as it arrived, including its thought signature. History from earlier
        // turns does not carry one; this turn's calls are still inside the contents above.
        parts.push(part);
      }
    }
    contents.push({ role: 'model', parts });
    const calls = parts.flatMap((part) => (part.functionCall ? [part.functionCall] : []));
    if (!calls.length) {
      return;
    }
    const responses: Part[] = [];
    for (const { id, name = '', args = {} } of calls) {
      const output = await runTool(run, { id: id ?? name, name, arguments: args }, step);
      responses.push({ functionResponse: { id, name, response: { output } } });
    }
    contents.push({ role: 'user', parts: responses });
  }
};
