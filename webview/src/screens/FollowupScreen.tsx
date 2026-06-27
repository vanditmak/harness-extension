import React, { useState } from "react";
import type { FollowUp } from "../../../src/shared/protocol";

export function FollowupScreen({
  requirement,
  questions,
  loading,
  onBack,
  onSubmit,
}: {
  requirement: string;
  questions: FollowUp[];
  loading: boolean;
  onBack: () => void;
  onSubmit: (answers: Record<string, string>) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const set = (q: string, v: string) => setAnswers((a) => ({ ...a, [q]: v }));

  return (
    <div className="start">
      <h1>A few follow-ups</h1>
      <p className="subtitle">
        Answer what you can — these refine the plan. You can skip any of them.
      </p>

      <div className="card">
        <div className="field-label">Your requirement</div>
        <div>{requirement}</div>
      </div>

      {loading ? (
        <p className="muted">Thinking of good questions…</p>
      ) : (
        <div className="followups">
          {questions.map((q, i) => (
            <label key={i} className="labeled" style={{ marginBottom: 12 }}>
              <span>{q.question}</span>
              <input
                placeholder={q.placeholder ?? "Your answer…"}
                value={answers[q.question] ?? ""}
                onChange={(e) => set(q.question, e.target.value)}
              />
            </label>
          ))}
        </div>
      )}

      <div className="actions" style={{ justifyContent: "center", marginTop: 12 }}>
        <button onClick={onBack}>← Back</button>
        <button onClick={() => onSubmit({})} disabled={loading}>
          Skip
        </button>
        <button className="primary" onClick={() => onSubmit(answers)} disabled={loading}>
          Generate harness
        </button>
      </div>
    </div>
  );
}
