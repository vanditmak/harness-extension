import * as vscode from "vscode";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Send a chat request to a resolved model and stream the text back.
 * The Language Model API has no system-message concept, so callers should
 * fold any system/role/skill instructions into the first user turn.
 */
export async function streamChat(
  model: vscode.LanguageModelChat,
  turns: ChatTurn[],
  onChunk: (text: string) => void,
  token?: vscode.CancellationToken
): Promise<string> {
  const messages = turns.map((t) =>
    t.role === "assistant"
      ? vscode.LanguageModelChatMessage.Assistant(t.content)
      : vscode.LanguageModelChatMessage.User(t.content)
  );

  const response = await model.sendRequest(
    messages,
    {},
    token ?? new vscode.CancellationTokenSource().token
  );

  let full = "";
  for await (const fragment of response.text) {
    full += fragment;
    onChunk(fragment);
  }
  return full;
}

/** Convenience: collect the full response without per-chunk handling. */
export async function completeChat(
  model: vscode.LanguageModelChat,
  turns: ChatTurn[],
  token?: vscode.CancellationToken
): Promise<string> {
  return streamChat(model, turns, () => {}, token);
}
