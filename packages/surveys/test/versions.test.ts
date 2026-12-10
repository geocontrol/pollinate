import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, organizations, surveyVersions, users, withTenant } from "@pollinate/db";
import type { SurveyDefinition } from "@pollinate/engine";
import {
  ConflictError,
  createSurvey,
  discardDraft,
  ensureDraft,
  getSurvey,
  getVersion,
  listSurveys,
  publishDraft,
  PublishBlockedError,
  saveDraft,
  SurveyError,
} from "../src/index";

// Runs as the restricted app role against the dev database (see README).
const APP_URL = process.env.DATABASE_URL ?? "postgres://pollinate_app:pollinate_app@localhost:5432/pollinate";

const publishable = (title: string): SurveyDefinition => ({
  schemaVersion: 1,
  title,
  pages: [
    {
      id: "p1",
      questions: [{ id: "q1", type: "text", prompt: "Anything to add?", required: false, multiline: true }],
      next: [],
    },
  ],
});

describe("survey versioning", () => {
  const { db, pool } = createDb(APP_URL);
  const suffix = randomUUID().slice(0, 8);
  let orgId: string;
  let otherOrgId: string;
  let userId: string;

  beforeAll(async () => {
    [{ id: orgId }, { id: otherOrgId }] = (await db
      .insert(organizations)
      .values([
        { slug: `sv-${suffix}`, name: "Surveys Org" },
        { slug: `sv-other-${suffix}`, name: "Other Org" },
      ])
      .returning({ id: organizations.id })) as [{ id: string }, { id: string }];
    [{ id: userId }] = (await db
      .insert(users)
      .values({ email: `sv-${suffix}@example.com` })
      .returning({ id: users.id })) as [{ id: string }];
  });

  afterAll(async () => {
    await db.delete(organizations).where(eq(organizations.id, orgId));
    await db.delete(organizations).where(eq(organizations.id, otherOrgId));
    await db.delete(users).where(eq(users.id, userId));
    await pool.end();
  });

  const newSurvey = async (title = "Staff survey") =>
    (await createSurvey(db, { organizationId: orgId, title, createdBy: userId })).surveyId;

  it("creates a survey with an empty draft v1", async () => {
    const surveyId = await newSurvey();
    const detail = await getSurvey(db, orgId, surveyId);
    expect(detail?.survey.status).toBe("draft");
    expect(detail?.draft).toMatchObject({ version: 1, revision: 1 });
    expect(detail?.draft?.definition.pages).toHaveLength(1);
    expect(detail?.latestPublished).toBeNull();
  });

  it("rejects an empty title", async () => {
    await expect(createSurvey(db, { organizationId: orgId, title: "  ", createdBy: userId })).rejects.toThrow(
      SurveyError,
    );
  });

  it("saves drafts with optimistic concurrency and mirrors the title", async () => {
    const surveyId = await newSurvey();
    const { revision } = await saveDraft(db, {
      organizationId: orgId,
      surveyId,
      expectedRevision: 1,
      definition: publishable("Renamed"),
    });
    expect(revision).toBe(2);
    expect((await getSurvey(db, orgId, surveyId))?.survey.title).toBe("Renamed");

    // A second editor still on revision 1 is refused.
    await expect(
      saveDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, definition: publishable("Stale") }),
    ).rejects.toThrow(ConflictError);
  });

  it("rejects structurally invalid definitions but allows semantic issues in drafts", async () => {
    const surveyId = await newSurvey();
    await expect(
      saveDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, definition: { schemaVersion: 1 } }),
    ).rejects.toThrow(/Invalid survey definition/);

    const withForwardRef = publishable("Draft with issues");
    withForwardRef.pages[0]!.questions[0]!.visibleWhen = { question: "q_later", op: "answered" };
    await expect(
      saveDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, definition: withForwardRef }),
    ).resolves.toEqual({ revision: 2 });
  });

  it("refuses to publish a draft with blocking issues", async () => {
    const surveyId = await newSurvey(); // starter has no questions
    const err = await publishDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, publishedBy: userId })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PublishBlockedError);
    expect((err as PublishBlockedError).issues.map((i) => i.code)).toContain("no_questions");
  });

  it("publishes, freezes the version, and starts the next draft from it", async () => {
    const surveyId = await newSurvey();
    await saveDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, definition: publishable("V1") });
    await expect(
      publishDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, publishedBy: userId }),
    ).rejects.toThrow(ConflictError);
    expect(await publishDraft(db, { organizationId: orgId, surveyId, expectedRevision: 2, publishedBy: userId })).toEqual({
      version: 1,
    });

    const afterPublish = await getSurvey(db, orgId, surveyId);
    expect(afterPublish?.survey.status).toBe("active");
    expect(afterPublish?.draft).toBeNull();
    expect(afterPublish?.latestPublished?.version).toBe(1);

    // No more saving to v1.
    await expect(
      saveDraft(db, { organizationId: orgId, surveyId, expectedRevision: 2, definition: publishable("Sneaky") }),
    ).rejects.toThrow(/no draft/);

    // The database itself refuses changes to a published version.
    await expect(
      withTenant(db, orgId, (tx) =>
        tx.update(surveyVersions).set({ definition: publishable("Hacked") }).where(eq(surveyVersions.surveyId, surveyId)),
      ),
    ).rejects.toSatisfy((e: Error & { cause?: Error }) => /is published and cannot be changed/.test(e.cause?.message ?? e.message));

    expect(await ensureDraft(db, orgId, surveyId)).toEqual({ version: 2 });
    expect(await ensureDraft(db, orgId, surveyId)).toEqual({ version: 2 }); // idempotent
    const withDraft = await getSurvey(db, orgId, surveyId);
    expect(withDraft?.draft).toMatchObject({ version: 2, revision: 1 });
    expect(withDraft?.draft?.definition.title).toBe("V1");

    await discardDraft(db, orgId, surveyId);
    expect((await getSurvey(db, orgId, surveyId))?.draft).toBeNull();
    expect((await getVersion(db, orgId, surveyId, 1))?.definition.title).toBe("V1");
  });

  it("will not discard the only version of a never-published survey", async () => {
    const surveyId = await newSurvey();
    await expect(discardDraft(db, orgId, surveyId)).rejects.toThrow(/never been published/);
  });

  it("lists surveys with their published version and draft state", async () => {
    const surveyId = await newSurvey("Listed");
    await saveDraft(db, { organizationId: orgId, surveyId, expectedRevision: 1, definition: publishable("Listed") });
    await publishDraft(db, { organizationId: orgId, surveyId, expectedRevision: 2, publishedBy: userId });
    await ensureDraft(db, orgId, surveyId);
    const item = (await listSurveys(db, orgId)).find((s) => s.id === surveyId);
    expect(item).toMatchObject({ title: "Listed", status: "active", publishedVersion: 1, hasDraft: true });
  });

  it("keeps surveys within their organisation", async () => {
    const surveyId = await newSurvey();
    expect(await getSurvey(db, otherOrgId, surveyId)).toBeNull();
    expect(await listSurveys(db, otherOrgId)).toEqual([]);
    await expect(
      saveDraft(db, { organizationId: otherOrgId, surveyId, expectedRevision: 1, definition: publishable("X") }),
    ).rejects.toThrow(/no draft/);
  });

  it("treats malformed ids as not found", async () => {
    expect(await getSurvey(db, orgId, "not-a-uuid")).toBeNull();
    await expect(ensureDraft(db, orgId, "not-a-uuid")).rejects.toThrow("Survey not found");
  });
});
