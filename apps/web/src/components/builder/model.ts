import type { ComparisonOp, Question, QuestionType, SurveyDefinition } from "@pollinate/engine";

export const questionTypeLabels: Record<QuestionType, string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
  text: "Free text",
  rating: "Rating scale",
  number: "Number",
};

export const questionTypes = Object.keys(questionTypeLabels) as QuestionType[];

export const opLabels: Record<ComparisonOp, string> = {
  equals: "is",
  not_equals: "is not",
  includes: "includes",
  excludes: "does not include",
  gt: "is greater than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  answered: "is answered",
  not_answered: "is not answered",
};

/** Short random ids. Stable once created; never shown to analysts. */
export function newId(prefix: "p" | "q" | "o"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}_${Array.from(bytes, (b) => (b % 36).toString(36)).join("")}`;
}

export function newQuestion(type: QuestionType): Question {
  const base = { id: newId("q"), prompt: "", required: false };
  switch (type) {
    case "single_choice":
      return {
        ...base,
        type,
        display: "radio",
        options: [
          { id: newId("o"), label: "Option 1" },
          { id: newId("o"), label: "Option 2" },
        ],
      };
    case "multiple_choice":
      return {
        ...base,
        type,
        options: [
          { id: newId("o"), label: "Option 1" },
          { id: newId("o"), label: "Option 2" },
        ],
      };
    case "text":
      return { ...base, type, multiline: false };
    case "rating":
      return { ...base, type, min: 1, max: 5 };
    case "number":
      return { ...base, type, integer: false };
  }
}

/** Converts a question to another type, keeping everything that still applies. */
export function changeQuestionType(q: Question, type: QuestionType): Question {
  if (q.type === type) return q;
  const fresh = newQuestion(type);
  const kept = { id: q.id, prompt: q.prompt, description: q.description, required: q.required, visibleWhen: q.visibleWhen };
  const options = "options" in q && "options" in fresh ? { options: q.options } : {};
  return { ...fresh, ...kept, ...options } as Question;
}

export interface QuestionRef {
  question: Question;
  pageIndex: number;
  /** 1-based number shown as Q{number}. */
  number: number;
}

/** Every question in survey order, with its builder number. */
export function indexQuestions(def: SurveyDefinition): QuestionRef[] {
  let n = 0;
  return def.pages.flatMap((page, pageIndex) =>
    page.questions.map((question) => ({ question, pageIndex, number: ++n })),
  );
}

export function questionSummary(ref: QuestionRef, max = 48): string {
  const prompt = ref.question.prompt.trim() || "Untitled question";
  return `Q${ref.number} · ${prompt.length > max ? `${prompt.slice(0, max - 1)}…` : prompt}`;
}

/** Questions a condition may depend on: those the respondent has answered by that point. */
export function questionsBefore(
  refs: QuestionRef[],
  scope: { kind: "question"; questionId: string } | { kind: "page"; pageIndex: number } | { kind: "rule"; pageIndex: number },
): QuestionRef[] {
  switch (scope.kind) {
    case "question": {
      const self = refs.find((r) => r.question.id === scope.questionId);
      return self ? refs.filter((r) => r.number < self.number) : [];
    }
    case "page":
      return refs.filter((r) => r.pageIndex < scope.pageIndex);
    case "rule":
      return refs.filter((r) => r.pageIndex <= scope.pageIndex);
  }
}
