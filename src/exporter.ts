import * as vscode from "vscode";
import type { Harness, Agent } from "./shared/types";

/**
 * Write the harness to a portable `.harness/` folder in the workspace:
 *   .harness/harness.json
 *   .harness/commands/<name>.md
 *   .harness/agents/<name>.md
 *   .harness/skills/<agent>/<skill>/SKILL.md
 * Returns the absolute path of the `.harness` folder.
 */
export async function exportHarness(harness: Harness): Promise<string> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    throw new Error("Open a folder in VS Code before exporting.");
  }
  const root = vscode.Uri.joinPath(folders[0].uri, ".harness");

  await ensureDir(root);
  await writeText(
    vscode.Uri.joinPath(root, "harness.json"),
    JSON.stringify(harness, null, 2)
  );

  const commandsDir = vscode.Uri.joinPath(root, "commands");
  const agentsDir = vscode.Uri.joinPath(root, "agents");
  const skillsDir = vscode.Uri.joinPath(root, "skills");
  await ensureDir(commandsDir);
  await ensureDir(agentsDir);
  await ensureDir(skillsDir);

  const seenAgents = new Set<string>();

  for (const command of harness.commands) {
    const file = slug(command.name) + ".md";
    const body = `# ${command.name}\n\n${command.prompt}\n\n## Agents\n${command.agents
      .map((a) => `- ${a.name} (${a.role})`)
      .join("\n")}\n`;
    await writeText(vscode.Uri.joinPath(commandsDir, file), body);

    for (const agent of command.agents) {
      if (!seenAgents.has(agent.name)) {
        seenAgents.add(agent.name);
        await writeText(
          vscode.Uri.joinPath(agentsDir, slug(agent.name) + ".md"),
          renderAgent(agent)
        );
        for (const skill of agent.skills) {
          const skillDir = vscode.Uri.joinPath(
            skillsDir,
            slug(agent.name),
            slug(skill.name)
          );
          await ensureDir(skillDir);
          await writeText(
            vscode.Uri.joinPath(skillDir, "SKILL.md"),
            skill.markdown || `# ${skill.name}\n`
          );
        }
      }
    }
  }

  return root.fsPath;
}

function renderAgent(agent: Agent): string {
  return `# ${agent.name}

**Role:** ${agent.role}
**Model:** ${agent.modelId || "(auto)"}
**Tools:** ${agent.tools.join(", ") || "(none)"}
**MCP servers:** ${agent.mcpServers.join(", ") || "(none)"}

## Skills
${agent.skills.map((s) => `- ${s.name}`).join("\n") || "(none)"}

## Hooks
- Pre: ${agent.hooks.pre.join(", ") || "(none)"}
- Post: ${agent.hooks.post.join(", ") || "(none)"}
`;
}

function slug(name: string): string {
  return name
    .replace(/^\//, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

async function ensureDir(uri: vscode.Uri): Promise<void> {
  await vscode.workspace.fs.createDirectory(uri);
}

async function writeText(uri: vscode.Uri, content: string): Promise<void> {
  await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
}
