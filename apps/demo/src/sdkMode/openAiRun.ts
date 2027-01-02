// The OpenAI SDK, unchanged but for its options: chat completions streamed, with a tool loop.

import type { ChatTurn } from '@tensorpass/aiconnect-react';
import OpenAI from 'openai';
import type { ReplayStep } from './sdkHistory.ts';
import { replaySteps } from './sdkHistory.ts';
import { catalogTools, MAX_STEPS, runTool } from './sdkRun.ts';
import type { SdkRunner } from './sdkRun.ts';

function openAiStep(step: ReplayStep): OpenAI.ChatCompletionMessageParam[] {
  const message: OpenAI.ChatCompletionAssistantMessageParam = { role: 'assistant', content: step.text };
  if (step.calls.length) {
    message.tool_calls = step.calls.map(({ call }) => ({
      id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) },
    }));
  }
  return [
    message,
    ...step.calls.map(({ call, result }) => ({ role: 'tool' as const, tool_call_id: call.id, content: result })),
  ];
}

function openAiTurn(turn: ChatTurn): OpenAI.ChatCompletionMessageParam[] {
  return [{ role: 'user', content: turn.question }, ...replaySteps(turn).flatMap(openAiStep)];
}

// The system prompt, the completed turns, and the question just asked, in OpenAI's message roles.
export function openAiMessages(system: string, history: readonly ChatTurn[], question: string):
  OpenAI.ChatCompletionMessageParam[] {
  return [{ role: 'system', content: system }, ...history.flatMap(openAiTurn), { role: 'user', content: question }];
}

export const runOpenAi: SdkRunner = async (run) => {
  const client = new OpenAI(run.aiconnect.sdkOptions);
  const tools = (await catalogTools()).map((tool) => ({
    type: 'function' as const,
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  }));
  const messages = openAiMessages(run.system, run.history, run.question);
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const stream = client.chat.completions.stream({ model: 'gpt-6-luna', messages, tools }, { signal: run.signal });
    stream.on('content', (delta) => run.onText(delta));
    const { message } = (await stream.finalChatCompletion()).choices[0];
    messages.push(message);
    const calls = (message.tool_calls ?? []).filter((call) => call.type === 'function');
    if (!calls.length) {
      return;
    }
    for (const call of calls) {
      const args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
      const content = await runTool(run, { id: call.id, name: call.function.name, arguments: args }, step);
      messages.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }
};
