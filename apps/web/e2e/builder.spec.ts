import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { E2EState } from "./seed";

const state = JSON.parse(readFileSync(new URL("./.state.json", import.meta.url), "utf8")) as E2EState;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(state.adminEmail);
  await page.getByLabel("Password").fill(state.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
}

async function createSurvey(page: Page, title: string): Promise<string> {
  await page.goto(`/o/${state.orgSlug}`);
  await page.getByRole("button", { name: "New survey" }).click();
  await page.getByPlaceholder("Survey title").fill(title);
  await page.getByRole("button", { name: "Create" }).click();
  await page.waitForURL(/\/surveys\/[0-9a-f-]+\/edit$/);
  return page.url().replace(/\/edit$/, "");
}

const saved = (page: Page) => expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();

test("build a branching survey, preview both routes, publish and version", async ({ page }) => {
  await login(page);
  const surveyUrl = await createSurvey(page, `Team pulse ${state.suffix}`);
  const checks = page.locator("aside");

  // A new survey can't be published yet.
  await expect(checks.getByText("Survey has no questions")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish version 1" })).toBeDisabled();

  // Page 1: a required single-choice question.
  const page1 = page.getByRole("region", { name: "Page 1" });
  await page1.getByRole("button", { name: "+ Single choice" }).click();
  await page1.getByLabel("Question", { exact: true }).fill("What is your role?");
  await page1.getByLabel("Option 1", { exact: true }).fill("Manager");
  await page1.getByLabel("Option 2", { exact: true }).fill("Contractor");
  await page1.getByLabel("Required").check();

  // Page 2: a rating question.
  await page.getByRole("button", { name: "+ Add page" }).click();
  const page2 = page.getByRole("region", { name: "Page 2" });
  await page2.getByRole("button", { name: "+ Rating scale" }).click();
  await page2.getByLabel("Question", { exact: true }).fill("How satisfied are you?");

  // Rule on page 1: contractors end the survey.
  await page1.getByRole("button", { name: "+ Add a rule" }).click();
  const rule = page1.getByRole("listitem", { name: "Rule 1" });
  await rule.getByLabel("Value").selectOption({ label: "Contractor" });
  await rule.getByLabel("Then").selectOption("__end");
  await rule.getByLabel("Closing message").fill("Thanks, this survey is for employees.");

  await saved(page);
  await expect(checks.getByText("ready to publish")).toBeVisible();

  // Preview: the contractor route ends early with the closing message.
  await page.goto(`${surveyUrl}/preview`);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("This question is required");
  await page.getByLabel("Contractor").check();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Thanks, this survey is for employees.")).toBeVisible();

  // The manager route continues to page 2.
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByLabel("Manager").check();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("How satisfied are you?")).toBeVisible();
  await page.getByText("4", { exact: true }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Thank you — your response has been recorded.")).toBeVisible();

  // Publish.
  await page.goto(`${surveyUrl}/edit`);
  await page.getByRole("button", { name: "Publish version 1" }).click();
  await page.waitForURL(/\?published=1$/);
  await expect(page.getByText("Version 1 published.")).toBeVisible();
  await expect(page.getByText("Published", { exact: true }).first()).toBeVisible();

  // Editing again starts version 2 from version 1.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.waitForURL(/\/edit$/);
  await expect(page.getByText("Version 2 · draft")).toBeVisible();
  await expect(page.getByLabel("Survey title")).toHaveValue(`Team pulse ${state.suffix}`);
  await page.getByLabel("Survey title").fill(`Team pulse v2 ${state.suffix}`);
  await saved(page);

  await page.goto(surveyUrl);
  const versions = page.getByRole("table");
  await expect(versions.getByRole("row", { name: /v2 Draft/ })).toBeVisible();
  await expect(versions.getByRole("row", { name: /v1 Published/ })).toBeVisible();

  // Discarding the draft falls back to version 1.
  await page.getByRole("button", { name: "Discard draft" }).click();
  await page.getByRole("button", { name: "Yes, discard" }).click();
  await expect(versions.getByRole("row", { name: /v2/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();
});

test("shows issues inline and blocks publishing until fixed", async ({ page }) => {
  await login(page);
  await createSurvey(page, `Issues ${state.suffix}`);

  const page1 = page.getByRole("region", { name: "Page 1" });
  await page1.getByRole("button", { name: "+ Rating scale" }).click();
  await page1.getByLabel("From").fill("5");
  await page1.getByLabel("To").fill("5");

  const publish = page.getByRole("button", { name: "Publish version 1" });
  await expect(page1.getByText("Rating minimum must be less than the maximum")).toBeVisible();
  await expect(publish).toBeDisabled();

  await page1.getByLabel("From").fill("1");
  await expect(page.locator("aside").getByText("ready to publish")).toBeVisible();
  await expect(publish).toBeEnabled();
});

test("detects a concurrent edit instead of overwriting it", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await login(a);
  await login(b);
  const surveyUrl = await createSurvey(a, `Concurrent ${state.suffix}`);
  await b.goto(`${surveyUrl}/edit`);

  await a.getByLabel("Survey title").fill(`Edited by A ${state.suffix}`);
  await saved(a);

  await b.getByLabel("Survey title").fill(`Edited by B ${state.suffix}`);
  await expect(b.locator("main").getByRole("alert")).toContainText("changed elsewhere");
  await expect(b.getByRole("button", { name: "Reload" })).toBeVisible();

  await a.goto(surveyUrl);
  await expect(a.getByRole("heading", { name: `Edited by A ${state.suffix}` })).toBeVisible();
});
