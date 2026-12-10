"use client";

import type { Option, Question, QuestionType } from "@pollinate/engine";
import { ConditionEditor, defaultComparison } from "./condition-editor";
import { newId, questionTypeLabels, questionTypes, type QuestionRef } from "./model";

/** Optional number field: empty input means "not set". */
function optionalNumber(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function QuestionEditor({
  question,
  earlier,
  onChange,
  onChangeType,
}: {
  question: Question;
  earlier: QuestionRef[];
  onChange: (recipe: (q: Question) => void) => void;
  onChangeType: (type: QuestionType) => void;
}) {
  const id = question.id;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div>
          <label className="label" htmlFor={`${id}-prompt`}>
            Question
          </label>
          <textarea
            id={`${id}-prompt`}
            rows={2}
            className="input"
            placeholder="What would you like to ask?"
            value={question.prompt}
            onChange={(e) => onChange((q) => void (q.prompt = e.target.value))}
          />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-type`}>
            Type
          </label>
          <select
            id={`${id}-type`}
            className="input"
            value={question.type}
            onChange={(e) => onChangeType(e.target.value as QuestionType)}
          >
            {questionTypes.map((t) => (
              <option key={t} value={t}>
                {questionTypeLabels[t]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`${id}-description`}>
          Help text <span className="font-normal text-stone-400">(optional)</span>
        </label>
        <input
          id={`${id}-description`}
          className="input"
          value={question.description ?? ""}
          onChange={(e) => onChange((q) => void (q.description = e.target.value || undefined))}
        />
      </div>

      <TypeSettings question={question} onChange={onChange} />

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={question.required}
          onChange={(e) => onChange((q) => void (q.required = e.target.checked))}
        />
        Required
      </label>

      <div className="rounded-md border border-dashed border-stone-300 p-3">
        <div className="mb-2 text-sm font-medium text-stone-700">Visibility</div>
        {question.visibleWhen ? (
          <>
            <p className="mb-2 text-sm text-stone-600">Only show this question when:</p>
            <ConditionEditor
              value={question.visibleWhen}
              available={earlier}
              onChange={(next) => onChange((q) => void (q.visibleWhen = next))}
            />
          </>
        ) : earlier.length > 0 ? (
          <button
            type="button"
            className="text-sm font-medium text-honey-700 hover:underline"
            onClick={() =>
              onChange((q) => void (q.visibleWhen = { all: [defaultComparison(earlier.at(-1)!.question)] }))
            }
          >
            + Only show this question when…
          </button>
        ) : (
          <p className="text-sm text-stone-500">Always shown. Conditions can use questions that come before this one.</p>
        )}
      </div>
    </div>
  );
}

function TypeSettings({ question, onChange }: { question: Question; onChange: (recipe: (q: Question) => void) => void }) {
  const id = question.id;
  switch (question.type) {
    case "single_choice":
      return (
        <div className="space-y-3">
          <OptionsEditor options={question.options} minCount={2} onChange={onChange} />
          <label className="flex items-center gap-2 text-sm">
            Show as
            <select
              className="input w-auto py-1"
              value={question.display}
              onChange={(e) =>
                onChange((q) => {
                  if (q.type === "single_choice") q.display = e.target.value as "radio" | "dropdown";
                })
              }
            >
              <option value="radio">a list of buttons</option>
              <option value="dropdown">a dropdown</option>
            </select>
          </label>
        </div>
      );
    case "multiple_choice":
      return (
        <div className="space-y-3">
          <OptionsEditor options={question.options} minCount={1} onChange={onChange} />
          <div className="flex flex-wrap gap-4">
            <NumberField
              id={`${id}-min-sel`}
              label="Minimum selections"
              value={question.minSelections}
              onChange={(v) =>
                onChange((q) => {
                  if (q.type === "multiple_choice") q.minSelections = v && v >= 1 ? Math.floor(v) : undefined;
                })
              }
            />
            <NumberField
              id={`${id}-max-sel`}
              label="Maximum selections"
              value={question.maxSelections}
              onChange={(v) =>
                onChange((q) => {
                  if (q.type === "multiple_choice") q.maxSelections = v && v >= 1 ? Math.floor(v) : undefined;
                })
              }
            />
          </div>
        </div>
      );
    case "text":
      return (
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={question.multiline}
              onChange={(e) =>
                onChange((q) => {
                  if (q.type === "text") q.multiline = e.target.checked;
                })
              }
            />
            Long answer (several lines)
          </label>
          <NumberField
            id={`${id}-maxlen`}
            label="Character limit"
            value={question.maxLength}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "text") q.maxLength = v && v >= 1 ? Math.floor(v) : undefined;
              })
            }
          />
        </div>
      );
    case "rating":
      return (
        <div className="flex flex-wrap gap-4">
          <NumberField
            id={`${id}-rmin`}
            label="From"
            value={question.min}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "rating") q.min = Math.floor(v ?? 1);
              })
            }
          />
          <NumberField
            id={`${id}-rmax`}
            label="To"
            value={question.max}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "rating") q.max = Math.floor(v ?? 5);
              })
            }
          />
          <TextField
            id={`${id}-rminl`}
            label="Low label"
            placeholder="e.g. Very unhappy"
            value={question.minLabel}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "rating") q.minLabel = v;
              })
            }
          />
          <TextField
            id={`${id}-rmaxl`}
            label="High label"
            placeholder="e.g. Very happy"
            value={question.maxLabel}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "rating") q.maxLabel = v;
              })
            }
          />
        </div>
      );
    case "number":
      return (
        <div className="flex flex-wrap items-end gap-4">
          <NumberField
            id={`${id}-nmin`}
            label="Minimum"
            value={question.min}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "number") q.min = v;
              })
            }
          />
          <NumberField
            id={`${id}-nmax`}
            label="Maximum"
            value={question.max}
            onChange={(v) =>
              onChange((q) => {
                if (q.type === "number") q.max = v;
              })
            }
          />
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={question.integer}
              onChange={(e) =>
                onChange((q) => {
                  if (q.type === "number") q.integer = e.target.checked;
                })
              }
            />
            Whole numbers only
          </label>
        </div>
      );
  }
}

function OptionsEditor({
  options,
  minCount,
  onChange,
}: {
  options: Option[];
  minCount: number;
  onChange: (recipe: (q: Question) => void) => void;
}) {
  const edit = (fn: (opts: Option[]) => void) =>
    onChange((q) => {
      if (q.type === "single_choice" || q.type === "multiple_choice") fn(q.options);
    });

  return (
    <fieldset>
      <legend className="label">Options</legend>
      <ul className="space-y-2">
        {options.map((o, i) => (
          <li key={o.id} className="flex items-center gap-2">
            <input
              aria-label={`Option ${i + 1}`}
              className="input py-1.5"
              value={o.label}
              onChange={(e) => edit((opts) => void (opts[i]!.label = e.target.value))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  edit((opts) => void opts.splice(i + 1, 0, { id: newId("o"), label: "" }));
                }
              }}
            />
            <button
              type="button"
              aria-label={`Move option ${i + 1} up`}
              disabled={i === 0}
              className="btn-secondary px-2 py-1"
              onClick={() => edit((opts) => void opts.splice(i - 1, 0, ...opts.splice(i, 1)))}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`Remove option ${i + 1}`}
              disabled={options.length <= minCount}
              className="btn-danger"
              onClick={() => edit((opts) => void opts.splice(i, 1))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-2 text-sm font-medium text-honey-700 hover:underline"
        onClick={() => edit((opts) => void opts.push({ id: newId("o"), label: `Option ${opts.length + 1}` }))}
      >
        + Add option
      </button>
    </fieldset>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        className="input w-32"
        value={value ?? ""}
        onChange={(e) => onChange(optionalNumber(e.target.value))}
      />
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: string | undefined;
  placeholder?: string;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input w-44"
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
    </div>
  );
}
