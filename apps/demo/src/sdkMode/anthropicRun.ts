// The Anthropic SDK, unchanged but for its options: messages streamed, with a tool loop.

import type { ChatTurn } from '@tensorpass/aiconnect-react';
import Anthropic from '@anthropic-ai/sdk';
import type { ReplayStep } from './sdkHistory.ts';
import { replaySteps } from './sdkHistory.ts';
import { catalogTools, MAX_STEPS, runTool } from './sdkRun.ts';
import type { SdkRunner } from './sdkRun.ts';

function anthropicStep(step: ReplayStep): Anthropic.MessageParam[] {
  if (!step.calls.length) {
    return [{ role: 'assistant', content: step.text }];
  }
  const content: Anthropic.ContentBlockParam[] = [
    ...(step.text ? [{ type: 'text' as const, text: step.text }] : []),
    ...step.calls.map(({ call }) => ({
      type: 'tool_use' as const, id: call.id, name: call.name, input: call.arguments,
    })),
  ];
  const results: Anthropic.ToolResultBlockParam[] = step.calls.map(({ call, result }) => ({
    type: 'tool_result', tool_use_id: call.id, content: result,
  }));
  return [{ role: 'assistant', content }, { role: 'user', content: results }];
}

function anthropicTurn(turn: ChatTurn): Anthropic.MessageParam[] {
  return [{ role: 'user', content: turn.question }, ...replaySteps(turn).flatMap(anthropicStep)];
}

// Completed turns and the question just asked. The system prompt stays on the request, as the SDK takes it.
export function anthropicMessages(history: readonly ChatTurn[], question: string): Anthropic.MessageParam[] {
  return [...history.flatMap(anthropicTurn), { role: 'user', content: question }];
}

export const runAnthropic: SdkRunner = async (run) => {
  const client = new Anthropic(run.aiconnect.sdkOptions);
  const tools = (await catalogTools()).map((tool) => ({
    name: tool.name, description: tool.description, input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
  }));
  const messages = anthropicMessages(run.history, run.question);
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const stream = client.messages.stream(
      { model: 'claude-sonnet-5-6', max_tokens: 2048, system: run.system, messages, tools },
      { signal: run.signal },
    );
    stream.on('text', (delta) => run.onText(delta));
    const message = await stream.finalMessage();
    messages.push({ role: 'assistant', content: message.content });
    const uses = message.content.filter((block) => block.type === 'tool_use');
    if (!uses.length) {
      return;
    }
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const use of uses) {
      const call = { id: use.id, name: use.name, arguments: use.input as Record<string, unknown> };
      results.push({ type: 'tool_result', tool_use_id: use.id, content: await runTool(run, call, step) });
    }
    messages.push({ role: 'user', content: results });
  }
};
