// Typed message protocol between the webview (UI) and the extension host.
import type {
  DetectedModel,
  DetectedCli,
  Harness,
  HarnessType,
  AgentRunState,
} from "./types";

export interface FollowUp {
  question: string;
  placeholder?: string;
}

/** Messages sent FROM the webview TO the extension host. */
export type WebviewToHost =
  | { type: "ready" }
  | { type: "requestModels" }
  | { type: "requestFollowups"; harnessType: HarnessType; requirement: string }
  | {
      type: "generate";
      harnessType: HarnessType;
      requirement: string;
      answers?: Record<string, string>;
    }
  | { type: "updateHarness"; harness: Harness }
  | { type: "run"; harness: Harness }
  | { type: "cancelRun" }
  | { type: "export"; harness: Harness }
  | { type: "info"; message: string };

/** Messages sent FROM the extension host TO the webview. */
export type HostToWebview =
  | { type: "models"; models: DetectedModel[] }
  | { type: "cliAgents"; clis: DetectedCli[] }
  | { type: "followups"; questions: FollowUp[] }
  | { type: "generating" }
  | { type: "generated"; harness: Harness }
  | { type: "generateError"; message: string }
  | { type: "runState"; states: AgentRunState[] }
  | { type: "runChunk"; commandId: string; agentName: string; chunk: string }
  | { type: "runDone" }
  | { type: "exported"; path: string }
  | { type: "error"; message: string };
