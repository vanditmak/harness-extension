import * as vscode from "vscode";
import type { DetectedModel } from "../shared/types";

// Cache of the chat models discovered by the most recent successful detection.
// `vscode.lm.selectChatModels()` can intermittently return an empty array when
// called repeatedly (consent/timing races), so we keep the last good result and
// fall back to it instead of failing a run.
let cachedModels: vscode.LanguageModelChat[] = [];

/**
 * Detect the language models VS Code currently exposes via the Language Model
 * API. This is the heart of "auto-detect which AI is available": with no
 * selector we get every model the user has access to (Copilot families,
 * Claude, etc.). Must run from a user-initiated action so the consent prompt
 * can appear.
 */
export async function detectModels(): Promise<DetectedModel[]> {
  const models = await selectModelsResilient();
  return models.map((m) => ({
    id: m.id,
    vendor: m.vendor,
    family: m.family,
    name: m.name,
    maxInputTokens: m.maxInputTokens,
  }));
}

/** Resolve a concrete LanguageModelChat by id, or fall back to the first available. */
export async function resolveModel(
  modelId: string | undefined
): Promise<vscode.LanguageModelChat | undefined> {
  const models = await selectModelsResilient();
  if (models.length === 0) {
    return undefined;
  }
  if (modelId) {
    const found = models.find((m) => m.id === modelId);
    if (found) {
      return found;
    }
  }
  return models[0];
}

/**
 * Query the LM API and, if it returns nothing (a known intermittent behaviour),
 * fall back to the last successful detection. Tries a couple of selectors so a
 * provider that only answers to an explicit vendor still resolves.
 */
async function selectModelsResilient(): Promise<vscode.LanguageModelChat[]> {
  const selectors: (vscode.LanguageModelChatSelector | undefined)[] = [
    undefined,
    { vendor: "copilot" },
  ];

  for (const selector of selectors) {
    try {
      const models = selector
        ? await vscode.lm.selectChatModels(selector)
        : await vscode.lm.selectChatModels();
      if (models.length > 0) {
        cachedModels = [...models];
        return cachedModels;
      }
    } catch (err) {
      console.error("[harness] selectChatModels failed", err);
    }
  }

  if (cachedModels.length > 0) {
    console.warn("[harness] LM API returned no models; using cached detection.");
  }
  return cachedModels;
}
