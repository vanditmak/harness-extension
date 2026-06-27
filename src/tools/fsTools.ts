import * as vscode from "vscode";

/**
 * Minimal, workspace-sandboxed file tools an agent is allowed to use.
 * All paths are resolved relative to the first workspace folder and rejected
 * if they escape it.
 */

function workspaceRoot(): vscode.Uri {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    throw new Error("No workspace folder is open.");
  }
  return folders[0].uri;
}

function resolveInsideWorkspace(relPath: string): vscode.Uri {
  const root = workspaceRoot();
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const target = vscode.Uri.joinPath(root, normalized);
  if (!target.path.startsWith(root.path)) {
    throw new Error(`Path escapes the workspace: ${relPath}`);
  }
  return target;
}

export async function readFile(relPath: string): Promise<string> {
  const uri = resolveInsideWorkspace(relPath);
  const bytes = await vscode.workspace.fs.readFile(uri);
  return Buffer.from(bytes).toString("utf8");
}

export async function writeFile(relPath: string, content: string): Promise<void> {
  const uri = resolveInsideWorkspace(relPath);
  const dir = vscode.Uri.joinPath(uri, "..");
  await vscode.workspace.fs.createDirectory(dir);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
}

export async function listFiles(relDir = "."): Promise<string[]> {
  const uri = resolveInsideWorkspace(relDir);
  const entries = await vscode.workspace.fs.readDirectory(uri);
  return entries.map(([name, kind]) =>
    kind === vscode.FileType.Directory ? `${name}/` : name
  );
}

export function hasWorkspace(): boolean {
  return !!vscode.workspace.workspaceFolders?.length;
}
