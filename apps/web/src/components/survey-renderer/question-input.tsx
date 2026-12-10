"use client";

import type { AnswerValue, Question } from "@pollinate/engine";

export function QuestionInput({
  question,
  number,
  value,
  error,
  onChange,
}: {
  question: Question;
  number: number;
  value: AnswerValue | undefined;
  error?: string;
  onChange: (value: AnswerValue | undefined) => void;
}) {
  const inputId = `answer-${question.id}`;
  const describedBy = [question.description && `${inputId}-help`, error && `${inputId}-error`]
    .filter(Boolean)
    .join(" ");

  const heading = (
    <>
      <span className="mr-2 text-stone-400">{number}.</span>
      {question.prompt || <em className="text-stone-400">Untitled question</em>}
      {question.required && (
        <span className="ml-1 text-red-600" aria-hidden="true">
          *
        </span>
      )}
      {question.required && <span className="sr-only"> (required)</span>}
    </>
  );

  // Groups of radios/checkboxes need a fieldset; single controls use a label.
  const usesFieldset =
    question.type === "multiple_choice" ||
    question.type === "rating" ||
    (question.type === "single_choice" && question.display === "radio");

  const body = (() => {
    switch (question.type) {
      case "single_choice":
        if (question.display === "dropdown") {
          return (
            <select
              id={inputId}
              className="input max-w-md"
              aria-describedby={describedBy || undefined}
              aria-invalid={Boolean(error)}
              value={typeof value === "string" ? value : ""}
              onChange={(e) => onChange(e.target.value || undefined)}
            >
              <option value="">Choose…</option>
              {question.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          );
        }
        return (
          <div className="space-y-2">
            {question.options.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-stone-200 px-3 py-2 hover:bg-stone-50 has-[:checked]:border-honey-500 has-[:checked]:bg-honey-50">
                <input
                  type="radio"
                  name={inputId}
                  value={o.id}
                  checked={value === o.id}
                  onChange={() => onChange(o.id)}
                />
                {o.label}
              </label>
            ))}
          </div>
        );
      case "multiple_choice": {
        const selected = Array.isArray(value) ? value : [];
        return (
          <div className="space-y-2">
            {question.maxSelections !== undefined && (
              <p className="text-sm text-stone-500">Choose up to {question.maxSelections}.</p>
            )}
            {question.options.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-stone-200 px-3 py-2 hover:bg-stone-50 has-[:checked]:border-honey-500 has-[:checked]:bg-honey-50">
                <input
                  type="checkbox"
                  checked={selected.includes(o.id)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...selected, o.id] : selected.filter((s) => s !== o.id);
                    // Keep the designer's option order regardless of click order.
                    onChange(question.options.map((opt) => opt.id).filter((id) => next.includes(id)));
                  }}
                />
                {o.label}
              </label>
            ))}
          </div>
        );
      }
      case "text": {
        const text = typeof value === "string" ? value : "";
        const props = {
          id: inputId,
          className: "input",
          "aria-describedby": describedBy || undefined,
          "aria-invalid": Boolean(error),
          maxLength: question.maxLength,
          value: text,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
        };
        return (
          <div>
            {question.multiline ? <textarea rows={4} {...props} /> : <input {...props} />}
            {question.maxLength !== undefined && (
              <p className="mt-1 text-right text-xs text-stone-500">
                {text.length}/{question.maxLength}
              </p>
            )}
          </div>
        );
      }
      case "rating": {
        const points = Array.from({ length: Math.max(0, question.max - question.min + 1) }, (_, i) => question.min + i);
        return (
          <div>
            <div className="flex flex-wrap gap-2">
              {points.map((n) => (
                <label key={n} className="cursor-pointer">
                  <input
                    type="radio"
                    name={inputId}
                    className="peer sr-only"
                    checked={value === n}
                    onChange={() => onChange(n)}
                  />
                  <span className="flex h-10 w-10 items-center justify-center rounded-md border border-stone-300 text-sm font-medium peer-checked:border-honey-600 peer-checked:bg-honey-500 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-honey-500/40">
                    {n}
                  </span>
                </label>
              ))}
            </div>
            {(question.minLabel || question.maxLabel) && (
              <div className="mt-1 flex justify-between text-xs text-stone-500" style={{ maxWidth: `${points.length * 3}rem` }}>
                <span>{question.minLabel}</span>
                <span>{question.maxLabel}</span>
              </div>
            )}
          </div>
        );
      }
      case "number":
        return (
          <input
            id={inputId}
            type="number"
            inputMode={question.integer ? "numeric" : "decimal"}
            step={question.integer ? 1 : "any"}
            min={question.min}
            max={question.max}
            className="input w-40"
            aria-describedby={describedBy || undefined}
            aria-invalid={Boolean(error)}
            value={typeof value === "number" ? value : ""}
            onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
          />
        );
    }
  })();

  const help = question.description && (
    <p id={`${inputId}-help`} className="mb-3 text-sm text-stone-500">
      {question.description}
    </p>
  );
  const errorText = error && (
    <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm text-red-700">
      {error}
    </p>
  );

  return usesFieldset ? (
    <fieldset aria-describedby={describedBy || undefined} aria-invalid={Boolean(error)}>
      <legend className="mb-2 font-medium">{heading}</legend>
      {help}
      {body}
      {errorText}
    </fieldset>
  ) : (
    <div>
      <label htmlFor={inputId} className="mb-2 block font-medium">
        {heading}
      </label>
      {help}
      {body}
      {errorText}
    </div>
  );
}
