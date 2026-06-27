import React, { useState } from "react";
import type {
  Harness,
  Command,
  Agent,
  DetectedModel,
  DetectedCli,
} from "../../../src/shared/types";
import { AgentModal } from "../components/AgentModal";

let idCounter = 0;
const newId = (prefix: string) => `${prefix}-${Date.now()}-${idCounter++}`;

export function FlowScreen({
  harness,
  models,
  clis,
  onChange,
  onRun,
  onExport,
  exportedPath,
}: {
  harness: Harness;
  models: DetectedModel[];
  clis: DetectedCli[];
  onChange: (h: Harness) => void;
  onRun: () => void;
  onExport: () => void;
  exportedPath: string | null;
}) {
  const [selectedId, setSelectedId] = useState(harness.commands[0]?.id ?? "");
  const [preview, setPreview] = useState(false);
  const [editingAgent, setEditingAgent] = useState<{ agent: Agent; index: number } | null>(null);

  const selected = harness.commands.find((c) => c.id === selectedId) ?? harness.commands[0];

  const updateCommand = (id: string, patch: Partial<Command>) => {
    onChange({
      ...harness,
      commands: harness.commands.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const addCommand = () => {
    const id = newId("command");
    const cmd: Command = {
      id,
      name: "/new-command",
      prompt: "Describe what this command does.",
      agents: [],
    };
    onChange({ ...harness, commands: [...harness.commands, cmd] });
    setSelectedId(id);
  };

  const removeCommand = (id: string) => {
    const next = harness.commands.filter((c) => c.id !== id);
    onChange({ ...harness, commands: next });
    if (selectedId === id) setSelectedId(next[0]?.id ?? "");
  };

  const saveAgent = (agent: Agent, index: number) => {
    if (!selected) return;
    const agents = [...selected.agents];
    if (index === -1) agents.push(agent);
    else agents[index] = agent;
    updateCommand(selected.id, { agents });
    setEditingAgent(null);
  };

  const removeAgent = (index: number) => {
    if (!selected) return;
    updateCommand(selected.id, {
      agents: selected.agents.filter((_, i) => i !== index),
    });
  };

  const blankAgent = (): Agent => ({
    name: "New Agent",
    role: "",
    modelId: models[0]?.id ?? "",
    skills: [],
    hooks: { pre: [], post: [] },
    tools: ["read", "write"],
    mcpServers: [],
  });

  return (
    <div className="flow">
      <aside className="cmd-list">
        <div className="cmd-list-head">Logical flow of commands</div>
        {harness.commands.map((c) => (
          <button
            key={c.id}
            className={`cmd-item ${c.id === selected?.id ? "active" : ""}`}
            onClick={() => setSelectedId(c.id)}
          >
            <span className="cmd-name">{c.name}</span>
            <span className="cmd-sub">{c.agents.length} agent(s)</span>
          </button>
        ))}
        <button className="add-cmd" onClick={addCommand}>
          + Add command
        </button>
      </aside>

      {selected ? (
        <section className="cmd-detail">
          <div className="cmd-detail-head">
            <input
              className="cmd-title"
              value={selected.name}
              onChange={(e) => updateCommand(selected.id, { name: e.target.value })}
            />
            <div className="actions">
              <button onClick={() => removeCommand(selected.id)}>Remove</button>
            </div>
          </div>

          <div className="tabs">
            <button className={!preview ? "active" : ""} onClick={() => setPreview(false)}>
              Write
            </button>
            <button className={preview ? "active" : ""} onClick={() => setPreview(true)}>
              Preview
            </button>
          </div>

          {preview ? (
            <pre className="md-preview">{selected.prompt}</pre>
          ) : (
            <textarea
              className="cmd-md"
              value={selected.prompt}
              onChange={(e) => updateCommand(selected.id, { prompt: e.target.value })}
              rows={6}
            />
          )}

          <div className="agents-head">Agents run by this command</div>
          <div className="agent-cards">
            {selected.agents.map((a, i) => (
              <div key={i} className="agent-card">
                <div className="agent-card-main">
                  <div className="agent-name">{a.name}</div>
                  <div className="agent-role">{a.role}</div>
                  <div className="agent-meta">
                    {providerName(models, clis, a.modelId)} · {a.skills.length} skills ·{" "}
                    {a.tools.join("/") || "no tools"}
                  </div>
                </div>
                <div className="agent-card-actions">
                  <button onClick={() => setEditingAgent({ agent: a, index: i })}>Edit</button>
                  <button onClick={() => removeAgent(i)}>✕</button>
                </div>
              </div>
            ))}
            <button
              className="add-agent"
              onClick={() => setEditingAgent({ agent: blankAgent(), index: -1 })}
            >
              + Add agent
            </button>
          </div>
        </section>
      ) : (
        <section className="cmd-detail empty">
          <p>No commands yet. Add one to get started.</p>
        </section>
      )}

      <div className="flow-footer">
        {exportedPath && <span className="muted">Exported → {exportedPath}</span>}
        <button onClick={onExport}>Export .harness</button>
        <button className="primary" onClick={onRun}>
          Run harness ▶
        </button>
      </div>

      {editingAgent && (
        <AgentModal
          agent={editingAgent.agent}
          models={models}
          clis={clis}
          commandName={selected?.name ?? ""}
          onCancel={() => setEditingAgent(null)}
          onSave={(a) => saveAgent(a, editingAgent.index)}
        />
      )}
    </div>
  );
}

function providerName(
  models: DetectedModel[],
  clis: DetectedCli[],
  id: string
): string {
  if (!id) return "auto model";
  return (
    models.find((m) => m.id === id)?.name ??
    clis.find((c) => c.id === id)?.name ??
    id
  );
}
