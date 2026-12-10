"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { createSurveyAction } from "./surveys/actions";

export function NewSurveyForm({ orgSlug }: { orgSlug: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createSurveyAction.bind(null, orgSlug), undefined);

  if (!open) {
    return (
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        New survey
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <div>
        <label htmlFor="new-survey-title" className="sr-only">
          Survey title
        </label>
        <input
          id="new-survey-title"
          name="title"
          required
          autoFocus
          placeholder="Survey title"
          className="input w-64"
        />
      </div>
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Creating…" : "Create"}
      </button>
      <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
        Cancel
      </button>
      <div className="w-full">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
