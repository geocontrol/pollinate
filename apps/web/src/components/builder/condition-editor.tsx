"use client";

import {
  isComparison,
  operatorsForType,
  type Comparison,
  type ComparisonOp,
  type Condition,
  type Question,
} from "@pollinate/engine";
import { opLabels, questionSummary, type QuestionRef } from "./model";

/**
 * Edits a one-level condition: "all" or "any" of a list of comparisons.
 * Deeper nesting (possible in imported JSON) is shown read-only.
 */
export function ConditionEditor({
  value,
  available,
  onChange,
  emptyLabel,
}: {
  value: Condition;
  available: QuestionRef[];
  onChange: (next: Condition | undefined) => void;
  emptyLabel?: string;
}) {
  const flat = toFlat(value);
  if (!flat) {
    return (
      <div className="flex items-center justify-between rounded-md bg-stone-100 px-3 py-2 text-sm text-stone-600">
        <span>Advanced condition (edit as JSON)</span>
        <button type="button" className="btn-danger" onClick={() => onChange(undefined)}>
          Remove
        </button>
      </div>
    );
  }

  const update = (mode: "all" | "any", items: Comparison[]) =>
    onChange(items.length === 0 ? undefined : mode === "all" ? { all: items } : { any: items });

  if (available.length === 0) {
    return (
      <p className="text-sm text-amber-700">
        {emptyLabel ?? "There are no earlier questions to base a condition on."}{" "}
        <button type="button" className="underline" onClick={() => onChange(undefined)}>
          Remove condition
        </button>
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {flat.items.length > 1 && (
        <label className="flex items-center gap-2 text-sm text-stone-600">
          Match
          <select
            className="input w-auto py-1"
            value={flat.mode}
            onChange={(e) => update(e.target.value as "all" | "any", flat.items)}
          >
            <option value="all">all of</option>
            <option value="any">any of</option>
          </select>
          these:
        </label>
      )}
      {flat.items.map((cmp, i) => (
        <ComparisonRow
          key={i}
          cmp={cmp}
          available={available}
          onChange={(next) => update(flat.mode, flat.items.map((c, j) => (j === i ? next : c)))}
          onRemove={() => update(flat.mode, flat.items.filter((_, j) => j !== i))}
        />
      ))}
      <button
        type="button"
        className="text-sm font-medium text-honey-700 hover:underline"
        onClick={() => update(flat.mode, [...flat.items, defaultComparison(available.at(-1)!.question)])}
      >
        + Add another condition
      </button>
    </div>
  );
}

function ComparisonRow({
  cmp,
  available,
  onChange,
  onRemove,
}: {
  cmp: Comparison;
  available: QuestionRef[];
  onChange: (next: Comparison) => void;
  onRemove: () => void;
}) {
  const ref = available.find((r) => r.question.id === cmp.question);
  const ops = ref ? operatorsForType[ref.question.type] : [];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Question"
        className="input w-auto max-w-xs py-1"
        value={ref ? cmp.question : ""}
        onChange={(e) => {
          const q = available.find((r) => r.question.id === e.target.value)?.question;
          if (q) onChange(defaultComparison(q));
        }}
      >
        {!ref && <option value="">Missing question — choose another</option>}
        {available.map((r) => (
          <option key={r.question.id} value={r.question.id}>
            {questionSummary(r, 40)}
          </option>
        ))}
      </select>
      {ref && (
        <>
          <select
            aria-label="Operator"
            className="input w-auto py-1"
            value={cmp.op}
            onChange={(e) => onChange(withOp(cmp, e.target.value as ComparisonOp, ref.question))}
          >
            {ops.map((op) => (
              <option key={op} value={op}>
                {opLabels[op]}
              </option>
            ))}
          </select>
          <ValueInput cmp={cmp} question={ref.question} onChange={onChange} />
        </>
      )}
      <button type="button" aria-label="Remove condition" className="btn-danger" onClick={onRemove}>
        ✕
      </button>
    </div>
  );
}

function ValueInput({
  cmp,
  question,
  onChange,
}: {
  cmp: Comparison;
  question: Question;
  onChange: (next: Comparison) => void;
}) {
  if (cmp.op === "answered" || cmp.op === "not_answered") return null;
  const set = (value: string | number) => onChange({ ...cmp, value });

  switch (question.type) {
    case "single_choice":
    case "multiple_choice":
      return (
        <select
          aria-label="Value"
          className="input w-auto max-w-xs py-1"
          value={String(cmp.value ?? "")}
          onChange={(e) => set(e.target.value)}
        >
          {!question.options.some((o) => o.id === cmp.value) && <option value="">Choose an option</option>}
          {question.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label || "Untitled option"}
            </option>
          ))}
        </select>
      );
    case "rating":
      return (
        <select
          aria-label="Value"
          className="input w-auto py-1"
          value={String(cmp.value ?? question.min)}
          onChange={(e) => set(Number(e.target.value))}
        >
          {Array.from({ length: Math.max(0, question.max - question.min + 1) }, (_, i) => question.min + i).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      );
    case "number":
      return (
        <input
          aria-label="Value"
          type="number"
          className="input w-28 py-1"
          value={typeof cmp.value === "number" ? cmp.value : ""}
          onChange={(e) => set(e.target.value === "" ? 0 : Number(e.target.value))}
        />
      );
    case "text":
      return (
        <input
          aria-label="Value"
          className="input w-48 py-1"
          value={typeof cmp.value === "string" ? cmp.value : ""}
          onChange={(e) => set(e.target.value)}
        />
      );
  }
}

export function defaultComparison(question: Question): Comparison {
  const op = operatorsForType[question.type][0]!;
  return withOp({ question: question.id, op }, op, question);
}

function withOp(cmp: Comparison, op: ComparisonOp, question: Question): Comparison {
  if (op === "answered" || op === "not_answered") return { question: cmp.question, op };
  if (cmp.value !== undefined && cmp.op !== "answered" && cmp.op !== "not_answered") return { ...cmp, op };
  return { question: cmp.question, op, value: defaultValue(question) };
}

function defaultValue(question: Question): string | number {
  switch (question.type) {
    case "single_choice":
    case "multiple_choice":
      return question.options[0]?.id ?? "";
    case "rating":
      return question.min;
    case "number":
      return 0;
    case "text":
      return "";
  }
}

/** Normalises a condition to all/any of comparisons, or null if it is nested deeper. */
function toFlat(c: Condition): { mode: "all" | "any"; items: Comparison[] } | null {
  if (isComparison(c)) return { mode: "all", items: [c] };
  if ("all" in c && c.all.every(isComparison)) return { mode: "all", items: c.all as Comparison[] };
  if ("any" in c && c.any.every(isComparison)) return { mode: "any", items: c.any as Comparison[] };
  return null;
}
