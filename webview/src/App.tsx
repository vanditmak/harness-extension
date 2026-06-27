import React, { useEffect, useState, useCallback, useRef } from "react";
import { post, onHostMessage } from "./vscodeApi";
import type {
  DetectedModel,
  DetectedCli,
  Harness,
  AgentRunState,
  HarnessType,
} from "../../src/shared/types";
import type { FollowUp } from "../../src/shared/protocol";
import { StartScreen } from "./screens/StartScreen";
import { FollowupScreen } from "./screens/FollowupScreen";
import { ReviewScreen } from "./screens/ReviewScreen";
import { FlowScreen } from "./screens/FlowScreen";
import { RunScreen } from "./screens/RunScreen";

export type View = "start" | "followup" | "review" | "flow" | "run";

interface PendingRequest {
  harnessType: HarnessType;
  requirement: string;
}

export function App() {
  const [view, setView] = useState<View>("start");
  const [models, setModels] = useState<DetectedModel[]>([]);
  const [clis, setClis] = useState<DetectedCli[]>([]);
  const [harness, setHarness] = useState<Harness | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingRequest | null>(null);
  const [followups, setFollowups] = useState<FollowUp[]>([]);
  const [followupLoading, setFollowupLoading] = useState(false);
  const [runStates, setRunStates] = useState<AgentRunState[]>([]);
  const [running, setRunning] = useState(false);
  const [exportedPath, setExportedPath] = useState<string | null>(null);
  const [defaultProvider, setDefaultProviderState] = useState("");
  const defaultProviderRef = useRef("");

  const setDefaultProvider = useCallback((id: string) => {
    defaultProviderRef.current = id;
    setDefaultProviderState(id);
  }, []);

  useEffect(() => {
    const off = onHostMessage((msg) => {
      switch (msg.type) {
        case "models":
          setModels(msg.models);
          break;
        case "cliAgents":
          setClis(msg.clis);
          break;
        case "followups":
          setFollowups(msg.questions);
          setFollowupLoading(false);
          break;
        case "generating":
          setGenerating(true);
          setGenError(null);
          break;
        case "generated": {
          setGenerating(false);
          const provider = defaultProviderRef.current;
          const loaded = provider
            ? {
                ...msg.harness,
                commands: msg.harness.commands.map((c) => ({
                  ...c,
                  agents: c.agents.map((a) => ({ ...a, modelId: provider })),
                })),
              }
            : msg.harness;
          setHarness(loaded);
          setView("review");
          break;
        }
        case "generateError":
          setGenerating(false);
          setGenError(msg.message);
          break;
        case "runState":
          setRunStates(msg.states);
          break;
        case "runChunk":
          setRunStates((prev) =>
            prev.map((s) =>
              s.commandId === msg.commandId && s.agentName === msg.agentName
                ? { ...s, output: s.output + msg.chunk }
                : s
            )
          );
          break;
        case "runDone":
          setRunning(false);
          break;
        case "exported":
          setExportedPath(msg.path);
          break;
        case "error":
          setRunning(false);
          setGenError(msg.message);
          break;
      }
    });
    post({ type: "ready" });
    return off;
  }, []);

  const proceed = useCallback((harnessType: HarnessType, requirement: string) => {
    setPending({ harnessType, requirement });
    setFollowups([]);
    setFollowupLoading(true);
    setView("followup");
    post({ type: "requestFollowups", harnessType, requirement });
  }, []);

  const submitGenerate = useCallback(
    (answers: Record<string, string>) => {
      if (!pending) return;
      post({
        type: "generate",
        harnessType: pending.harnessType,
        requirement: pending.requirement,
        answers,
      });
    },
    [pending]
  );

  const updateHarness = useCallback((next: Harness) => {
    setHarness(next);
    post({ type: "updateHarness", harness: next });
  }, []);

  const startRun = useCallback(() => {
    if (!harness) return;
    setRunStates([]);
    setRunning(true);
    setView("run");
    post({ type: "run", harness });
  }, [harness]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">◆</span> Harness Studio
        </div>
        <nav className="nav">
          <button className={view === "start" ? "active" : ""} onClick={() => setView("start")}>
            New
          </button>
          <button
            className={view === "review" ? "active" : ""}
            disabled={!harness}
            onClick={() => setView("review")}
          >
            Review
          </button>
          <button
            className={view === "flow" ? "active" : ""}
            disabled={!harness}
            onClick={() => setView("flow")}
          >
            Commands
          </button>
          <button
            className={view === "run" ? "active" : ""}
            disabled={!harness}
            onClick={() => setView("run")}
          >
            Run
          </button>
        </nav>
      </header>

      <main className="content">
        {view === "start" && (
          <StartScreen
            generating={generating}
            error={genError}
            models={models}
            clis={clis}
            defaultProvider={defaultProvider}
            onDefaultProviderChange={setDefaultProvider}
            onProceed={proceed}
          />
        )}
        {view === "followup" && pending && (
          <FollowupScreen
            requirement={pending.requirement}
            questions={followups}
            loading={followupLoading}
            onBack={() => setView("start")}
            onSubmit={submitGenerate}
          />
        )}
        {view === "review" && harness && (
          <ReviewScreen
            harness={harness}
            onBack={() => setView("start")}
            onContinue={() => setView("flow")}
          />
        )}
        {view === "flow" && harness && (
          <FlowScreen
            harness={harness}
            models={models}
            clis={clis}
            onChange={updateHarness}
            onRun={startRun}
            onExport={() => post({ type: "export", harness })}
            exportedPath={exportedPath}
          />
        )}
        {view === "run" && harness && (
          <RunScreen
            harness={harness}
            states={runStates}
            running={running}
            onRerun={startRun}
            onCancel={() => post({ type: "cancelRun" })}
          />
        )}
      </main>
    </div>
  );
}
