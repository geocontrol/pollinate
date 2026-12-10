"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SurveyDefinition } from "@pollinate/engine";
import type { SaveResult } from "@/app/o/[orgSlug]/surveys/actions";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict";

const DEBOUNCE_MS = 800;

/**
 * Saves the definition shortly after each change. Saves never overlap: a
 * change made during a save is picked up by a follow-up save. A conflict
 * (someone else saved) stops autosaving until the page is reloaded.
 */
export function useAutosave(
  definition: SurveyDefinition,
  initialRevision: number,
  save: (revision: number, definition: SurveyDefinition) => Promise<SaveResult>,
) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [error, setError] = useState<string | null>(null);
  const revision = useRef(initialRevision);
  const latest = useRef(definition);
  const savedVersion = useRef(definition);
  const inflight = useRef<Promise<void> | null>(null);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  latest.current = definition;

  const run = useCallback(async (): Promise<void> => {
    if (stopped.current) return;
    if (inflight.current) {
      await inflight.current;
      return run();
    }
    const snapshot = latest.current;
    if (snapshot === savedVersion.current) {
      setStatus("saved");
      return;
    }
    setStatus("saving");
    let succeeded = false;
    inflight.current = (async () => {
      try {
        const result = await save(revision.current, snapshot);
        if (result.ok) {
          succeeded = true;
          revision.current = result.revision;
          savedVersion.current = snapshot;
          setError(null);
          setStatus(latest.current === snapshot ? "saved" : "unsaved");
        } else {
          setError(result.error);
          if (result.conflict) {
            stopped.current = true;
            setStatus("conflict");
          } else {
            setStatus("error");
          }
        }
      } catch {
        setError("Couldn't save. Check your connection; we'll retry on your next change.");
        setStatus("error");
      } finally {
        inflight.current = null;
      }
    })();
    await inflight.current;
    // Changes made while saving get their own save. After a failure, wait for
    // the next edit instead of retrying in a loop.
    if (succeeded && !stopped.current && latest.current !== savedVersion.current) return run();
  }, [save]);

  useEffect(() => {
    if (definition === savedVersion.current) return;
    if (!stopped.current) setStatus("unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [definition, run]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== savedVersion.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  /** Saves immediately; resolves to the saved revision, or null if saving failed. */
  const flush = useCallback(async (): Promise<number | null> => {
    clearTimeout(timer.current);
    await run();
    return !stopped.current && latest.current === savedVersion.current ? revision.current : null;
  }, [run]);

  return { status, error, flush };
}
