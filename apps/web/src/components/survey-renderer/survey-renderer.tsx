"use client";

import { useMemo, useState } from "react";
import {
  computePath,
  nextPage,
  previousPage,
  validateResponse,
  type AnswerValue,
  type Answers,
  type SurveyDefinition,
  type SurveyPath,
} from "@pollinate/engine";
import { QuestionInput } from "./question-input";

/**
 * Presents a survey one page at a time, with branching from the engine.
 * Stateless about storage: the caller owns persistence (preview keeps answers
 * in memory; the respondent app will autosave them).
 */
export function SurveyRenderer({
  definition,
  answers,
  onAnswersChange,
  currentPageId,
  onPageChange,
  onComplete,
}: {
  definition: SurveyDefinition;
  answers: Answers;
  onAnswersChange: (answers: Answers) => void;
  currentPageId: string;
  onPageChange: (pageId: string) => void;
  onComplete: (path: SurveyPath) => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const path = useMemo(() => computePath(definition, answers), [definition, answers]);
  const numbers = useMemo(() => {
    const map = new Map<string, number>();
    definition.pages.flatMap((p) => p.questions).forEach((q, i) => map.set(q.id, i + 1));
    return map;
  }, [definition]);

  const position = path.pages.findIndex((p) => p.pageId === currentPageId);
  const pathPage = path.pages[position];
  const page = definition.pages.find((p) => p.id === currentPageId);
  if (!pathPage || !page) {
    return <p className="text-sm text-stone-500">This page is no longer part of your route through the survey.</p>;
  }
  const isLast = nextPage(path, currentPageId) === null;
  const questionsById = new Map(page.questions.map((q) => [q.id, q]));

  const setAnswer = (questionId: string, value: AnswerValue | undefined) => {
    const next = { ...answers };
    if (value === undefined) delete next[questionId];
    else next[questionId] = value;
    onAnswersChange(next);
    if (errors[questionId]) setErrors(({ [questionId]: _, ...rest }) => rest);
  };

  const goNext = () => {
    const result = validateResponse(definition, answers, { scope: "page", pageId: currentPageId });
    const pageErrors = Object.fromEntries(
      result.issues.filter((i) => pathPage.questionIds.includes(i.questionId)).map((i) => [i.questionId, i.message]),
    );
    setErrors(pageErrors);
    if (Object.keys(pageErrors).length > 0) return;

    const next = nextPage(result.path, currentPageId);
    if (next) {
      onPageChange(next.pageId);
      window.scrollTo({ top: 0 });
    } else {
      onComplete(result.path);
    }
  };

  const goBack = () => {
    const prev = previousPage(path, currentPageId);
    if (prev) {
      setErrors({});
      onPageChange(prev.pageId);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-1 flex justify-between text-xs text-stone-500">
          <span>
            Page {position + 1} of {path.pages.length}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-stone-200">
          <div
            className="h-full bg-honey-500 transition-all"
            style={{ width: `${((position + 1) / path.pages.length) * 100}%` }}
          />
        </div>
      </div>

      {page.title && <h2 className="text-lg font-semibold">{page.title}</h2>}
      {position === 0 && definition.description && (
        <p className="whitespace-pre-line text-stone-600">{definition.description}</p>
      )}

      <div className="space-y-8">
        {pathPage.questionIds.map((id) => {
          const question = questionsById.get(id)!;
          return (
            <QuestionInput
              key={id}
              question={question}
              number={numbers.get(id)!}
              value={answers[id]}
              error={errors[id]}
              onChange={(v) => setAnswer(id, v)}
            />
          );
        })}
        {pathPage.questionIds.length === 0 && <p className="text-sm text-stone-500">No questions on this page.</p>}
      </div>

      <div className="flex justify-between border-t border-stone-200 pt-4">
        <button type="button" className="btn-secondary" disabled={position === 0} onClick={goBack}>
          Back
        </button>
        <button type="button" className="btn-primary" onClick={goNext}>
          {isLast ? "Submit" : "Next"}
        </button>
      </div>
    </div>
  );
}
