import React, { useState } from "react";
import { post } from "../vscodeApi";
import type { DetectedModel, DetectedCli, HarnessType } from "../../../src/shared/types";

type ProceedFn = (harnessType: HarnessType, requirement: string) => void;

const TYPES: { id: HarnessType; label: string; hint: string }[] = [
  { id: "greenfield", label: "Greenfield app", hint: "Build something new from scratch" },
  { id: "brownfield", label: "Brownfield change", hint: "Change an existing codebase" },
  { id: "assessment", label: "Assessment", hint: "Analyze / review a codebase" },
];

export function StartScreen({
  generating,
  error,
  models,
  clis,
  defaultProvider,
  onDefaultProviderChange,
  onProceed,
}: {
  generating: boolean;
  error: string | null;
  models: DetectedModel[];
  clis: DetectedCli[];
  defaultProvider: string;
  onDefaultProviderChange: (id: string) => void;
  onProceed: ProceedFn;
}) {
  const runnableClis = clis.filter((c) => c.runnable);
  const [type, setType] = useState<HarnessType>("greenfield");
  const [requirement, setRequirement] = useState("");

  const submit = () => {
    if (!requirement.trim() || generating) return;
    onProceed(type, requirement.trim());
  };

  return (
    <div className="start">
      <h1>What would you like to build?</h1>
      <p className="subtitle">
        Describe your software engineering requirement. Harness Studio will design a
        pipeline of commands and agents, using the AI models available in your VS Code.
      </p>

      <div className="type-row">
        {TYPES.map((t) => (
          <button
            key={t.id}
            className={`chip ${type === t.id ? "selected" : ""}`}
            title={t.hint}
            onClick={() => setType(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <textarea
        className="requirement"
        placeholder="Describe your software engineering requirement…"
        value={requirement}
        onChange={(e) => setRequirement(e.target.value)}
        rows={6}
      />

      <label className="labeled" style={{ maxWidth: 420, margin: "14px auto 0" }}>
        <span>Run all agents with</span>
        <select
          value={defaultProvider}
          onChange={(e) => onDefaultProviderChange(e.target.value)}
        >
          <option value="">Auto — first VS Code model (e.g. Copilot)</option>
          {models.length > 0 && (
            <optgroup label="VS Code models">
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.vendor})
                </option>
              ))}
            </optgroup>
          )}
          {runnableClis.length > 0 && (
            <optgroup label="Agent CLIs (local)">
              {runnableClis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>

      <div className="actions">
        <button className="primary" onClick={submit} disabled={generating || !requirement.trim()}>
          {generating ? "Generating…" : "Continue →"}
        </button>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="models-panel">
        <div className="models-head">
          <span>Detected AI models</span>
          <button className="link" onClick={() => post({ type: "requestModels" })}>
            Refresh
          </button>
        </div>
        {models.length === 0 ? (
          <div className="muted">
            No language models detected yet. Sign in to GitHub Copilot (or install a
            Language Model provider) and click Refresh.
          </div>
        ) : (
          <ul className="model-list">
            {models.map((m) => (
              <li key={m.id}>
                <span className="model-name">{m.name}</span>
                <span className="model-meta">
                  {m.vendor} · {m.family}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="models-panel">
        <div className="models-head">
          <span>Detected agent CLIs &amp; extensions</span>
        </div>
        {clis.length === 0 ? (
          <div className="muted">
            No agent CLIs found on your PATH (e.g. claude, gemini, codex, aider) and no
            AI extensions detected. Install one and click Refresh — you choose which to use.
          </div>
        ) : (
          <ul className="model-list">
            {clis.map((c) => (
              <li key={c.id}>
                <span className="model-name">
                  {c.name}{" "}
                  {c.kind === "cli" && !c.runnable && (
                    <span className="muted">(detect-only)</span>
                  )}
                </span>
                <span className="model-meta">
                  {c.kind === "cli" ? c.command : "extension"}
                  {c.runnable ? " · runnable" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
