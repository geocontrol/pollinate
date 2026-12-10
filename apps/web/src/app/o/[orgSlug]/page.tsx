import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@pollinate/auth";
import { listSurveys } from "@pollinate/surveys";
import { StatusBadge } from "@/components/status-badge";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { NewSurveyForm } from "./new-survey-form";

export const metadata: Metadata = { title: "Surveys" };

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export default async function SurveysPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization, role } = await requirePermission(orgSlug, "survey:view");
  const rows = await listSurveys(db, organization.id);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-xl font-semibold">Surveys</h1>
        {can(role, "survey:edit") && <NewSurveyForm orgSlug={organization.slug} />}
      </div>

      {rows.length === 0 ? (
        <div className="card px-6 py-16 text-center">
          <p className="font-medium">No surveys yet</p>
          <p className="mt-1 text-sm text-stone-500">Surveys created in {organization.name} will appear here.</p>
        </div>
      ) : (
        <ul className="card divide-y divide-stone-100">
          {rows.map((s) => (
            <li key={s.id}>
              <Link
                href={`/o/${organization.slug}/surveys/${s.id}`}
                className="flex items-center gap-4 px-5 py-4 hover:bg-stone-50"
              >
                <span className="flex-1 font-medium">{s.title}</span>
                <span className="text-sm text-stone-500">
                  {s.publishedVersion ? `v${s.publishedVersion}` : "Unpublished"}
                  {s.publishedVersion && s.hasDraft ? " · draft in progress" : ""}
                </span>
                <span className="w-28 text-right text-sm text-stone-500">{date.format(s.updatedAt)}</span>
                <StatusBadge status={s.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
