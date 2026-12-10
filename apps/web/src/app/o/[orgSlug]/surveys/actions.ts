"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, ForbiddenError, getOrgAccess, type Permission } from "@pollinate/auth";
import type { DefinitionIssue } from "@pollinate/engine";
import {
  ConflictError,
  createSurvey,
  discardDraft,
  ensureDraft,
  publishDraft,
  PublishBlockedError,
  saveDraft,
  SurveyError,
} from "@pollinate/surveys";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { str, type FormState } from "@/lib/form";

/** Server actions are public endpoints: each one checks access itself. */
async function requireOrg(orgSlug: string, permission: Permission) {
  const user = await requireUser();
  const access = await getOrgAccess(db, user.id, orgSlug);
  if (!access || !can(access.role, permission)) throw new ForbiddenError("You don't have permission to do that");
  return { user, organizationId: access.organization.id };
}

function knownError(err: unknown): string | null {
  return err instanceof SurveyError || err instanceof ForbiddenError ? err.message : null;
}

export async function createSurveyAction(orgSlug: string, _prev: FormState, form: FormData): Promise<FormState> {
  let surveyId: string;
  try {
    const { user, organizationId } = await requireOrg(orgSlug, "survey:edit");
    ({ surveyId } = await createSurvey(db, { organizationId, title: str(form, "title"), createdBy: user.id }));
  } catch (err) {
    const message = knownError(err);
    if (message) return { error: message };
    throw err;
  }
  redirect(`/o/${orgSlug}/surveys/${surveyId}/edit`);
}

export type SaveResult = { ok: true; revision: number } | { ok: false; conflict: boolean; error: string };

export async function saveDraftAction(
  orgSlug: string,
  surveyId: string,
  expectedRevision: number,
  definition: unknown,
): Promise<SaveResult> {
  try {
    const { organizationId } = await requireOrg(orgSlug, "survey:edit");
    const { revision } = await saveDraft(db, { organizationId, surveyId, expectedRevision, definition });
    return { ok: true, revision };
  } catch (err) {
    const message = knownError(err);
    if (message) return { ok: false, conflict: err instanceof ConflictError, error: message };
    throw err;
  }
}

export type PublishResult = { ok: true; version: number } | { ok: false; error: string; issues?: DefinitionIssue[] };

export async function publishAction(orgSlug: string, surveyId: string, expectedRevision: number): Promise<PublishResult> {
  try {
    const { user, organizationId } = await requireOrg(orgSlug, "survey:publish");
    const { version } = await publishDraft(db, { organizationId, surveyId, expectedRevision, publishedBy: user.id });
    revalidatePath(`/o/${orgSlug}`, "layout");
    return { ok: true, version };
  } catch (err) {
    if (err instanceof PublishBlockedError) return { ok: false, error: err.message, issues: err.issues };
    const message = knownError(err);
    if (message) return { ok: false, error: message };
    throw err;
  }
}

/** Opens the builder, starting a new draft from the latest published version if needed. */
export async function editSurveyAction(orgSlug: string, surveyId: string): Promise<void> {
  const { organizationId } = await requireOrg(orgSlug, "survey:edit");
  await ensureDraft(db, organizationId, surveyId);
  redirect(`/o/${orgSlug}/surveys/${surveyId}/edit`);
}

export async function discardDraftAction(orgSlug: string, surveyId: string, _prev: FormState): Promise<FormState> {
  try {
    const { organizationId } = await requireOrg(orgSlug, "survey:edit");
    await discardDraft(db, organizationId, surveyId);
  } catch (err) {
    const message = knownError(err);
    if (message) return { error: message };
    throw err;
  }
  revalidatePath(`/o/${orgSlug}/surveys/${surveyId}`);
  return { success: "Draft discarded." };
}
