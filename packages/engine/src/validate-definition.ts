import { comparisonsIn } from "./conditions";
import type { Comparison, ComparisonOp, Condition, Question, QuestionType, SurveyDefinition } from "./schema";

export type DefinitionIssueCode =
  | "no_questions"
  | "empty_page"
  | "duplicate_page_id"
  | "duplicate_question_id"
  | "duplicate_option_id"
  | "invalid_bounds"
  | "unknown_question_reference"
  | "forward_reference"
  | "self_reference"
  | "operator_not_supported"
  | "missing_value"
  | "unexpected_value"
  | "invalid_value"
  | "unknown_option_reference"
  | "unknown_skip_target"
  | "backward_skip"
  | "unreachable_rule"
  | "unreachable_page";

/**
 * Where an issue lives, so the builder can show it next to the right element.
 * `part` narrows it within a page or question.
 */
export interface IssueTarget {
  pageId?: string;
  questionId?: string;
  part?: "visibility" | "rule" | "options" | "settings";
  /** Index into page.next when part is "rule". */
  ruleIndex?: number;
}

export interface DefinitionIssue {
  severity: "error" | "warning";
  code: DefinitionIssueCode;
  message: string;
  /** Human-readable location using builder numbering, e.g. "Page 2 › Q3 › visibility". */
  location: string;
  target: IssueTarget;
}

/** Operators allowed per question type. */
export const operatorsForType: Record<QuestionType, readonly ComparisonOp[]> = {
  single_choice: ["equals", "not_equals", "answered", "not_answered"],
  multiple_choice: ["includes", "excludes", "answered", "not_answered"],
  text: ["equals", "not_equals", "answered", "not_answered"],
  rating: ["equals", "not_equals", "gt", "gte", "lt", "lte", "answered", "not_answered"],
  number: ["equals", "not_equals", "gt", "gte", "lt", "lte", "answered", "not_answered"],
};

interface QuestionInfo {
  question: Question;
  pageIndex: number;
  /** Position across the whole survey (0-based); shown to users as Q{order+1}. */
  order: number;
}

interface Where {
  location: string;
  target: IssueTarget;
}

type AddIssue = (severity: DefinitionIssue["severity"], code: DefinitionIssueCode, where: Where, message: string) => void;

/**
 * Semantic checks run before a survey version can be published. Errors block
 * publishing; warnings are shown in the builder but do not.
 *
 * Guarantees for a definition with no errors:
 *  - conditions only reference questions that come earlier in the survey;
 *  - skip_to rules only jump forward, so a path always terminates;
 *  - every referenced question, option and page exists.
 */
export function validateDefinition(survey: SurveyDefinition): DefinitionIssue[] {
  const issues: DefinitionIssue[] = [];
  const add: AddIssue = (severity, code, where, message) =>
    issues.push({ severity, code, message, location: where.location, target: where.target });

  // --- Index pages and questions, checking id uniqueness -------------------
  const pageIndex = new Map<string, number>();
  const questions = new Map<string, QuestionInfo>();
  let order = 0;
  const pageLabel = (pi: number) => `Page ${pi + 1}`;

  survey.pages.forEach((page, pi) => {
    const pageWhere: Where = { location: pageLabel(pi), target: { pageId: page.id } };
    if (pageIndex.has(page.id)) add("error", "duplicate_page_id", pageWhere, "Page id is used more than once");
    else pageIndex.set(page.id, pi);

    if (page.questions.length === 0) add("warning", "empty_page", pageWhere, "Page has no questions");

    for (const q of page.questions) {
      const qWhere = (part?: IssueTarget["part"]): Where => ({
        location: `${pageLabel(pi)} › Q${order + 1}${part ? ` › ${part}` : ""}`,
        target: { pageId: page.id, questionId: q.id, part },
      });
      if (questions.has(q.id)) {
        add("error", "duplicate_question_id", qWhere(), "Question id is used more than once");
        order++;
        continue;
      }
      const where = { options: qWhere("options"), settings: qWhere("settings") };
      questions.set(q.id, { question: q, pageIndex: pi, order: order++ });

      if (q.type === "single_choice" || q.type === "multiple_choice") {
        const seen = new Set<string>();
        for (const o of q.options) {
          if (seen.has(o.id)) add("error", "duplicate_option_id", where.options, "An option id is used more than once");
          seen.add(o.id);
        }
      }
      checkBounds(q, where.settings, add);
    }
  });

  if (questions.size === 0) add("error", "no_questions", { location: "Survey", target: {} }, "Survey has no questions");

  const questionLabel = (id: string) => {
    const info = questions.get(id);
    return info ? `Q${info.order + 1}` : "a deleted question";
  };

  // --- Conditions ----------------------------------------------------------
  /**
   * `isAllowed` decides whether a referenced question is early enough to be
   * used by this condition.
   */
  const checkCondition = (
    condition: Condition,
    where: Where,
    isAllowed: (ref: QuestionInfo) => boolean,
    selfId?: string,
  ) => {
    for (const cmp of comparisonsIn(condition)) {
      const ref = questions.get(cmp.question);
      if (!ref) {
        add("error", "unknown_question_reference", where, "Condition refers to a question that no longer exists");
        continue;
      }
      if (cmp.question === selfId) {
        add("error", "self_reference", where, "A question's visibility cannot depend on itself");
        continue;
      }
      if (!isAllowed(ref)) {
        add(
          "error",
          "forward_reference",
          where,
          `Condition refers to ${questionLabel(cmp.question)}, which is not answered before this point`,
        );
        continue;
      }
      checkComparison(cmp, ref, where, add);
    }
  };

  survey.pages.forEach((page, pi) => {
    if (page.visibleWhen) {
      checkCondition(
        page.visibleWhen,
        { location: `${pageLabel(pi)} › visibility`, target: { pageId: page.id, part: "visibility" } },
        (ref) => ref.pageIndex < pi,
      );
    }

    for (const q of page.questions) {
      if (!q.visibleWhen) continue;
      const self = questions.get(q.id);
      if (!self || self.question !== q) continue;
      checkCondition(
        q.visibleWhen,
        {
          location: `${pageLabel(pi)} › Q${self.order + 1} › visibility`,
          target: { pageId: page.id, questionId: q.id, part: "visibility" },
        },
        (ref) => ref.order < self.order,
        q.id,
      );
    }

    let unconditionalSeen = false;
    page.next.forEach((rule, ri) => {
      const ruleWhere: Where = {
        location: `${pageLabel(pi)} › rule ${ri + 1}`,
        target: { pageId: page.id, part: "rule", ruleIndex: ri },
      };
      if (unconditionalSeen) {
        add("warning", "unreachable_rule", ruleWhere, "An earlier rule always matches, so this rule never runs");
      }
      if (isUnconditional(rule.when)) unconditionalSeen = true;
      if (rule.when) checkCondition(rule.when, ruleWhere, (ref) => ref.pageIndex <= pi);

      if (rule.then.action === "skip_to") {
        const target = pageIndex.get(rule.then.target);
        if (target === undefined) {
          add("error", "unknown_skip_target", ruleWhere, "Skips to a page that no longer exists");
        } else if (target <= pi) {
          add("error", "backward_skip", ruleWhere, `Can only skip forward, but ${pageLabel(target)} is not after this page`);
        }
      }
    });
  });

  // --- Reachability (static, conservative) --------------------------------
  // Only meaningful when skip targets are valid; otherwise errors already exist.
  if (!issues.some((i) => i.code === "unknown_skip_target" || i.code === "backward_skip")) {
    const reachable = survey.pages.map((_, i) => i === 0);
    survey.pages.forEach((page, pi) => {
      if (!reachable[pi]) return;
      // A conditionally visible page may be skipped entirely, so the next page
      // is reachable regardless of its rules.
      let canFallThrough = page.visibleWhen !== undefined;
      let blocked = false;
      for (const rule of page.next) {
        if (blocked) break;
        if (rule.then.action === "skip_to") reachable[pageIndex.get(rule.then.target)!] = true;
        if (isUnconditional(rule.when)) blocked = true;
      }
      if (!blocked) canFallThrough = true;
      if (canFallThrough && pi + 1 < survey.pages.length) reachable[pi + 1] = true;
    });
    survey.pages.forEach((page, pi) => {
      if (!reachable[pi]) {
        add(
          "warning",
          "unreachable_page",
          { location: pageLabel(pi), target: { pageId: page.id } },
          "No respondent can ever reach this page",
        );
      }
    });
  }

  return issues;
}

export function hasBlockingIssues(issues: DefinitionIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}

function isUnconditional(when: Condition | undefined): boolean {
  return when === undefined || ("all" in when && when.all.length === 0);
}

function checkBounds(q: Question, where: Where, add: AddIssue) {
  if (q.type === "multiple_choice") {
    const { minSelections: min, maxSelections: max } = q;
    if (min !== undefined && max !== undefined && min > max) {
      add("error", "invalid_bounds", where, "Minimum selections is greater than maximum selections");
    }
    if (min !== undefined && min > q.options.length) {
      add("error", "invalid_bounds", where, "Minimum selections is greater than the number of options");
    }
  } else if (q.type === "rating") {
    if (q.min >= q.max) add("error", "invalid_bounds", where, "Rating minimum must be less than the maximum");
  } else if (q.type === "number") {
    if (q.min !== undefined && q.max !== undefined && q.min > q.max) {
      add("error", "invalid_bounds", where, "Minimum is greater than maximum");
    }
  }
}

function checkComparison(cmp: Comparison, ref: QuestionInfo, where: Where, add: AddIssue) {
  const { question } = ref;
  const label = `Q${ref.order + 1}`;
  if (!operatorsForType[question.type].includes(cmp.op)) {
    add("error", "operator_not_supported", where, `'${cmp.op}' cannot be used with ${label}'s question type`);
    return;
  }

  if (cmp.op === "answered" || cmp.op === "not_answered") {
    if (cmp.value !== undefined) add("error", "unexpected_value", where, `'${cmp.op}' takes no value`);
    return;
  }
  if (cmp.value === undefined) {
    add("error", "missing_value", where, `Condition on ${label} needs a value`);
    return;
  }

  switch (question.type) {
    case "single_choice":
    case "multiple_choice":
      if (typeof cmp.value !== "string" || !question.options.some((o) => o.id === cmp.value)) {
        add("error", "unknown_option_reference", where, `Condition refers to an option ${label} no longer has`);
      }
      return;
    case "text":
      if (typeof cmp.value !== "string") add("error", "invalid_value", where, "Expected a text value");
      return;
    case "rating":
    case "number":
      if (typeof cmp.value !== "number") add("error", "invalid_value", where, "Expected a numeric value");
      return;
  }
}
