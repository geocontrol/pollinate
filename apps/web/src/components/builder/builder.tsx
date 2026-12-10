"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { produce } from "immer";
import { hasBlockingIssues, validateDefinition, type DefinitionIssue, type SurveyDefinition } from "@pollinate/engine";
import { publishAction, saveDraftAction } from "@/app/o/[orgSlug]/surveys/actions";
import { indexQuestions, newId } from "./model";
import { PageCard, type Edit } from "./page-card";
import { useAutosave, type SaveStatus } from "./use-autosave";

const statusText: Record<SaveStatus, string> = {
  saved: "All changes saved",
  unsaved: "Unsaved changes…",
  saving: "Saving…",
  error: "Not saved",
  conflict: "Not saved — edited elsewhere",
};

export function Builder({
  orgSlug,
  surveyId,
  version,
  initialDefinition,
  initialRevision,
  canPublish,
}: {
  orgSlug: string;
  surveyId: string;
  version: number;
  initialDefinition: SurveyDefinition;
  initialRevision: number;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [definition, setDefinition] = useState(initialDefinition);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishing, startPublishing] = useTransition();

  const edit: Edit = useCallback((recipe) => setDefinition((prev) => produce(prev, recipe)), []);
  const save = useCallback(
    (revision: number, def: SurveyDefinition) => saveDraftAction(orgSlug, surveyId, revision, def),
    [orgSlug, surveyId],
  );
  const { status, error, flush } = useAutosave(definition, initialRevision, save);

  const issues = useMemo(() => validateDefinition(definition), [definition]);
  const refs = useMemo(() => indexQuestions(definition), [definition]);
  const blocking = hasBlockingIssues(issues);
  const base = `/o/${orgSlug}/surveys/${surveyId}`;

  const publish = () =>
    startPublishing(async () => {
      setPublishError(null);
      const revision = await flush();
      if (revision === null) {
        setPublishError("Save your changes before publishing.");
        return;
      }
      const result = await publishAction(orgSlug, surveyId, revision);
      if (result.ok) router.push(`${base}?published=${result.version}`);
      else setPublishError(result.error);
    });

  const goToIssue = (issue: DefinitionIssue) => {
    const { questionId, pageId } = issue.target;
    if (questionId) setSelectedQuestionId(questionId);
    const el = document.getElementById(questionId ? `question-${questionId}` : `page-${pageId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="min-w-0 space-y-4">
        {status === "conflict" && (
          <div role="alert" className="flex items-center justify-between rounded-md bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>{error}</span>
            <button type="button" className="btn-secondary py-1" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        )}

        <div className="card space-y-3 p-5">
          <div>
            <label htmlFor="survey-title" className="label">
              Survey title
            </label>
            <input
              id="survey-title"
              className="input text-lg font-medium"
              value={definition.title}
              onChange={(e) => edit((d) => void (d.title = e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="survey-description" className="label">
              Introduction <span className="font-normal text-stone-400">(shown before the first question)</span>
            </label>
            <textarea
              id="survey-description"
              rows={2}
              className="input"
              value={definition.description ?? ""}
              onChange={(e) => edit((d) => void (d.description = e.target.value || undefined))}
            />
          </div>
        </div>

        {definition.pages.map((page, i) => (
          <PageCard
            key={page.id}
            page={page}
            pageIndex={i}
            pageCount={definition.pages.length}
            pages={definition.pages}
            refs={refs}
            issues={issues}
            selectedQuestionId={selectedQuestionId}
            onSelectQuestion={setSelectedQuestionId}
            edit={edit}
          />
        ))}

        <button
          type="button"
          className="btn-secondary w-full border-dashed"
          onClick={() => edit((d) => void d.pages.push({ id: newId("p"), questions: [], next: [] }))}
        >
          + Add page
        </button>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <div className="card space-y-3 p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Version {version} · draft</span>
            <span
              role="status"
              className={status === "error" || status === "conflict" ? "text-red-700" : "text-stone-500"}
            >
              {statusText[status]}
            </span>
          </div>
          {status === "error" && error && <p className="text-xs text-red-700">{error}</p>}
          <Link href={`${base}/preview`} target="_blank" className="btn-secondary w-full">
            Preview ↗
          </Link>
          {canPublish && (
            <button
              type="button"
              className="btn-primary w-full"
              disabled={blocking || publishing || status === "conflict"}
              onClick={publish}
            >
              {publishing ? "Publishing…" : `Publish version ${version}`}
            </button>
          )}
          {blocking && <p className="text-xs text-stone-500">Fix the errors below to publish.</p>}
          {publishError && (
            <p role="alert" className="text-sm text-red-700">
              {publishError}
            </p>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-2 text-sm font-medium">
            Checks{" "}
            {issues.length === 0 ? (
              <span className="font-normal text-green-700">· ready to publish</span>
            ) : (
              <span className="font-normal text-stone-500">· {issues.length}</span>
            )}
          </h2>
          {issues.length === 0 ? (
            <p className="text-sm text-stone-500">No problems found.</p>
          ) : (
            <ul className="space-y-2">
              {issues.map((issue, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => goToIssue(issue)}
                    className={`w-full rounded px-2 py-1.5 text-left text-sm ${
                      issue.severity === "error"
                        ? "bg-red-50 text-red-800 hover:bg-red-100"
                        : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                    }`}
                  >
                    <span className="block text-xs opacity-75">{issue.location}</span>
                    {issue.message}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
