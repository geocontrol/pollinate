import { and, desc, eq, isNotNull, isNull, max, sql } from "drizzle-orm";
import { surveys, surveyVersions, withTenant, type Db, type Tx } from "@pollinate/db";
import {
  hasBlockingIssues,
  safeParseSurveyDefinition,
  validateDefinition,
  type DefinitionIssue,
  type SurveyDefinition,
} from "@pollinate/engine";

export class SurveyError extends Error {
  override name = "SurveyError";
}

/** The draft changed since the caller loaded it (someone else saved). */
export class ConflictError extends SurveyError {
  override name = "ConflictError";
}

/** Publishing was refused because the definition has blocking issues. */
export class PublishBlockedError extends SurveyError {
  override name = "PublishBlockedError";
  constructor(readonly issues: DefinitionIssue[]) {
    super("Fix the errors in the survey before publishing");
  }
}

export function starterDefinition(title: string): SurveyDefinition {
  return { schemaVersion: 1, title, pages: [{ id: "page_1", questions: [], next: [] }] };
}

export interface DraftInfo {
  id: string;
  version: number;
  revision: number;
  definition: SurveyDefinition;
  updatedAt: Date;
}

export interface VersionSummary {
  id: string;
  version: number;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface SurveyDetail {
  survey: typeof surveys.$inferSelect;
  versions: VersionSummary[];
  draft: DraftInfo | null;
  latestPublished: (VersionSummary & { definition: SurveyDefinition }) | null;
}

export async function createSurvey(
  db: Db,
  input: { organizationId: string; title: string; createdBy: string },
): Promise<{ surveyId: string }> {
  const title = input.title.trim();
  if (!title) throw new SurveyError("Enter a survey title");
  return withTenant(db, input.organizationId, async (tx) => {
    const [survey] = await tx
      .insert(surveys)
      .values({ organizationId: input.organizationId, title, createdBy: input.createdBy })
      .returning({ id: surveys.id });
    await tx.insert(surveyVersions).values({
      organizationId: input.organizationId,
      surveyId: survey!.id,
      version: 1,
      definition: starterDefinition(title),
    });
    return { surveyId: survey!.id };
  });
}

export interface SurveyListItem {
  id: string;
  title: string;
  status: (typeof surveys.$inferSelect)["status"];
  updatedAt: Date;
  publishedVersion: number | null;
  hasDraft: boolean;
}

export async function listSurveys(db: Db, organizationId: string): Promise<SurveyListItem[]> {
  return withTenant(db, organizationId, (tx) =>
    tx
      .select({
        id: surveys.id,
        title: surveys.title,
        status: surveys.status,
        updatedAt: surveys.updatedAt,
        publishedVersion: sql<number | null>`max(${surveyVersions.version}) filter (where ${surveyVersions.publishedAt} is not null)`,
        hasDraft: sql<boolean>`bool_or(${surveyVersions.publishedAt} is null)`,
      })
      .from(surveys)
      .leftJoin(surveyVersions, eq(surveyVersions.surveyId, surveys.id))
      .groupBy(surveys.id)
      .orderBy(desc(surveys.updatedAt)),
  );
}

export async function getSurvey(db: Db, organizationId: string, surveyId: string): Promise<SurveyDetail | null> {
  if (!isUuid(surveyId)) return null;
  return withTenant(db, organizationId, async (tx) => {
    const [survey] = await tx.select().from(surveys).where(eq(surveys.id, surveyId));
    if (!survey) return null;
    const rows = await tx
      .select()
      .from(surveyVersions)
      .where(eq(surveyVersions.surveyId, surveyId))
      .orderBy(desc(surveyVersions.version));

    const draftRow = rows.find((r) => r.publishedAt === null);
    const publishedRow = rows.find((r) => r.publishedAt !== null);
    return {
      survey,
      versions: rows.map(({ id, version, publishedAt, updatedAt }) => ({ id, version, publishedAt, updatedAt })),
      draft: draftRow
        ? {
            id: draftRow.id,
            version: draftRow.version,
            revision: draftRow.revision,
            definition: draftRow.definition,
            updatedAt: draftRow.updatedAt,
          }
        : null,
      latestPublished: publishedRow
        ? {
            id: publishedRow.id,
            version: publishedRow.version,
            publishedAt: publishedRow.publishedAt,
            updatedAt: publishedRow.updatedAt,
            definition: publishedRow.definition,
          }
        : null,
    };
  });
}

export async function getVersion(
  db: Db,
  organizationId: string,
  surveyId: string,
  version: number,
): Promise<{ definition: SurveyDefinition; publishedAt: Date | null } | null> {
  if (!isUuid(surveyId) || !Number.isInteger(version)) return null;
  return withTenant(db, organizationId, async (tx) => {
    const [row] = await tx
      .select({ definition: surveyVersions.definition, publishedAt: surveyVersions.publishedAt })
      .from(surveyVersions)
      .where(and(eq(surveyVersions.surveyId, surveyId), eq(surveyVersions.version, version)));
    return row ?? null;
  });
}

/**
 * Saves the draft if nobody else has saved since `expectedRevision`.
 * Structural validity is enforced; semantic issues are allowed in drafts.
 */
export async function saveDraft(
  db: Db,
  input: { organizationId: string; surveyId: string; expectedRevision: number; definition: unknown },
): Promise<{ revision: number }> {
  const parsed = safeParseSurveyDefinition(input.definition);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new SurveyError(`Invalid survey definition: ${first?.path.join(".") || "root"}: ${first?.message}`);
  }
  const definition = parsed.data;
  assertSurveyId(input.surveyId);

  return withTenant(db, input.organizationId, async (tx) => {
    const [updated] = await tx
      .update(surveyVersions)
      .set({ definition, revision: sql`${surveyVersions.revision} + 1` })
      .where(
        and(
          eq(surveyVersions.surveyId, input.surveyId),
          isNull(surveyVersions.publishedAt),
          eq(surveyVersions.revision, input.expectedRevision),
        ),
      )
      .returning({ revision: surveyVersions.revision });

    if (!updated) {
      const draft = await findDraft(tx, input.surveyId);
      if (draft) throw new ConflictError("This draft was changed elsewhere. Reload to see the latest version.");
      throw new SurveyError("There is no draft to save. It may have been published or discarded.");
    }

    await tx
      .update(surveys)
      .set({ title: definition.title.trim() || "Untitled survey" })
      .where(eq(surveys.id, input.surveyId));
    return updated;
  });
}

/** Publishes the draft. Refuses if it has blocking issues or changed since `expectedRevision`. */
export async function publishDraft(
  db: Db,
  input: { organizationId: string; surveyId: string; expectedRevision: number; publishedBy: string },
): Promise<{ version: number }> {
  assertSurveyId(input.surveyId);
  return withTenant(db, input.organizationId, async (tx) => {
    const draft = await findDraft(tx, input.surveyId);
    if (!draft) throw new SurveyError("There is no draft to publish.");
    if (draft.revision !== input.expectedRevision) {
      throw new ConflictError("This draft was changed elsewhere. Reload before publishing.");
    }

    const issues = validateDefinition(draft.definition);
    if (hasBlockingIssues(issues)) throw new PublishBlockedError(issues);

    const [published] = await tx
      .update(surveyVersions)
      .set({ publishedAt: new Date(), publishedBy: input.publishedBy })
      .where(and(eq(surveyVersions.id, draft.id), eq(surveyVersions.revision, input.expectedRevision)))
      .returning({ version: surveyVersions.version });
    if (!published) throw new ConflictError("This draft was changed elsewhere. Reload before publishing.");

    await tx
      .update(surveys)
      .set({ status: sql`case when ${surveys.status} = 'draft' then 'active'::survey_status else ${surveys.status} end` })
      .where(eq(surveys.id, input.surveyId));
    return published;
  });
}

/** Returns the existing draft, or starts a new one from the latest published version. */
export async function ensureDraft(db: Db, organizationId: string, surveyId: string): Promise<{ version: number }> {
  assertSurveyId(surveyId);
  return withTenant(db, organizationId, async (tx) => {
    const existing = await findDraft(tx, surveyId);
    if (existing) return { version: existing.version };

    const [latest] = await tx
      .select()
      .from(surveyVersions)
      .where(and(eq(surveyVersions.surveyId, surveyId), isNotNull(surveyVersions.publishedAt)))
      .orderBy(desc(surveyVersions.version))
      .limit(1);
    if (!latest) throw new SurveyError("Survey not found");

    const [{ next } = { next: 0 }] = await tx
      .select({ next: max(surveyVersions.version) })
      .from(surveyVersions)
      .where(eq(surveyVersions.surveyId, surveyId));
    const [created] = await tx
      .insert(surveyVersions)
      .values({
        organizationId,
        surveyId,
        version: (next ?? 0) + 1,
        definition: latest.definition,
      })
      .onConflictDoNothing()
      .returning({ version: surveyVersions.version });
    // Lost a race with a concurrent ensureDraft: use theirs.
    if (!created) return { version: (await findDraft(tx, surveyId))!.version };
    return created;
  });
}

/** Deletes the draft. Only allowed once a published version exists to fall back on. */
export async function discardDraft(db: Db, organizationId: string, surveyId: string): Promise<void> {
  assertSurveyId(surveyId);
  await withTenant(db, organizationId, async (tx) => {
    const [published] = await tx
      .select({ id: surveyVersions.id })
      .from(surveyVersions)
      .where(and(eq(surveyVersions.surveyId, surveyId), isNotNull(surveyVersions.publishedAt)))
      .limit(1);
    if (!published) throw new SurveyError("A survey that has never been published has nothing to fall back to.");
    await tx
      .delete(surveyVersions)
      .where(and(eq(surveyVersions.surveyId, surveyId), isNull(surveyVersions.publishedAt)));
  });
}

async function findDraft(tx: Tx, surveyId: string) {
  const [draft] = await tx
    .select()
    .from(surveyVersions)
    .where(and(eq(surveyVersions.surveyId, surveyId), isNull(surveyVersions.publishedAt)));
  return draft ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(value: string): boolean {
  return UUID.test(value);
}

function assertSurveyId(surveyId: string): void {
  if (!isUuid(surveyId)) throw new SurveyError("Survey not found");
}
