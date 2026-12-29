-- PostgreSQL delivers the signal only after commit and coalesces duplicate signals
-- in a transaction, including catalogue imports.
CREATE FUNCTION notify_studio_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('studio_catalog', '');
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER services_changed
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON services
FOR EACH STATEMENT EXECUTE FUNCTION notify_studio_catalog();
