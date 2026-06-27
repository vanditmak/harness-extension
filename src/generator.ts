import * as vscode from "vscode";
import { completeChat } from "./ai/chat";
import { resolveModel } from "./ai/models";
import type { Harness, HarnessType, Agent, Command } from "./shared/types";
import type { FollowUp } from "./shared/protocol";

interface GenerateInput {
  harnessType: HarnessType;
  requirement: string;
  answers?: Record<string, string>;
  modelId?: string;
}

/**
 * Turn a free-text requirement into a structured Harness using a detected
 * language model. Falls back to a sensible default template if no model is
 * available or the model output cannot be parsed.
 */
export async function generateHarness(input: GenerateInput): Promise<Harness> {
  const model = await resolveModel(input.modelId);
  if (!model) {
    return defaultHarness(input);
  }

  const prompt = buildPrompt(input);
  let raw = "";
  try {
    raw = await completeChat(model, [{ role: "user", content: prompt }]);
  } catch (err) {
    console.error("[harness] generate failed", err);
    return defaultHarness(input);
  }

  const parsed = extractJson(raw);
  if (!parsed) {
    return defaultHarness(input);
  }
  return normalize(parsed, input);
}

/**
 * Ask the model for a few clarifying questions before generating the harness,
 * mirroring the reference product's "I'll ask a few follow-ups" step. Falls
 * back to sensible per-type questions if no model is available.
 */
export async function generateFollowups(
  harnessType: HarnessType,
  requirement: string
): Promise<FollowUp[]> {
  const model = await resolveModel(undefined);
  if (model) {
    const prompt = `A user wants help with this ${harnessType} software request:
"${requirement}"

List 2-4 short clarifying questions whose answers would materially change the
delivery plan (scope, stack, constraints, integrations, deployment). Return ONLY
a JSON array of strings, e.g. ["Question one?", "Question two?"]. No prose.`;
    try {
      const raw = await completeChat(model, [{ role: "user", content: prompt }]);
      const questions = extractStringArray(raw);
      if (questions.length) {
        return questions.slice(0, 4).map((q) => ({ question: q }));
      }
    } catch (err) {
      console.error("[harness] generateFollowups failed", err);
    }
  }
  return defaultFollowups(harnessType);
}

function defaultFollowups(harnessType: HarnessType): FollowUp[] {
  const common: FollowUp[] = [
    { question: "Which languages / frameworks should be used?", placeholder: "e.g. React, FastAPI, MySQL" },
    { question: "Any key constraints or integrations?", placeholder: "e.g. Stripe payments, AWS, JWT auth" },
  ];
  if (harnessType === "assessment") {
    return [
      { question: "What is the goal of the assessment?", placeholder: "e.g. security, performance, tech-debt" },
      { question: "Which areas of the codebase matter most?", placeholder: "e.g. auth, payments, API" },
    ];
  }
  if (harnessType === "brownfield") {
    return [
      { question: "What change are you making to the existing codebase?", placeholder: "describe the change" },
      ...common,
    ];
  }
  return [
    { question: "Who are the users and what are the core features?", placeholder: "roles + must-have features" },
    ...common,
  ];
}

function extractStringArray(raw: string): string[] {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf("[");
  const end = candidate.lastIndexOf("]");
  if (start === -1 || end <= start) {
    return [];
  }
  try {
    const arr = JSON.parse(candidate.slice(start, end + 1));
    return Array.isArray(arr) ? arr.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function buildPrompt(input: GenerateInput): string {
  const answers = input.answers
    ? Object.entries(input.answers)
        .map(([q, a]) => `- ${q}: ${a}`)
        .join("\n")
    : "(none)";

  return `You are a software delivery planner. Design an agent "harness": a pipeline of
slash-commands, each running one or more agents, to deliver the request below.

REQUEST TYPE: ${input.harnessType}
REQUIREMENT: ${input.requirement}
CLARIFICATIONS:
${answers}

Return ONLY a JSON object (no prose, no markdown fences) matching this TypeScript type:

interface Harness {
  meta: { name: string; type: "${input.harnessType}"; requirement: string;
          technologies: string[]; plan: string };
  commands: Array<{
    id: string;            // kebab-case unique
    name: string;          // slash command e.g. "/requirements-captured"
    prompt: string;        // 1-3 sentence command.md body
    agents: Array<{
      name: string;        // e.g. "Product Owner"
      role: string;        // e.g. "Requirements & Ticketing"
      modelId: string;     // leave "" — filled later
      skills: Array<{ name: string; markdown: string }>; // SKILL.md, 2-5 lines each
      hooks: { pre: string[]; post: string[] };
      tools: string[];     // subset of ["read","write","list"]
      mcpServers: string[];// e.g. ["jira","confluence"] or []
    }>;
  }>;
}

Produce 5-9 commands covering the full lifecycle (requirements, design, build, test,
review, delivery). Keep agent skills concrete and short. Output JSON only.`;
}

/** Pull the first balanced JSON object out of a model response. */
function extractJson(raw: string): any | undefined {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf("{");
  if (start === -1) {
    return undefined;
  }
  let depth = 0;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, i + 1));
        } catch {
          return undefined;
        }
      }
    }
  }
  return undefined;
}

/** Coerce loosely-typed model JSON into a valid Harness. */
function normalize(obj: any, input: GenerateInput): Harness {
  const commands: Command[] = Array.isArray(obj?.commands)
    ? obj.commands.map((c: any, ci: number): Command => ({
        id: String(c?.id ?? `command-${ci + 1}`),
        name: String(c?.name ?? `/command-${ci + 1}`),
        prompt: String(c?.prompt ?? ""),
        agents: Array.isArray(c?.agents)
          ? c.agents.map((a: any): Agent => normalizeAgent(a))
          : [],
      }))
    : [];

  return {
    meta: {
      name: String(obj?.meta?.name ?? deriveName(input.requirement)),
      type: input.harnessType,
      requirement: input.requirement,
      technologies: toStringArray(obj?.meta?.technologies),
      plan: String(obj?.meta?.plan ?? ""),
    },
    commands: commands.length ? commands : defaultHarness(input).commands,
  };
}

function normalizeAgent(a: any): Agent {
  return {
    name: String(a?.name ?? "Agent"),
    role: String(a?.role ?? ""),
    modelId: String(a?.modelId ?? ""),
    skills: Array.isArray(a?.skills)
      ? a.skills.map((s: any) => ({
          name: String(s?.name ?? "Skill"),
          markdown: String(s?.markdown ?? ""),
        }))
      : [],
    hooks: {
      pre: toStringArray(a?.hooks?.pre),
      post: toStringArray(a?.hooks?.post),
    },
    tools: toStringArray(a?.tools),
    mcpServers: toStringArray(a?.mcpServers),
  };
}

function toStringArray(v: any): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)) : [];
}

function deriveName(requirement: string): string {
  const words = requirement.trim().split(/\s+/).slice(0, 5).join(" ");
  return words || "New Harness";
}

/** A reasonable lifecycle template mirroring the reference product. */
export function defaultHarness(input: GenerateInput): Harness {
  const po: Agent = {
    name: "Product Owner",
    role: "Requirements & Ticketing",
    modelId: "",
    skills: [
      { name: "User story writing", markdown: "# User story writing\nWrite clear user stories with personas and value." },
      { name: "Acceptance criteria", markdown: "# Acceptance criteria\nDefine testable Given/When/Then criteria." },
      { name: "Backlog grooming", markdown: "# Backlog grooming\nPrioritize and split work into sized tickets." },
    ],
    hooks: { pre: [], post: [] },
    tools: ["read", "write"],
    mcpServers: ["jira", "confluence"],
  };
  const mk = (
    id: string,
    name: string,
    prompt: string,
    agent: Agent
  ): Command => ({ id, name, prompt, agents: [agent] });

  const dev: Agent = {
    name: "Developer",
    role: "Implementation",
    modelId: "",
    skills: [{ name: "Coding standards", markdown: "# Coding standards\nFollow project conventions; write small, tested units." }],
    hooks: { pre: [], post: [] },
    tools: ["read", "write", "list"],
    mcpServers: [],
  };
  const qa: Agent = {
    name: "QA Engineer",
    role: "Testing",
    modelId: "",
    skills: [{ name: "Test planning", markdown: "# Test planning\nCover happy path and edge cases." }],
    hooks: { pre: [], post: [] },
    tools: ["read", "write"],
    mcpServers: [],
  };

  return {
    meta: {
      name: deriveName(input.requirement),
      type: input.harnessType,
      requirement: input.requirement,
      technologies: [],
      plan: "Auto-generated lifecycle pipeline. Edit each command and agent as needed.",
    },
    commands: [
      mk("requirements-captured", "/requirements-captured", "Document the requirements.", po),
      mk("generate-tickets", "/generate-tickets", "Break requirements into tickets.", { ...po, name: "Product Owner" }),
      mk("ui-ux-design", "/ui-ux-design", "Produce UI/UX design notes.", { ...dev, name: "Designer", role: "UI/UX" }),
      mk("development", "/development", "Implement the tickets.", dev),
      mk("unit-testing", "/unit-testing", "Write and run unit tests.", qa),
      mk("code-review", "/code-review", "Review the code for issues.", { ...dev, name: "Reviewer", role: "Code Review" }),
      mk("qa-testing", "/qa-testing-test-environment", "Run QA in a test environment.", qa),
      mk("deliver", "/deliver", "Package and deliver the result.", { ...dev, name: "Release Engineer", role: "Delivery" }),
    ],
  };
}
