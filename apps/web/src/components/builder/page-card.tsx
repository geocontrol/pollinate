"use client";

import type { DefinitionIssue, NavRule, Page, Question, QuestionType, SurveyDefinition } from "@pollinate/engine";
import { ConditionEditor, defaultComparison } from "./condition-editor";
import {
  changeQuestionType,
  newQuestion,
  questionsBefore,
  questionTypeLabels,
  questionTypes,
  type QuestionRef,
} from "./model";
import { QuestionEditor } from "./question-editor";

export type Edit = (recipe: (def: SurveyDefinition) => void) => void;

export function PageCard({
  page,
  pageIndex,
  pageCount,
  pages,
  refs,
  issues,
  selectedQuestionId,
  onSelectQuestion,
  edit,
}: {
  page: Page;
  pageIndex: number;
  pageCount: number;
  pages: Page[];
  refs: QuestionRef[];
  issues: DefinitionIssue[];
  selectedQuestionId: string | null;
  onSelectQuestion: (id: string | null) => void;
  edit: Edit;
}) {
  const editPage = (fn: (p: Page) => void) => edit((d) => fn(d.pages[pageIndex]!));
  // Question and rule issues are shown next to those; this is everything else on the page.
  const pageIssues = issues.filter(
    (i) => i.target.pageId === page.id && !i.target.questionId && i.target.part !== "rule",
  );
  const earlierForPage = questionsBefore(refs, { kind: "page", pageIndex });
  const forRules = questionsBefore(refs, { kind: "rule", pageIndex });

  return (
    <section id={`page-${page.id}`} aria-label={`Page ${pageIndex + 1}`} className="card">
      <header className="flex items-center gap-3 border-b border-stone-100 px-5 py-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Page {pageIndex + 1}</span>
        <input
          aria-label={`Page ${pageIndex + 1} title`}
          className="flex-1 rounded border-0 bg-transparent px-1 py-0.5 font-medium focus:bg-stone-50 focus:outline-none"
          placeholder="Untitled page"
          value={page.title ?? ""}
          onChange={(e) => editPage((p) => void (p.title = e.target.value || undefined))}
        />
        <div className="flex gap-1">
          <button
            type="button"
            aria-label={`Move page ${pageIndex + 1} up`}
            disabled={pageIndex === 0}
            className="btn-secondary px-2 py-1"
            onClick={() => edit((d) => void d.pages.splice(pageIndex - 1, 0, ...d.pages.splice(pageIndex, 1)))}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label={`Move page ${pageIndex + 1} down`}
            disabled={pageIndex === pageCount - 1}
            className="btn-secondary px-2 py-1"
            onClick={() => edit((d) => void d.pages.splice(pageIndex + 1, 0, ...d.pages.splice(pageIndex, 1)))}
          >
            ↓
          </button>
          <button
            type="button"
            aria-label={`Delete page ${pageIndex + 1}`}
            disabled={pageCount === 1}
            className="btn-danger"
            onClick={() => edit((d) => void d.pages.splice(pageIndex, 1))}
          >
            Delete page
          </button>
        </div>
      </header>

      <div className="space-y-4 p-5">
        {pageIssues.length > 0 && <IssueList issues={pageIssues} />}

        {pageIndex > 0 && (
          <div className="text-sm">
            {page.visibleWhen ? (
              <div className="rounded-md border border-dashed border-stone-300 p-3">
                <p className="mb-2 text-stone-600">Only show this page when:</p>
                <ConditionEditor
                  value={page.visibleWhen}
                  available={earlierForPage}
                  onChange={(next) => editPage((p) => void (p.visibleWhen = next))}
                  emptyLabel="There are no questions on earlier pages to base a condition on."
                />
              </div>
            ) : (
              earlierForPage.length > 0 && (
                <button
                  type="button"
                  className="font-medium text-honey-700 hover:underline"
                  onClick={() =>
                    editPage(
                      (p) => void (p.visibleWhen = { all: [defaultComparison(earlierForPage.at(-1)!.question)] }),
                    )
                  }
                >
                  + Only show this page when…
                </button>
              )
            )}
          </div>
        )}

        {page.questions.length === 0 && (
          <p className="rounded-md bg-stone-50 px-4 py-6 text-center text-sm text-stone-500">
            No questions on this page yet. Add one below.
          </p>
        )}

        <ol className="space-y-3">
          {page.questions.map((q, qi) => {
            const ref = refs.find((r) => r.question.id === q.id)!;
            return (
              <QuestionCard
                key={q.id}
                question={q}
                number={ref.number}
                isFirst={qi === 0}
                isLast={qi === page.questions.length - 1}
                selected={selectedQuestionId === q.id}
                issues={issues.filter((i) => i.target.questionId === q.id)}
                earlier={questionsBefore(refs, { kind: "question", questionId: q.id })}
                pages={pages}
                pageIndex={pageIndex}
                onSelect={() => onSelectQuestion(selectedQuestionId === q.id ? null : q.id)}
                editQuestion={(fn) => editPage((p) => fn(p.questions[qi]!))}
                replaceQuestion={(next) => editPage((p) => void (p.questions[qi] = next))}
                move={(delta) => editPage((p) => void p.questions.splice(qi + delta, 0, ...p.questions.splice(qi, 1)))}
                moveToPage={(target) =>
                  edit((d) => {
                    const [moved] = d.pages[pageIndex]!.questions.splice(qi, 1);
                    d.pages[target]!.questions.push(moved!);
                  })
                }
                duplicate={() =>
                  editPage((p) => {
                    const copy = structuredClone(p.questions[qi]!) as Question;
                    copy.id = newQuestion(copy.type).id;
                    p.questions.splice(qi + 1, 0, copy);
                  })
                }
                remove={() => {
                  editPage((p) => void p.questions.splice(qi, 1));
                  onSelectQuestion(null);
                }}
              />
            );
          })}
        </ol>

        <AddQuestion
          onAdd={(type) => {
            const q = newQuestion(type);
            editPage((p) => void p.questions.push(q));
            onSelectQuestion(q.id);
          }}
        />

        <NavRules
          page={page}
          pageIndex={pageIndex}
          pages={pages}
          available={forRules}
          issues={issues.filter((i) => i.target.pageId === page.id && i.target.part === "rule")}
          setRules={(fn) => editPage((p) => fn(p.next))}
        />
      </div>
    </section>
  );
}

function QuestionCard({
  question,
  number,
  isFirst,
  isLast,
  selected,
  issues,
  earlier,
  pages,
  pageIndex,
  onSelect,
  editQuestion,
  replaceQuestion,
  move,
  moveToPage,
  duplicate,
  remove,
}: {
  question: Question;
  number: number;
  isFirst: boolean;
  isLast: boolean;
  selected: boolean;
  issues: DefinitionIssue[];
  earlier: QuestionRef[];
  pages: Page[];
  pageIndex: number;
  onSelect: () => void;
  editQuestion: (fn: (q: Question) => void) => void;
  replaceQuestion: (q: Question) => void;
  move: (delta: -1 | 1) => void;
  moveToPage: (pageIndex: number) => void;
  duplicate: () => void;
  remove: () => void;
}) {
  const errors = issues.filter((i) => i.severity === "error").length;
  return (
    <li
      id={`question-${question.id}`}
      aria-label={`Q${number}`}
      className={`rounded-md border ${selected ? "border-honey-500 ring-2 ring-honey-500/20" : "border-stone-200"}`}
    >
      <button
        type="button"
        aria-expanded={selected}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
        onClick={onSelect}
      >
        <span className="w-8 shrink-0 text-sm font-semibold text-stone-500">Q{number}</span>
        <span className={`flex-1 truncate ${question.prompt ? "" : "italic text-stone-400"}`}>
          {question.prompt || "Untitled question"}
        </span>
        {question.visibleWhen && (
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700" title="Shown conditionally">
            conditional
          </span>
        )}
        {question.required && <span className="text-xs text-stone-500">Required</span>}
        <span className="text-xs text-stone-400">{questionTypeLabels[question.type]}</span>
        {errors > 0 && (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
            {errors} {errors === 1 ? "issue" : "issues"}
          </span>
        )}
      </button>

      {selected && (
        <div className="space-y-4 border-t border-stone-100 px-4 py-4">
          {issues.length > 0 && <IssueList issues={issues} />}
          <QuestionEditor
            question={question}
            earlier={earlier}
            onChange={editQuestion}
            onChangeType={(type: QuestionType) => replaceQuestion(changeQuestionType(question, type))}
          />
          <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
            <button type="button" disabled={isFirst} className="btn-secondary px-2 py-1" onClick={() => move(-1)}>
              Move up
            </button>
            <button type="button" disabled={isLast} className="btn-secondary px-2 py-1" onClick={() => move(1)}>
              Move down
            </button>
            {pages.length > 1 && (
              <select
                aria-label="Move to page"
                className="input w-auto py-1"
                value=""
                onChange={(e) => e.target.value !== "" && moveToPage(Number(e.target.value))}
              >
                <option value="">Move to page…</option>
                {pages.map((_, i) =>
                  i === pageIndex ? null : (
                    <option key={i} value={i}>
                      Page {i + 1}
                    </option>
                  ),
                )}
              </select>
            )}
            <button type="button" className="btn-secondary px-2 py-1" onClick={duplicate}>
              Duplicate
            </button>
            <span className="flex-1" />
            <button type="button" className="btn-danger" onClick={remove}>
              Delete question
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddQuestion({ onAdd }: { onAdd: (type: QuestionType) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-stone-500">Add question:</span>
      {questionTypes.map((t) => (
        <button key={t} type="button" className="btn-secondary px-3 py-1" onClick={() => onAdd(t)}>
          + {questionTypeLabels[t]}
        </button>
      ))}
    </div>
  );
}

function NavRules({
  page,
  pageIndex,
  pages,
  available,
  issues,
  setRules,
}: {
  page: Page;
  pageIndex: number;
  pages: Page[];
  available: QuestionRef[];
  issues: DefinitionIssue[];
  setRules: (fn: (rules: NavRule[]) => void) => void;
}) {
  const later = pages.map((p, i) => ({ page: p, index: i })).filter((p) => p.index > pageIndex);
  const canAdd = available.length > 0 || later.length > 0;

  return (
    <div className="rounded-md bg-stone-50 p-4">
      <div className="mb-2 text-sm font-medium text-stone-700">After this page</div>
      {page.next.length === 0 && (
        <p className="text-sm text-stone-500">
          {pageIndex === pages.length - 1 ? "The survey ends." : `Continue to Page ${pageIndex + 2}.`}
        </p>
      )}
      <ol className="space-y-3">
        {page.next.map((rule, ri) => {
          const skipTarget = rule.then.action === "skip_to" ? rule.then.target : null;
          return (
            <li key={ri} aria-label={`Rule ${ri + 1}`} className="space-y-2 rounded-md border border-stone-200 bg-white p-3">
              <IssueList issues={issues.filter((i) => i.target.ruleIndex === ri)} />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select
                  aria-label="When"
                  className="input w-auto py-1"
                  value={rule.when ? "when" : "always"}
                  onChange={(e) =>
                    setRules((rules) => {
                      rules[ri]!.when =
                        e.target.value === "always" || available.length === 0
                          ? undefined
                          : { all: [defaultComparison(available.at(-1)!.question)] };
                    })
                  }
                >
                  <option value="always">Always</option>
                  {available.length > 0 && <option value="when">If…</option>}
                </select>
                <span>then</span>
                <select
                  aria-label="Then"
                  className="input w-auto py-1"
                  value={skipTarget ?? "__end"}
                  onChange={(e) =>
                    setRules((rules) => {
                      rules[ri]!.then =
                        e.target.value === "__end"
                          ? { action: "end_survey" }
                          : { action: "skip_to", target: e.target.value };
                    })
                  }
                >
                  {skipTarget !== null && !later.some((l) => l.page.id === skipTarget) && (
                    <option value={skipTarget}>skip to a page that is no longer after this one</option>
                  )}
                  {later.map((l) => (
                    <option key={l.page.id} value={l.page.id}>
                      skip to Page {l.index + 1}
                      {l.page.title ? ` (${l.page.title})` : ""}
                    </option>
                  ))}
                  <option value="__end">end the survey</option>
                </select>
                <span className="flex-1" />
                <button
                  type="button"
                  aria-label={`Remove rule ${ri + 1}`}
                  className="btn-danger"
                  onClick={() => setRules((rules) => void rules.splice(ri, 1))}
                >
                  ✕
                </button>
              </div>
              {rule.when && (
                <ConditionEditor
                  value={rule.when}
                  available={available}
                  onChange={(next) => setRules((rules) => void (rules[ri]!.when = next))}
                />
              )}
              {rule.then.action === "end_survey" && (
                <input
                  aria-label="Closing message"
                  className="input"
                  placeholder="Closing message (optional), e.g. Thanks — this survey is for employees only."
                  value={rule.then.message ?? ""}
                  onChange={(e) =>
                    setRules((rules) => {
                      const then = rules[ri]!.then;
                      if (then.action === "end_survey") then.message = e.target.value || undefined;
                    })
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
      {canAdd && (
        <button
          type="button"
          className="mt-2 text-sm font-medium text-honey-700 hover:underline"
          onClick={() =>
            setRules((rules) =>
              void rules.push({
                when: available.length > 0 ? { all: [defaultComparison(available.at(-1)!.question)] } : undefined,
                then: later[0] ? { action: "skip_to", target: later[0].page.id } : { action: "end_survey" },
              }),
            )
          }
        >
          + Add a rule
        </button>
      )}
      {page.next.length > 0 && (
        <p className="mt-2 text-xs text-stone-500">
          Rules are checked in order; the first that matches is used. Otherwise the respondent continues to the next
          page.
        </p>
      )}
    </div>
  );
}

export function IssueList({ issues }: { issues: DefinitionIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-1">
      {issues.map((issue, i) => (
        <li
          key={i}
          className={`rounded px-2 py-1 text-sm ${
            issue.severity === "error" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"
          }`}
        >
          {issue.message}
        </li>
      ))}
    </ul>
  );
}
