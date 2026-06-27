import { exec, spawn } from "child_process";
import * as vscode from "vscode";
import type { DetectedCli } from "../shared/types";

// Known AI agent CLIs we probe for on the user's PATH. `runnable` means we know
// a non-interactive one-shot invocation, so the harness runner can execute it.
interface CliSpec {
  command: string;
  name: string;
  runnable: boolean;
  /** Fixed args before the prompt. */
  args?: string[];
  /** How the prompt is delivered: as the last argv, or via stdin (long prompts). */
  promptVia?: "arg" | "stdin";
}

const KNOWN_CLIS: CliSpec[] = [
  { command: "claude", name: "Claude Code", runnable: true, args: ["-p"], promptVia: "arg" },
  { command: "gemini", name: "Gemini CLI", runnable: true, args: ["-p"], promptVia: "arg" },
  { command: "codex", name: "OpenAI Codex CLI", runnable: true, args: ["exec"], promptVia: "arg" },
  { command: "opencode", name: "OpenCode", runnable: true, args: ["run"], promptVia: "arg" },
  { command: "aider", name: "Aider", runnable: false },
  { command: "q", name: "Amazon Q CLI", runnable: false },
  { command: "copilot", name: "GitHub Copilot CLI", runnable: false },
  { command: "gh", name: "GitHub CLI (gh)", runnable: false },
  { command: "cursor-agent", name: "Cursor Agent", runnable: false },
  { command: "goose", name: "Goose", runnable: false },
];

/** AI-related VS Code extensions we surface as available "agents" too. */
const KNOWN_EXTENSIONS: { id: string; name: string }[] = [
  { id: "GitHub.copilot", name: "GitHub Copilot" },
  { id: "GitHub.copilot-chat", name: "GitHub Copilot Chat" },
  { id: "anthropic.claude-code", name: "Claude Code (extension)" },
  { id: "Continue.continue", name: "Continue" },
  { id: "saoudrizwan.claude-dev", name: "Cline" },
  { id: "RooVeterinaryInc.roo-cline", name: "Roo Code" },
  { id: "sourcegraph.cody-ai", name: "Cody" },
  { id: "Codeium.codeium", name: "Codeium" },
  { id: "AmazonWebServices.amazon-q-vscode", name: "Amazon Q" },
];

const cliSpecById = new Map<string, CliSpec>();

/** Detect installed agent CLIs (on PATH) and AI extensions. */
export async function detectCliAgents(): Promise<DetectedCli[]> {
  cliSpecById.clear();
  const results: DetectedCli[] = [];

  // Simple CLIs from the known list.
  await Promise.all(
    KNOWN_CLIS.map(async (spec) => {
      const path = await which(spec.command);
      if (!path) return;
      const id = `cli:${spec.command}`;
      cliSpecById.set(id, spec);
      results.push({ id, command: spec.command, name: spec.name, kind: "cli", path, runnable: spec.runnable });
    })
  );

  // Ollama: expose every locally pulled model as its own runnable provider.
  const ollamaPath = await which("ollama");
  if (ollamaPath) {
    const models = await listOllamaModels();
    if (models.length > 0) {
      for (const model of models) {
        const id = `cli:ollama:${model}`;
        cliSpecById.set(id, {
          command: "ollama",
          name: `Ollama: ${model}`,
          runnable: true,
          args: ["run", model],
          promptVia: "stdin",
        });
        results.push({ id, command: "ollama", name: `Ollama: ${model}`, kind: "cli", path: ollamaPath, runnable: true });
      }
    } else {
      results.push({
        id: "cli:ollama",
        command: "ollama",
        name: "Ollama (no models — run: ollama pull llama3.2)",
        kind: "cli",
        path: ollamaPath,
        runnable: false,
      });
    }
  }

  // AI-related VS Code extensions (info only; not one-shot runnable).
  for (const e of KNOWN_EXTENSIONS) {
    if (vscode.extensions.getExtension(e.id)) {
      results.push({ id: `ext:${e.id}`, command: e.id, name: e.name, kind: "extension", runnable: false });
    }
  }

  return results;
}

/** True if the given provider id refers to a runnable CLI. */
export function isRunnableCli(providerId: string): boolean {
  return !!cliSpecById.get(providerId)?.runnable;
}

/**
 * Run a one-shot prompt through a detected CLI, streaming stdout. Throws if the
 * CLI is not runnable or exits non-zero.
 */
export function runViaCli(
  providerId: string,
  prompt: string,
  cwd: string | undefined,
  onChunk: (text: string) => void,
  token: vscode.CancellationToken
): Promise<string> {
  const spec = cliSpecById.get(providerId);
  if (!spec || !spec.runnable) {
    return Promise.reject(new Error(`CLI '${providerId}' does not support one-shot execution.`));
  }

  const argv = [...(spec.args ?? [])];
  if (spec.promptVia === "arg") {
    argv.push(prompt);
  }

  return new Promise((resolve, reject) => {
    const child = spawn(spec.command, argv, { cwd, shell: process.platform === "win32" });
    let out = "";
    let err = "";

    const cancel = token.onCancellationRequested(() => child.kill());

    if (spec.promptVia === "stdin") {
      child.stdin.write(prompt);
      child.stdin.end();
    }
    child.stdout.on("data", (d) => {
      const text = d.toString();
      out += text;
      onChunk(text);
    });
    child.stderr.on("data", (d) => (err += d.toString()));
    child.on("error", (e) => {
      cancel.dispose();
      reject(e);
    });
    child.on("close", (code) => {
      cancel.dispose();
      if (code === 0) resolve(out);
      else reject(new Error(err.trim() || `${spec.command} exited with code ${code}`));
    });
  });
}

/** Parse `ollama list` into model names (first column, minus header). */
function listOllamaModels(): Promise<string[]> {
  return new Promise((resolve) => {
    exec("ollama list", { timeout: 8000 }, (error, stdout) => {
      if (error || !stdout) {
        resolve([]);
        return;
      }
      const lines = stdout.split(/\r?\n/).slice(1);
      const models = lines
        .map((l) => l.trim().split(/\s+/)[0])
        .filter((m) => m && m.includes(":"));
      resolve(models);
    });
  });
}

/** Resolve a command's absolute path, or undefined if not on PATH. */
function which(command: string): Promise<string | undefined> {
  const finder = process.platform === "win32" ? "where" : "which";
  return new Promise((resolve) => {
    exec(`${finder} ${command}`, { timeout: 4000 }, (error, stdout) => {
      if (error || !stdout.trim()) {
        resolve(undefined);
      } else {
        resolve(stdout.split(/\r?\n/)[0].trim());
      }
    });
  });
}
