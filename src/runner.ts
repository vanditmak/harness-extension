import * as vscode from "vscode";
import { resolveModel } from "./ai/models";
import { isRunnableCli, runViaCli } from "./ai/cliAgents";
import { readFile, writeFile, listFiles, hasWorkspace } from "./tools/fsTools";
import type { Harness, Agent, AgentRunState } from "./shared/types";

export interface RunCallbacks {
  onState: (states: AgentRunState[]) => void;
  onChunk: (commandId: string, agentName: string, chunk: string) => void;
  onDone: () => void;
}

const MAX_TOOL_ITERATIONS = 6;

/**
 * Execute the harness command-by-command, agent-by-agent. Each agent runs as a
 * bounded tool-calling loop against a detected language model. Outputs from
 * earlier agents are threaded forward as context.
 */
export async function runHarness(
  harness: Harness,
  token: vscode.CancellationToken,
  cb: RunCallbacks
): Promise<void> {
  const states: AgentRunState[] = [];
  for (const command of harness.commands) {
    for (const agent of command.agents) {
      states.push({
        commandId: command.id,
        agentName: agent.name,
        status: "pending",
        output: "",
      });
    }
  }
  cb.onState(states);

  const transcript: string[] = [];

  for (const command of harness.commands) {
    for (const agent of command.agents) {
      if (token.isCancellationRequested) {
        return;
      }
      const state = states.find(
        (s) => s.commandId === command.id && s.agentName === agent.name
      )!;
      state.status = "running";
      cb.onState([...states]);

      try {
        const output = await runAgent(
          harness,
          command.prompt,
          agent,
          transcript,
          token,
          (chunk) => {
            state.output += chunk;
            cb.onChunk(command.id, agent.name, chunk);
          }
        );
        transcript.push(`### ${command.name} — ${agent.name}\n${output}`);
        state.status = "done";
      } catch (err: any) {
        state.status = "error";
        state.error = String(err?.message ?? err);
      }
      cb.onState([...states]);
    }
  }
  cb.onDone();
}

async function runAgent(
  harness: Harness,
  commandPrompt: string,
  agent: Agent,
  transcript: string[],
  token: vscode.CancellationToken,
  onChunk: (chunk: string) => void
): Promise<string> {
  const system = buildAgentInstructions(harness, commandPrompt, agent, transcript);

  // If the user picked an installed agent CLI for this agent, run that instead
  // of a VS Code language model. The CLI does its own file edits in the workspace.
  if (agent.modelId.startsWith("cli:")) {
    if (!isRunnableCli(agent.modelId)) {
      throw new Error(
        `Selected CLI '${agent.modelId.slice(4)}' is detected but not runnable one-shot yet. Pick a VS Code model or a runnable CLI.`
      );
    }
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    return runViaCli(agent.modelId, system, cwd, onChunk, token);
  }

  const model = await resolveModel(agent.modelId);
  if (!model) {
    throw new Error("No language model available (is Copilot signed in?).");
  }

  const messages: vscode.LanguageModelChatMessage[] = [
    vscode.LanguageModelChatMessage.User(system),
  ];

  const tools = buildTools(agent);
  const options: vscode.LanguageModelChatRequestOptions =
    tools.length > 0 ? { tools } : {};

  let full = "";

  for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
    if (token.isCancellationRequested) {
      break;
    }
    const response = await model.sendRequest(messages, options, token);

    const toolCalls: vscode.LanguageModelToolCallPart[] = [];
    const assistantParts: (
      | vscode.LanguageModelTextPart
      | vscode.LanguageModelToolCallPart
    )[] = [];

    for await (const part of response.stream) {
      if (part instanceof vscode.LanguageModelTextPart) {
        full += part.value;
        onChunk(part.value);
        assistantParts.push(part);
      } else if (part instanceof vscode.LanguageModelToolCallPart) {
        toolCalls.push(part);
        assistantParts.push(part);
      }
    }

    if (toolCalls.length === 0) {
      break;
    }

    // Record the assistant turn (with its tool calls) then answer each call.
    messages.push(vscode.LanguageModelChatMessage.Assistant(assistantParts));
    const resultParts: vscode.LanguageModelToolResultPart[] = [];
    for (const call of toolCalls) {
      const result = await invokeTool(call.name, call.input, onChunk);
      resultParts.push(
        new vscode.LanguageModelToolResultPart(call.callId, [
          new vscode.LanguageModelTextPart(result),
        ])
      );
    }
    messages.push(vscode.LanguageModelChatMessage.User(resultParts));
  }

  return full;
}

function buildAgentInstructions(
  harness: Harness,
  commandPrompt: string,
  agent: Agent,
  transcript: string[]
): string {
  const skills = agent.skills
    .map((s) => `## Skill: ${s.name}\n${s.markdown}`)
    .join("\n\n");
  const prior = transcript.length
    ? `\n\nWork completed by previous agents:\n${transcript.join("\n\n")}`
    : "";
  const toolNote = agent.tools.length
    ? `\nYou may call these tools: ${agent.tools.join(", ")}. Use them to read or write files in the workspace.`
    : "";

  return `You are "${agent.name}", role: ${agent.role}.
Project: ${harness.meta.name} (${harness.meta.type}).
Overall requirement: ${harness.meta.requirement}
${harness.meta.technologies.length ? `Technologies: ${harness.meta.technologies.join(", ")}` : ""}

Your skills:
${skills || "(none)"}

Your task for this step:
${commandPrompt}
${toolNote}${prior}

Do the work for your step. When finished, summarize what you produced.`;
}

function buildTools(agent: Agent): vscode.LanguageModelChatTool[] {
  if (!hasWorkspace()) {
    return [];
  }
  const tools: vscode.LanguageModelChatTool[] = [];
  if (agent.tools.includes("read")) {
    tools.push({
      name: "read",
      description: "Read a UTF-8 text file from the workspace.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Workspace-relative path" } },
        required: ["path"],
      },
    });
  }
  if (agent.tools.includes("write")) {
    tools.push({
      name: "write",
      description: "Create or overwrite a UTF-8 text file in the workspace.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Workspace-relative path" },
          content: { type: "string", description: "File contents" },
        },
        required: ["path", "content"],
      },
    });
  }
  if (agent.tools.includes("list")) {
    tools.push({
      name: "list",
      description: "List entries of a workspace directory.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Workspace-relative dir (default '.')" } },
      },
    });
  }
  return tools;
}

async function invokeTool(
  name: string,
  input: any,
  onChunk: (chunk: string) => void
): Promise<string> {
  try {
    if (name === "read") {
      const content = await readFile(String(input?.path ?? ""));
      onChunk(`\n  ↳ read ${input?.path}\n`);
      return content.slice(0, 20000);
    }
    if (name === "write") {
      await writeFile(String(input?.path ?? ""), String(input?.content ?? ""));
      onChunk(`\n  ↳ wrote ${input?.path}\n`);
      return `Wrote ${input?.path}`;
    }
    if (name === "list") {
      const entries = await listFiles(String(input?.path ?? "."));
      return entries.join("\n");
    }
    return `Unknown tool: ${name}`;
  } catch (err: any) {
    return `Tool error: ${String(err?.message ?? err)}`;
  }
}
