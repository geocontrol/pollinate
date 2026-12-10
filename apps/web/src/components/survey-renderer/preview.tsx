"use client";

import { useMemo, useState } from "react";
import { computePath, type Answers, type SurveyDefinition, type SurveyPath } from "@pollinate/engine";
import { SurveyRenderer } from "./survey-renderer";

/** In-memory preview with a route panel so analysts can test branching. */
export function SurveyPreview({ definition }: { definition: SurveyDefinition }) {
  const firstPageId = useMemo(() => computePath(definition, {}).pages[0]?.pageId, [definition]);
  const [answers, setAnswers] = useState<Answers>({});
  const [pageId, setPageId] = useState(firstPageId);
  const [completed, setCompleted] = useState<SurveyPath | null>(null);
  const path = useMemo(() => computePath(definition, answers), [definition, answers]);
  const pageNumber = new Map(definition.pages.map((p, i) => [p.id, i + 1]));

  const restart = () => {
    setAnswers({});
    setPageId(firstPageId);
    setCompleted(null);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
      <div className="card p-6 sm:p-8">
        <h1 className="mb-6 text-2xl font-semibold">{definition.title}</h1>
        {!pageId ? (
          <p className="text-stone-500">This survey has no pages.</p>
        ) : completed ? (
          <div className="space-y-4 py-8 text-center">
            <p className="text-lg font-medium">
              {completed.end.reason === "end_rule" && completed.end.message
                ? completed.end.message
                : "Thank you — your response has been recorded."}
            </p>
            <button type="button" className="btn-secondary" onClick={restart}>
              Start again
            </button>
          </div>
        ) : (
          <SurveyRenderer
            definition={definition}
            answers={answers}
            onAnswersChange={setAnswers}
            currentPageId={pageId}
            onPageChange={setPageId}
            onComplete={setCompleted}
          />
        )}
      </div>

      <aside className="card h-fit space-y-3 p-4 text-sm">
        <h2 className="font-medium">Route</h2>
        <p className="text-xs text-stone-500">Pages this respondent will see, based on their answers so far.</p>
        <ol className="space-y-1">
          {path.pages.map((p) => (
            <li
              key={p.pageId}
              className={`rounded px-2 py-1 ${p.pageId === pageId && !completed ? "bg-honey-100 font-medium" : ""}`}
            >
              Page {pageNumber.get(p.pageId)}
              <span className="text-stone-500"> · {p.questionIds.length} questions</span>
            </li>
          ))}
        </ol>
        {path.end.reason === "end_rule" && (
          <p className="text-xs text-stone-600">Ends early after Page {pageNumber.get(path.end.pageId)}.</p>
        )}
        {path.inapplicableQuestionIds.length > 0 && (
          <p className="text-xs text-amber-700">
            {path.inapplicableQuestionIds.length} earlier answer(s) no longer apply and will be ignored.
          </p>
        )}
        <button type="button" className="btn-secondary w-full" onClick={restart}>
          Restart preview
        </button>
      </aside>
    </div>
  );
}
