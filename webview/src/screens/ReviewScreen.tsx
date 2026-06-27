import React from "react";
import type { Harness } from "../../../src/shared/types";

export function ReviewScreen({
  harness,
  onBack,
  onContinue,
}: {
  harness: Harness;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { meta, commands } = harness;
  return (
    <div className="review">
      <div className="review-head">
        <h1>Review</h1>
        <div className="actions">
          <button onClick={onBack}>← Back</button>
          <button className="primary" onClick={onContinue}>
            Review harness →
          </button>
        </div>
      </div>

      <section className="card">
        <h2>What we received</h2>
        <div className="grid2">
          <Field label="Type" value={meta.type} />
          <Field label="Name" value={meta.name} />
          <Field
            label="Technologies"
            value={meta.technologies.length ? meta.technologies.join(", ") : "—"}
          />
          <Field label="Commands" value={String(commands.length)} />
        </div>
        <Field label="Requirement" value={meta.requirement} />
      </section>

      <section className="card">
        <h2>Our plan</h2>
        <p>{meta.plan || "Lifecycle pipeline generated below."}</p>
        <ol className="plan-list">
          {commands.map((c) => (
            <li key={c.id}>
              <code>{c.name}</code> — {c.prompt}{" "}
              <span className="muted">
                ({c.agents.map((a) => a.name).join(", ") || "no agents"})
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      <div className="field-value">{value}</div>
    </div>
  );
}
