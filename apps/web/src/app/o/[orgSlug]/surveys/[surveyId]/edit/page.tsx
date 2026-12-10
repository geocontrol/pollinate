import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { can } from "@pollinate/auth";
import { getSurvey } from "@pollinate/surveys";
import { Builder } from "@/components/builder/builder";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Edit survey" };

export default async function EditSurveyPage({
  params,
}: {
  params: Promise<{ orgSlug: string; surveyId: string }>;
}) {
  const { orgSlug, surveyId } = await params;
  const { organization, role } = await requirePermission(orgSlug, "survey:edit");
  const detail = await getSurvey(db, organization.id, surveyId);
  if (!detail) notFound();
  // No draft: the overview page offers "Edit", which starts one.
  if (!detail.draft) redirect(`/o/${orgSlug}/surveys/${surveyId}`);

  return (
    <>
      <div className="mb-6 flex items-center gap-2 text-sm text-stone-500">
        <Link href={`/o/${orgSlug}`} className="hover:text-stone-800">
          Surveys
        </Link>
        <span>/</span>
        <Link href={`/o/${orgSlug}/surveys/${surveyId}`} className="hover:text-stone-800">
          {detail.survey.title}
        </Link>
        <span>/</span>
        <span className="text-stone-800">Edit</span>
      </div>
      <Builder
        // Remount if the draft changes underneath (e.g. after publish + new draft).
        key={detail.draft.id}
        orgSlug={orgSlug}
        surveyId={surveyId}
        version={detail.draft.version}
        initialDefinition={detail.draft.definition}
        initialRevision={detail.draft.revision}
        canPublish={can(role, "survey:publish")}
      />
    </>
  );
}
