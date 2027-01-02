// LangChain's ChatOpenAI, unchanged but for its client configuration: tools bound to the model,
// streamed, with a tool loop.

import type { ChatTurn } from '@tensorpass/aiconnect-react';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import type { AIMessageChunk, BaseMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import type { ReplayStep } from './sdkHistory.ts';
import { replaySteps } from './sdkHistory.ts';
import { catalogTools, MAX_STEPS, runTool } from './sdkRun.ts';
import type { SdkRunner } from './sdkRun.ts';

function langChainStep(step: ReplayStep): BaseMessage[] {
  const message = step.calls.length
    ? new AIMessage({
      content: step.text,
      tool_calls: step.calls.map(({ call }) => ({ id: call.id, name: call.name, args: call.arguments })),
    })
    : new AIMessage(step.text);
  return [
    message,
    ...step.calls.map(({ call, result }) => new ToolMessage({ tool_call_id: call.id, content: result })),
  ];
}

function langChainTurn(turn: ChatTurn): BaseMessage[] {
  return [new HumanMessage(turn.question), ...replaySteps(turn).flatMap(langChainStep)];
}

// The system prompt, the completed turns, and the question just asked.
export function langChainMessages(system: string, history: readonly ChatTurn[], question: string): BaseMessage[] {
  return [new SystemMessage(system), ...history.flatMap(langChainTurn), new HumanMessage(question)];
}

export const runLangChain: SdkRunner = async (run) => {
  const { sdkOptions } = run.aiconnect;
  const model = new ChatOpenAI({ apiKey: sdkOptions.apiKey, model: 'gpt-6-luna', configuration: sdkOptions })
    .bindTools((await catalogTools()).map((tool) => ({
      type: 'function' as const,
      function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
    })));
  const messages = langChainMessages(run.system, run.history, run.question);
  for (let step = 0; step < MAX_STEPS; step += 1) {
    let answer: AIMessageChunk | undefined;
    for await (const chunk of await model.stream(messages, { signal: run.signal })) {
      if (typeof chunk.content === 'string' && chunk.content) {
        run.onText(chunk.content);
      }
      answer = answer ? answer.concat(chunk) : chunk;
    }
    if (!answer) {
      return;
    }
    messages.push(answer);
    if (!answer.tool_calls?.length) {
      return;
    }
    for (const call of answer.tool_calls) {
      const id = call.id ?? call.name;
      const content = await runTool(run, { id, name: call.name, arguments: call.args }, step);
      messages.push(new ToolMessage({ tool_call_id: id, content }));
    }
  }
};
