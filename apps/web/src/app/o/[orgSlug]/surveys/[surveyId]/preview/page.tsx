import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSurvey, getVersion } from "@pollinate/surveys";
import { SurveyPreview } from "@/components/survey-renderer/preview";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Preview" };

/** Previews the draft by default, or a specific version with ?version=N. */
export default async function PreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; surveyId: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { orgSlug, surveyId } = await params;
  const { version: versionParam } = await searchParams;
  const { organization } = await requirePermission(orgSlug, "survey:view");
  const detail = await getSurvey(db, organization.id, surveyId);
  if (!detail) notFound();

  let version: number;
  let definition;
  let isDraft: boolean;
  if (versionParam) {
    version = Number(versionParam);
    const row = await getVersion(db, organization.id, surveyId, version);
    if (!row) notFound();
    definition = row.definition;
    isDraft = row.publishedAt === null;
  } else {
    const current = detail.draft ?? detail.latestPublished;
    if (!current) notFound();
    ({ version, definition } = current);
    isDraft = detail.draft !== null;
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-md bg-honey-50 px-4 py-2 text-sm text-honey-700">
        <span>
          Previewing version {version} {isDraft ? "(draft)" : "(published)"} · answers are not saved
        </span>
        <Link href={`/o/${orgSlug}/surveys/${surveyId}`} className="font-medium hover:underline">
          Back to survey
        </Link>
      </div>
      <SurveyPreview key={`${version}`} definition={definition} />
    </>
  );
}
