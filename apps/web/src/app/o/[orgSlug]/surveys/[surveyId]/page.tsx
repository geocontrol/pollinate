import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@pollinate/auth";
import { validateDefinition } from "@pollinate/engine";
import { getSurvey } from "@pollinate/surveys";
import { StatusBadge } from "@/components/status-badge";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { editSurveyAction } from "../actions";
import { DiscardDraftButton } from "./discard-draft-button";

export const metadata: Metadata = { title: "Survey" };

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function SurveyPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; surveyId: string }>;
  searchParams: Promise<{ published?: string }>;
}) {
  const { orgSlug, surveyId } = await params;
  const { published } = await searchParams;
  const { organization, role } = await requirePermission(orgSlug, "survey:view");
  const detail = await getSurvey(db, organization.id, surveyId);
  if (!detail) notFound();

  const { survey, versions, draft, latestPublished } = detail;
  const canEdit = can(role, "survey:edit");
  const draftIssues = draft ? validateDefinition(draft.definition) : [];
  const draftErrors = draftIssues.filter((i) => i.severity === "error").length;
  const questionCount = (latestPublished ?? draft)?.definition.pages.reduce((n, p) => n + p.questions.length, 0) ?? 0;
  const base = `/o/${orgSlug}/surveys/${surveyId}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-stone-500">
        <Link href={`/o/${orgSlug}`} className="hover:text-stone-800">
          Surveys
        </Link>
        <span>/</span>
        <span className="text-stone-800">{survey.title}</span>
      </div>

      {published && (
        <p role="status" className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-800">
          Version {published} published. It can no longer be changed; edit again to start version{" "}
          {Number(published) + 1}.
        </p>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold">{survey.title}</h1>
            <StatusBadge status={survey.status} />
          </div>
          <p className="mt-1 text-sm text-stone-500">
            {latestPublished
              ? `Version ${latestPublished.version} published ${dateTime.format(latestPublished.publishedAt!)}`
              : "Not published yet"}{" "}
            · {questionCount} {questionCount === 1 ? "question" : "questions"}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`${base}/preview`} className="btn-secondary">
            Preview
          </Link>
          {canEdit && (
            <form action={editSurveyAction.bind(null, orgSlug, surveyId)}>
              <button type="submit" className="btn-primary">
                {draft ? "Continue editing" : "Edit"}
              </button>
            </form>
          )}
        </div>
      </div>

      {draft && (
        <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="text-sm">
            <span className="font-medium">Draft version {draft.version}</span>
            <span className="text-stone-500"> · last saved {dateTime.format(draft.updatedAt)}</span>
            {draftErrors > 0 ? (
              <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
                {draftErrors} {draftErrors === 1 ? "issue" : "issues"} to fix before publishing
              </span>
            ) : (
              <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
                Ready to publish
              </span>
            )}
          </div>
          {canEdit && latestPublished && <DiscardDraftButton orgSlug={orgSlug} surveyId={surveyId} />}
        </div>
      )}

      <section>
        <h2 className="mb-2 font-medium">Versions</h2>
        <div className="card overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-5 py-2 font-medium">Version</th>
                <th className="px-5 py-2 font-medium">Status</th>
                <th className="px-5 py-2 font-medium">Date</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {versions.map((v) => (
                <tr key={v.id}>
                  <td className="px-5 py-3 font-medium">v{v.version}</td>
                  <td className="px-5 py-3">{v.publishedAt ? "Published" : "Draft"}</td>
                  <td className="px-5 py-3 text-stone-500">{dateTime.format(v.publishedAt ?? v.updatedAt)}</td>
                  <td className="px-5 py-3 text-right">
                    <Link href={`${base}/preview?version=${v.version}`} className="text-honey-700 hover:underline">
                      Preview
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-sm text-stone-500">
        Sending to recipients and the response dashboard arrive in the next phases.
      </p>
    </div>
  );
}
