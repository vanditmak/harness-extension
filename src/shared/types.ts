// Core data model for a "harness": a pipeline of commands, each running agents.
// Intentionally mirrors a Claude Code style `.claude/` layout (commands / agents /
// skills) so an exported harness is portable.

export type HarnessType = "greenfield" | "brownfield" | "assessment";

export interface Skill {
  name: string;
  /** SKILL.md markdown content. */
  markdown: string;
}

export interface AgentHooks {
  pre: string[];
  post: string[];
}

export interface Agent {
  name: string;
  role: string;
  /** Id of a detected VS Code language model (see DetectedModel.id). */
  modelId: string;
  skills: Skill[];
  hooks: AgentHooks;
  /** Allowed tool ids, e.g. ["read", "write", "list"]. */
  tools: string[];
  /** MCP server names — metadata only for now (e.g. "jira", "confluence"). */
  mcpServers: string[];
}

export interface Command {
  id: string;
  /** Slash-style name, e.g. "/requirements-captured". */
  name: string;
  /** The command.md prompt body. */
  prompt: string;
  agents: Agent[];
}

export interface HarnessMeta {
  name: string;
  type: HarnessType;
  requirement: string;
  technologies: string[];
  plan: string;
}

export interface Harness {
  meta: HarnessMeta;
  commands: Command[];
}

/** A language model surfaced by `vscode.lm.selectChatModels`. */
export interface DetectedModel {
  id: string;
  vendor: string;
  family: string;
  name: string;
  maxInputTokens?: number;
}

/** An AI agent CLI installed on the user's machine, or an AI VS Code extension. */
export interface DetectedCli {
  /** Provider id: "cli:<command>" or "ext:<extensionId>". */
  id: string;
  command: string;
  name: string;
  kind: "cli" | "extension";
  path?: string;
  /** True if the harness runner can execute it one-shot. */
  runnable: boolean;
}

/** Live status of a single agent during a run. */
export type RunStatus = "pending" | "running" | "done" | "error";

export interface AgentRunState {
  commandId: string;
  agentName: string;
  status: RunStatus;
  output: string;
  error?: string;
}
