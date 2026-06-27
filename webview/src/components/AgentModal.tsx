import React, { useState } from "react";
import type { Agent, DetectedModel, DetectedCli, Skill } from "../../../src/shared/types";

const ALL_TOOLS = ["read", "write", "list"];

export function AgentModal({
  agent,
  models,
  clis,
  commandName,
  onCancel,
  onSave,
}: {
  agent: Agent;
  models: DetectedModel[];
  clis: DetectedCli[];
  commandName: string;
  onCancel: () => void;
  onSave: (a: Agent) => void;
}) {
  const [draft, setDraft] = useState<Agent>(agent);
  const [editingSkill, setEditingSkill] = useState<number | null>(null);

  const patch = (p: Partial<Agent>) => setDraft((d) => ({ ...d, ...p }));

  const toggleTool = (tool: string) => {
    patch({
      tools: draft.tools.includes(tool)
        ? draft.tools.filter((t) => t !== tool)
        : [...draft.tools, tool],
    });
  };

  const addSkill = () => {
    const skill: Skill = { name: "New skill", markdown: "# New skill\nWrite the instructions…" };
    patch({ skills: [...draft.skills, skill] });
    setEditingSkill(draft.skills.length);
  };

  const updateSkill = (i: number, p: Partial<Skill>) => {
    patch({ skills: draft.skills.map((s, idx) => (idx === i ? { ...s, ...p } : s)) });
  };

  const removeSkill = (i: number) => {
    patch({ skills: draft.skills.filter((_, idx) => idx !== i) });
    if (editingSkill === i) setEditingSkill(null);
  };

  const addChip = (field: "mcpServers", value: string) => {
    const v = value.trim();
    if (v && !draft[field].includes(v)) patch({ [field]: [...draft[field], v] } as Partial<Agent>);
  };

  const addHook = (kind: "pre" | "post", value: string) => {
    const v = value.trim();
    if (!v) return;
    patch({ hooks: { ...draft.hooks, [kind]: [...draft.hooks[kind], v] } });
  };

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>{draft.name || "Agent"}</h2>
            <div className="muted">Command {commandName}</div>
          </div>
          <button className="icon" onClick={onCancel}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="grid3">
            <Labeled label="Agent name">
              <input value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
            </Labeled>
            <Labeled label="Role">
              <input value={draft.role} onChange={(e) => patch({ role: e.target.value })} />
            </Labeled>
            <Labeled label="Model / agent">
              <select value={draft.modelId} onChange={(e) => patch({ modelId: e.target.value })}>
                <option value="">(auto — first available)</option>
                {models.length > 0 && (
                  <optgroup label="VS Code models">
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.vendor})
                      </option>
                    ))}
                  </optgroup>
                )}
                {clis.length > 0 && (
                  <optgroup label="Agent CLIs / extensions">
                    {clis.map((c) => (
                      <option key={c.id} value={c.id} disabled={!c.runnable}>
                        {c.name}
                        {c.kind === "cli" ? ` (${c.command})` : " (extension)"}
                        {c.runnable ? "" : " — detect-only"}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </Labeled>
          </div>

          <section>
            <div className="section-title">Skills (SKILL.md)</div>
            {draft.skills.map((s, i) => (
              <div key={i} className="skill-row">
                <input
                  className="skill-name"
                  value={s.name}
                  onChange={(e) => updateSkill(i, { name: e.target.value })}
                />
                <button onClick={() => setEditingSkill(editingSkill === i ? null : i)}>
                  {editingSkill === i ? "Close" : "Edit markdown"}
                </button>
                <button className="icon" onClick={() => removeSkill(i)}>
                  ✕
                </button>
                {editingSkill === i && (
                  <textarea
                    className="skill-md"
                    value={s.markdown}
                    onChange={(e) => updateSkill(i, { markdown: e.target.value })}
                    rows={6}
                  />
                )}
              </div>
            ))}
            <button className="add-skill" onClick={addSkill}>
              + Add a skill
            </button>
          </section>

          <section>
            <div className="section-title">Hooks (pre / post tool-use)</div>
            <div className="grid2">
              <ChipInput
                label="Pre"
                values={draft.hooks.pre}
                onAdd={(v) => addHook("pre", v)}
                onRemove={(v) =>
                  patch({ hooks: { ...draft.hooks, pre: draft.hooks.pre.filter((x) => x !== v) } })
                }
              />
              <ChipInput
                label="Post"
                values={draft.hooks.post}
                onAdd={(v) => addHook("post", v)}
                onRemove={(v) =>
                  patch({ hooks: { ...draft.hooks, post: draft.hooks.post.filter((x) => x !== v) } })
                }
              />
            </div>
          </section>

          <section>
            <div className="section-title">Tools allowed</div>
            <div className="chip-row">
              {ALL_TOOLS.map((t) => (
                <button
                  key={t}
                  className={`chip ${draft.tools.includes(t) ? "selected" : ""}`}
                  onClick={() => toggleTool(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="section-title">MCP servers (metadata)</div>
            <ChipInput
              label=""
              values={draft.mcpServers}
              onAdd={(v) => addChip("mcpServers", v)}
              onRemove={(v) => patch({ mcpServers: draft.mcpServers.filter((x) => x !== v) })}
            />
          </section>
        </div>

        <div className="modal-foot">
          <button onClick={onCancel}>Cancel</button>
          <button className="primary" onClick={() => onSave(draft)}>
            Save agent
          </button>
        </div>
      </div>
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="labeled">
      <span>{label}</span>
      {children}
    </label>
  );
}

function ChipInput({
  label,
  values,
  onAdd,
  onRemove,
}: {
  label: string;
  values: string[];
  onAdd: (v: string) => void;
  onRemove: (v: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <div className="chip-input">
      {label && <div className="chip-input-label">{label}</div>}
      <div className="chip-row">
        {values.map((v) => (
          <span key={v} className="chip selected">
            {v}
            <button className="chip-x" onClick={() => onRemove(v)}>
              ✕
            </button>
          </span>
        ))}
      </div>
      <input
        value={text}
        placeholder="Type and press Enter…"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            onAdd(text);
            setText("");
          }
        }}
      />
    </div>
  );
}
