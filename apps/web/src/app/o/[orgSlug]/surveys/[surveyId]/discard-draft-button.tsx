"use client";

import { useActionState, useState } from "react";
import { discardDraftAction } from "../actions";

export function DiscardDraftButton({ orgSlug, surveyId }: { orgSlug: string; surveyId: string }) {
  const [state, action, pending] = useActionState(discardDraftAction.bind(null, orgSlug, surveyId), undefined);
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button type="button" className="btn-danger" onClick={() => setConfirming(true)}>
        Discard draft
      </button>
    );
  }
  return (
    <form action={action} className="flex items-center gap-2 text-sm">
      <span className="text-stone-600">Discard all unpublished changes?</span>
      <button type="submit" disabled={pending} className="btn-danger font-semibold">
        Yes, discard
      </button>
      <button type="button" className="btn-secondary px-2 py-1" onClick={() => setConfirming(false)}>
        Cancel
      </button>
      {state?.error && <span className="text-red-700">{state.error}</span>}
    </form>
  );
}
