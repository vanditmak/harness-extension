import React from "react";
import type { Harness, AgentRunState } from "../../../src/shared/types";

const STATUS_ICON: Record<string, string> = {
  pending: "○",
  running: "◐",
  done: "●",
  error: "✕",
};

export function RunScreen({
  harness,
  states,
  running,
  onRerun,
  onCancel,
}: {
  harness: Harness;
  states: AgentRunState[];
  running: boolean;
  onRerun: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="run">
      <div className="run-head">
        <h1>Run</h1>
        <div className="actions">
          {running ? (
            <button onClick={onCancel}>Cancel</button>
          ) : (
            <button className="primary" onClick={onRerun}>
              Run again ▶
            </button>
          )}
        </div>
      </div>

      {states.length === 0 && !running && (
        <p className="muted">No run yet. Press “Run again”.</p>
      )}

      <div className="run-stream">
        {harness.commands.map((c) => {
          const cmdStates = states.filter((s) => s.commandId === c.id);
          if (cmdStates.length === 0) return null;
          return (
            <div key={c.id} className="run-command">
              <div className="run-command-name">{c.name}</div>
              {cmdStates.map((s) => (
                <div key={s.agentName} className={`run-agent ${s.status}`}>
                  <div className="run-agent-head">
                    <span className="run-status">{STATUS_ICON[s.status]}</span>
                    <span className="run-agent-name">{s.agentName}</span>
                    <span className="run-agent-status">{s.status}</span>
                  </div>
                  {s.output && <pre className="run-output">{s.output}</pre>}
                  {s.error && <div className="error">{s.error}</div>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
