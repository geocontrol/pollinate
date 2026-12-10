-- Published survey versions are frozen: responses reference them, so their
-- content must never change. Enforced here so no code path can bypass it.
-- Deletes are allowed (organisation/survey cascades); published_by may change
-- (it is set null when the publishing user is deleted).
CREATE FUNCTION survey_versions_freeze_published() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF OLD.published_at IS NOT NULL AND (
       NEW.definition IS DISTINCT FROM OLD.definition
    OR NEW.version IS DISTINCT FROM OLD.version
    OR NEW.survey_id IS DISTINCT FROM OLD.survey_id
    OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.published_at IS DISTINCT FROM OLD.published_at
    OR NEW.revision IS DISTINCT FROM OLD.revision
  ) THEN
    RAISE EXCEPTION 'survey version % is published and cannot be changed', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER survey_versions_freeze_published
  BEFORE UPDATE ON "survey_versions"
  FOR EACH ROW EXECUTE FUNCTION survey_versions_freeze_published();
