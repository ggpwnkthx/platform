-- Platform 0.10.0. Run once, as the database administrator, in a database where
-- 0005_dashboard_widgets.sql has been applied. It raises the version the marker holds and adds
-- the jobs: work that a process outside PostgreSQL claims and does. A handler is such a
-- process, named; a pipeline is steps in an order, each naming the handler that does it; a run
-- is one start of a pipeline; a job is one step of a run, waiting in the queue until a handler
-- claims it; and an attempt is what one claim of one job did.
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0006_jobs.sql
--
-- A failure rolls back the transaction. There is no down migration.
DO $$
BEGIN
  IF (SELECT version FROM platform.installation) <> '0.9.0' THEN
    RAISE EXCEPTION 'This migration upgrades an installation of 0.9.0, and this one is at %.',
      (SELECT version FROM platform.installation);
  END IF;
END $$;
SET ROLE platform_core;
ALTER TABLE platform.installation DROP CONSTRAINT installation_version_check;
UPDATE platform.installation SET version = '0.10.0';
ALTER TABLE platform.installation ADD CONSTRAINT installation_version_check
  CHECK (version = '0.10.0');

-- ---------------------------------------------------------------------------------------
-- Jobs: work handed to a process outside PostgreSQL.
--
-- The scheduler runs SQL in the database, as the role that scheduled it. A job is the other
-- half of that: a unit of work the database keeps until something outside it claims the row
-- and does what the row says. What a handler does is its own — it may read a file, call a
-- service, write rows — so nothing here says what a job comes to; what is kept is what a
-- handler needs to take work safely and to be told apart from another handler's work:
--
--   * a job is claimed, not taken: platform.claim_jobs locks the rows it hands out, so two
--     handlers are never given the same job, and a claim that is not renewed runs out, so a
--     handler that dies does not hold its work for ever;
--   * a step that fails is tried again, later, up to the attempts its handler was made with,
--     and is dead when they are spent; what each attempt did is kept in platform.job_runs;
--   * a step is queued when every step it comes after is done, and is given what it says it
--     is given: the run's payload, or the parts of the earlier steps' results it names;
--   * a run may be named by the one who starts it, so that starting it again under that name
--     is the same run and not a second one.
--
-- The rules are PostgreSQL's own, asked of PostgreSQL's own privilege functions, as every
-- other table of the platform's asks them:
--
--   * a handler is run by the members of the role it names as its runner, by the one who made
--     it, and by an operator; a pipeline is seen by its maker, by those it is shared with, by
--     an operator, and by whoever may run one of the handlers it names — for a handler must
--     read the pipeline it is given work from;
--   * a run is started by those who may see the pipeline; a job is claimed, renewed and
--     finished by whoever may run its handler, and by an operator;
--   * a job is what it was made: only its state, its attempts, its claim, its result and its
--     error may change, and a job that has ended is ended.
--
-- What a handler says of its own work is its own word: a handler runs as its own role, with
-- that role's grants and row policies, and nothing here lets it do what that role may not.
-- A role that may run a handler may say anything of that handler's jobs, as a person may
-- write anything in a table they may write.
--
-- Two tables keep no versions, and that is deliberate: platform.job_queue and platform.job_runs
-- are written over and over, by the second, and a version of every claim and every attempt
-- would be a history of nothing. What is versioned is what a person made — the handlers and
-- the pipelines — so that what a handler was, and what a pipeline was, may be read after.
--
-- Nothing here makes a role able to connect, and nothing here names the group whose members
-- run handlers: deploy/sql/handlers.sql makes platform_handlers, and a handler's runner is
-- any role its maker may name. Where that role does not exist yet, nobody may run the
-- handler, and that is all.

-- ---------------------------------------------------------------------------------------
-- Handlers: the processes that claim work.

-- May the caller name this role as a handler's runner? Its own members may; an operator may
-- name any role but the platform's own groups and PUBLIC, which are everybody's, and would
-- make the handler's work everybody's to claim.
CREATE FUNCTION platform.may_name_runner(p_runner text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR (p_runner <> 'public'
          AND p_runner NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_runner))
$$;

CREATE TABLE platform.handlers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  -- The role whose members may claim what this handler is given: a group, by name.
  runner text NOT NULL DEFAULT session_user,
  -- How long a claim holds before another may take the job, and how many attempts a job has.
  lease interval NOT NULL DEFAULT interval '5 minutes',
  attempts integer NOT NULL DEFAULT 3,
  notes text,
  CONSTRAINT handlers_name_check CHECK (name ~ '^[a-z][a-z0-9_]{0,63}$'),
  CONSTRAINT handlers_runner_check CHECK (octet_length(runner) BETWEEN 1 AND 63),
  CONSTRAINT handlers_lease_check CHECK (lease BETWEEN interval '1 second' AND interval '1 day'),
  CONSTRAINT handlers_attempts_check CHECK (attempts BETWEEN 1 AND 20),
  CONSTRAINT handlers_notes_check CHECK (notes IS NULL OR octet_length(notes) <= 1024),
  -- A handler is addressed by its name — a pipeline names it, a job carries it — so one name
  -- is one handler for the whole database, and not one for each of its makers.
  CONSTRAINT handlers_name_key UNIQUE (name)
);
COMMENT ON TABLE platform.handlers IS
  'The processes outside PostgreSQL that claim work: what each is called, who may run it, how long a claim holds and how many attempts a job has.';
SELECT platform.keep_versions('platform.handlers');
ALTER TABLE platform.handlers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.handlers FORCE ROW LEVEL SECURITY;

-- The rule is written out here, and not asked of platform.may_run_handler, which reads this
-- table: a policy may not read the table it is on.
CREATE POLICY handlers_read ON platform.handlers FOR SELECT TO platform_users
  USING (created_by = session_user OR platform.is_operator() OR platform.layout_shared(runner));
-- The stamp has already said who made the row when this is asked.
CREATE POLICY handlers_insert ON platform.handlers FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_name_runner(runner));
-- The check runs on the new row too: a handler cannot be moved to a runner its writer could
-- not have named, nor taken out of an operator's sight.
CREATE POLICY handlers_update ON platform.handlers FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.may_name_runner(runner));
CREATE POLICY handlers_delete ON platform.handlers FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- Twenty handlers of one maker: enough for the work a person hands out, and few enough that
-- the table is not somewhere to keep data.
CREATE FUNCTION platform.handler_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.handlers WHERE created_by = session_user) >= 20 THEN
    RAISE EXCEPTION 'A person may keep twenty handlers, and no more.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_handler_limit BEFORE INSERT ON platform.handlers
  FOR EACH ROW EXECUTE FUNCTION platform.handler_limit();

-- May the caller run this handler? An operator may run any; anyone else may run the ones they
-- made and the ones whose runner they are a member of. A handler that is not there, or is not
-- theirs to see, is not theirs to run.
CREATE FUNCTION platform.may_run_handler(p_handler text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.handlers h
                  WHERE h.name = p_handler AND platform.layout_shared(h.runner))
$$;

-- May the caller run any handler this definition names? It reads the handlers and nothing
-- else, so a policy may ask it of a definition it holds in its own row.
CREATE FUNCTION platform.may_work_definition(p_definition jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(coalesce(p_definition -> 'steps', '[]'::jsonb)) s
                  WHERE platform.may_run_handler(s ->> 'handler'))
$$;

-- ---------------------------------------------------------------------------------------
-- Pipelines: steps in an order, each naming the handler that does it.
--
-- A definition is an object with a "steps" array, and nothing else is read of it:
--
--   {"steps": [
--     {"name": "extract", "handler": "extractor"},
--     {"name": "geocode", "handler": "geocoder", "after": ["extract"],
--      "input": {"rows": {"step": "extract", "path": ["rows"]}}},
--     {"name": "load", "handler": "loader", "after": ["geocode"]}]}
--
-- A step with no "after" starts the run. A step that names steps in "after" is queued when
-- every one of them is done in that run, and is given what "input" says: an object of the
-- keys it names, each taken from the result of the step it names — the whole result where
-- the value is the step's name, the part at "path" where it is an object. A step with no
-- "input" is given the run's payload.
--
-- A step may only come after steps written before it. That one rule makes a cycle
-- impossible, and makes the array read in the order the work is done.

-- May the caller share a pipeline so? With nobody: always. With a role: its members. With
-- PUBLIC and with one of the platform's own groups: an operator.
CREATE FUNCTION platform.may_share_pipeline(p_shared_with text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_shared_with IS NULL
      OR platform.is_operator()
      OR (p_shared_with <> 'public'
          AND p_shared_with NOT IN ('platform_core', 'platform_users', 'platform_admins')
          AND platform.layout_shared(p_shared_with))
$$;

-- What is wrong with this definition, in words, or nothing where it is sound. A step is
-- named once, in lowercase; it names a handler the caller may see; it comes after steps
-- written before it; and what it is given comes from steps written before it.
CREATE FUNCTION platform.pipeline_is_sound(p_definition jsonb) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_step jsonb;
  v_value jsonb;
  v_name text;
  v_key text;
  v_at integer := 0;
  v_seen text[] := ARRAY[]::text[];
BEGIN
  FOR v_step IN SELECT * FROM jsonb_array_elements(coalesce(p_definition -> 'steps', '[]'::jsonb))
  LOOP
    v_at := v_at + 1;
    IF jsonb_typeof(v_step) <> 'object' THEN
      RETURN format('Step %s is not an object.', v_at);
    END IF;
    v_name := v_step ->> 'name';
    IF v_name IS NULL OR v_name !~ '^[a-z][a-z0-9_]{0,63}$' THEN
      RETURN format('Step %s has no name of its own: a name is a lowercase word.', v_at);
    END IF;
    IF v_name = ANY (v_seen) THEN
      RETURN format('Two steps are named %s: a step is named once.', v_name);
    END IF;
    IF NOT EXISTS (SELECT FROM platform.handlers h WHERE h.name = v_step ->> 'handler') THEN
      RETURN format('Step %s names no handler you may see: %s.',
                    v_name, coalesce(v_step ->> 'handler', 'it names none'));
    END IF;
    IF coalesce(jsonb_typeof(v_step -> 'after'), 'array') <> 'array' THEN
      RETURN format('Step %s says what it comes after as something other than a list.', v_name);
    END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(coalesce(v_step -> 'after', '[]'::jsonb)) a
                WHERE jsonb_typeof(a) <> 'string' OR NOT (a #>> '{}' = ANY (v_seen))) THEN
      RETURN format('Step %s comes after something that is not a step written before it.', v_name);
    END IF;
    IF coalesce(jsonb_typeof(v_step -> 'input'), 'object') <> 'object' THEN
      RETURN format('Step %s says what it is given as something other than an object.', v_name);
    END IF;
    FOR v_key, v_value IN SELECT * FROM jsonb_each(coalesce(v_step -> 'input', '{}'::jsonb))
    LOOP
      IF jsonb_typeof(v_value) = 'string' THEN
        IF NOT (v_value #>> '{}' = ANY (v_seen)) THEN
          RETURN format('Step %s is given %s, which is not a step written before it.', v_name, v_key);
        END IF;
      ELSIF jsonb_typeof(v_value) = 'object'
            AND (v_value ->> 'step') = ANY (v_seen)
            AND coalesce(jsonb_typeof(v_value -> 'path'), 'array') = 'array'
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(v_value -> 'path', '[]'::jsonb)) p
                             WHERE jsonb_typeof(p) <> 'string') THEN
        CONTINUE;
      ELSE
        RETURN format('Step %s is given %s, which is neither a step written before it nor a part of one.',
                      v_name, v_key);
      END IF;
    END LOOP;
    v_seen := v_seen || v_name;
  END LOOP;
  IF v_at = 0 THEN
    RETURN 'A pipeline is made of steps, and this one has none.';
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION platform.pipeline_sound() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_fault text;
BEGIN
  v_fault := platform.pipeline_is_sound(NEW.definition);
  IF v_fault IS NOT NULL THEN
    RAISE EXCEPTION 'This pipeline is not sound: %', v_fault USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE platform.pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  -- Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name: who else
  -- may start a run of it.
  shared_with text,
  definition jsonb NOT NULL DEFAULT '{"steps":[]}'::jsonb,
  notes text,
  CONSTRAINT pipelines_name_check CHECK (name ~ '^[a-z][a-z0-9_]{0,63}$'),
  CONSTRAINT pipelines_shared_check CHECK (octet_length(shared_with) BETWEEN 1 AND 63),
  CONSTRAINT pipelines_notes_check CHECK (notes IS NULL OR octet_length(notes) <= 1024),
  CONSTRAINT pipelines_definition_check CHECK (
    jsonb_typeof(definition) = 'object'
    AND coalesce(jsonb_typeof(definition -> 'steps'), 'array') = 'array'
    AND octet_length(definition::text) <= 262144),
  -- A pipeline is addressed by its name — a run names it, a job carries it — so one name is
  -- one pipeline for the whole database.
  CONSTRAINT pipelines_name_key UNIQUE (name)
);
COMMENT ON TABLE platform.pipelines IS
  'The steps a run is made of, in their order, each naming the handler that does it.';
SELECT platform.keep_versions('platform.pipelines');
ALTER TABLE platform.pipelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.pipelines FORCE ROW LEVEL SECURITY;

CREATE POLICY pipelines_read ON platform.pipelines FOR SELECT TO platform_users
  USING (created_by = session_user OR platform.is_operator()
      OR platform.layout_shared(shared_with)
      OR platform.may_work_definition(definition));
CREATE POLICY pipelines_insert ON platform.pipelines FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_share_pipeline(shared_with));
CREATE POLICY pipelines_update ON platform.pipelines FOR UPDATE TO platform_users
  USING (created_by = session_user OR platform.is_operator())
  WITH CHECK ((created_by = session_user OR platform.is_operator())
    AND platform.may_share_pipeline(shared_with));
CREATE POLICY pipelines_delete ON platform.pipelines FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

CREATE TRIGGER platform_pipeline_sound BEFORE INSERT OR UPDATE ON platform.pipelines
  FOR EACH ROW EXECUTE FUNCTION platform.pipeline_sound();

-- Fifty pipelines of one maker: enough for the work a person orders, and few enough that the
-- table is not somewhere to keep data.
CREATE FUNCTION platform.pipeline_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM platform.pipelines WHERE created_by = session_user) >= 50 THEN
    RAISE EXCEPTION 'A person may keep fifty pipelines, and no more.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_pipeline_limit BEFORE INSERT ON platform.pipelines
  FOR EACH ROW EXECUTE FUNCTION platform.pipeline_limit();

-- May the caller see this pipeline? Its maker, those it is shared with, an operator, and
-- whoever may run one of the handlers it names — who must read it to do the work it hands out.
CREATE FUNCTION platform.sees_pipeline(p_pipeline text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipelines p
                  WHERE p.name = p_pipeline
                    AND (p.created_by = session_user
                         OR platform.layout_shared(p.shared_with)
                         OR platform.may_work_definition(p.definition)))
$$;

-- May the caller start a run of this pipeline? Its maker, those it is shared with, and an
-- operator. A handler that may run a step of it may see it, and is not thereby its author.
CREATE FUNCTION platform.may_enqueue(p_pipeline text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipelines p
                  WHERE p.name = p_pipeline
                    AND (p.created_by = session_user OR platform.layout_shared(p.shared_with)))
$$;

-- ---------------------------------------------------------------------------------------
-- Runs: one start of a pipeline, and the definition it started with.
--
-- A run keeps the pipeline as it was when the run started, so that a step queued late in a
-- run is queued by the order the run was made in, and not by whatever the pipeline has become
-- while the run is under way. Each step of that copy also carries the attempts its handler had
-- then, so that a step queued by a handler that may not see the next step's handler is still
-- queued as that handler would have it. A run keeps no versions: it is a record of what was
-- started, and what it came to is in its jobs.

CREATE TABLE platform.pipeline_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline text NOT NULL,
  -- What the one who started it named it, so that starting it again under that name is the
  -- same run. Nothing is the run's own name.
  key text,
  definition jsonb NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  CONSTRAINT pipeline_runs_pipeline_check CHECK (octet_length(pipeline) BETWEEN 1 AND 63),
  CONSTRAINT pipeline_runs_key_check CHECK (key IS NULL OR octet_length(key) BETWEEN 1 AND 256),
  CONSTRAINT pipeline_runs_definition_check CHECK (jsonb_typeof(definition) = 'object'),
  CONSTRAINT pipeline_runs_payload_check CHECK (jsonb_typeof(payload) = 'object'
    AND octet_length(payload::text) <= 1048576)
);
CREATE UNIQUE INDEX pipeline_runs_key ON platform.pipeline_runs (pipeline, key)
  WHERE key IS NOT NULL;
CREATE INDEX pipeline_runs_pipeline ON platform.pipeline_runs (pipeline, created_at DESC);
COMMENT ON TABLE platform.pipeline_runs IS
  'One start of a pipeline: the pipeline as it was then, what it was given, and who started it.';
ALTER TABLE platform.pipeline_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.pipeline_runs FORCE ROW LEVEL SECURITY;

-- The rule is written out here, and not asked of platform.sees_run, which reads this table: a
-- policy may not read the table it is on.
CREATE POLICY pipeline_runs_read ON platform.pipeline_runs FOR SELECT TO platform_users
  USING (platform.sees_pipeline(pipeline) OR platform.may_work_definition(definition));
CREATE POLICY pipeline_runs_insert ON platform.pipeline_runs FOR INSERT TO platform_users
  WITH CHECK (created_by = session_user AND platform.may_enqueue(pipeline));
-- A run is what it was started as: it is never written over, only read and pruned.
CREATE POLICY pipeline_runs_delete ON platform.pipeline_runs FOR DELETE TO platform_users
  USING (created_by = session_user OR platform.is_operator());

-- May the caller see this run? Whoever may see its pipeline, and whoever may run a handler
-- the run was started with.
CREATE FUNCTION platform.sees_run(p_run uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipeline_runs r
                  WHERE r.id = p_run
                    AND (platform.sees_pipeline(r.pipeline)
                         OR platform.may_work_definition(r.definition)))
$$;

-- ---------------------------------------------------------------------------------------
-- The queue: one row for each step of each run, until a handler has done it.
--
-- A job is claimed for a lease. A handler that holds a job past its lease has lost it: the
-- job may then be claimed by another, and what the first handler does with it afterwards is
-- its own work to undo. A handler that may outlive its lease renews it with
-- platform.heartbeat_job, or asks for a longer one.

CREATE TABLE platform.job_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run uuid NOT NULL,
  pipeline text NOT NULL,
  step text NOT NULL,
  handler text NOT NULL,
  -- What the step is given: the run's payload, or the parts of earlier results it named.
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  state text NOT NULL DEFAULT 'queued'
    CONSTRAINT job_queue_state_check CHECK (state IN ('queued', 'claimed', 'done', 'dead')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  -- When the job may next be claimed: now, or later where it is tried again after a failure.
  run_after timestamptz NOT NULL DEFAULT statement_timestamp(),
  claimed_by text,
  claimed_until timestamptz,
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  created_by text NOT NULL DEFAULT session_user,
  CONSTRAINT job_queue_pipeline_check CHECK (octet_length(pipeline) BETWEEN 1 AND 63),
  CONSTRAINT job_queue_step_check CHECK (octet_length(step) BETWEEN 1 AND 63),
  CONSTRAINT job_queue_handler_check CHECK (octet_length(handler) BETWEEN 1 AND 63),
  CONSTRAINT job_queue_payload_check CHECK (jsonb_typeof(payload) = 'object'
    AND octet_length(payload::text) <= 1048576),
  CONSTRAINT job_queue_result_check CHECK (result IS NULL OR octet_length(result::text) <= 1048576),
  CONSTRAINT job_queue_error_check CHECK (error IS NULL OR octet_length(error) <= 8192),
  CONSTRAINT job_queue_attempts_check CHECK (attempts >= 0 AND max_attempts BETWEEN 1 AND 20),
  -- One job for each step of a run: a step tried again is tried as this row, and a step
  -- cannot be queued twice for one run.
  CONSTRAINT job_queue_step_key UNIQUE (run, step)
);
-- What a handler asks for, in the order it is asked: the jobs that are ready for it.
CREATE INDEX job_queue_ready ON platform.job_queue (handler, run_after)
  WHERE state IN ('queued', 'claimed');
CREATE INDEX job_queue_run ON platform.job_queue (run);
COMMENT ON TABLE platform.job_queue IS
  'One step of one run, waiting for the handler that named it: what it is given, who holds it, and what it came to.';
ALTER TABLE platform.job_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.job_queue FORCE ROW LEVEL SECURITY;

CREATE POLICY job_queue_read ON platform.job_queue FOR SELECT TO platform_users
  USING (platform.may_run_handler(handler) OR platform.sees_run(run));
-- A job is made queued and untouched: whatever is claimed, finished or failed is made so by
-- claiming and finishing it, and not by writing it into being. A job is a step of its run's
-- definition, with the handler that step names — which is how a handler queues the step after
-- the one it finished, even where the next step's handler is not one it may see.
CREATE POLICY job_queue_insert ON platform.job_queue FOR INSERT TO platform_users
  WITH CHECK ((platform.may_enqueue(pipeline) OR platform.sees_run(run))
    AND EXISTS (SELECT FROM platform.pipeline_runs r
                 WHERE r.id = job_queue.run AND r.pipeline = job_queue.pipeline
                   AND EXISTS (SELECT FROM jsonb_array_elements(
                                 coalesce(r.definition -> 'steps', '[]'::jsonb)) s
                                WHERE s ->> 'name' = job_queue.step
                                  AND s ->> 'handler' = job_queue.handler))
    AND state = 'queued' AND attempts = 0
    AND claimed_by IS NULL AND claimed_until IS NULL AND result IS NULL AND error IS NULL);
CREATE POLICY job_queue_update ON platform.job_queue FOR UPDATE TO platform_users
  USING (platform.may_run_handler(handler) OR platform.is_operator())
  WITH CHECK (platform.may_run_handler(handler) OR platform.is_operator());
CREATE POLICY job_queue_delete ON platform.job_queue FOR DELETE TO platform_users
  USING (platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipeline_runs r
                  WHERE r.id = job_queue.run AND r.created_by = session_user));

-- What a job may not become: a job is what it was made — its run, its pipeline, its step, its
-- handler and what it was given are the job's own — and a job that has ended is ended, and a
-- job is finished only from where it was claimed. A job waits as long as it was told to wait,
-- so the backoff a failure set is not a handler's to shorten; an operator may hurry a job. What
-- is left to change is what claiming and finishing change.
CREATE FUNCTION platform.job_holds() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.run IS DISTINCT FROM OLD.run
     OR NEW.pipeline IS DISTINCT FROM OLD.pipeline OR NEW.step IS DISTINCT FROM OLD.step
     OR NEW.handler IS DISTINCT FROM OLD.handler OR NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'A job is what it was made: only its state, its attempts, its claim, its result and its error may change.'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.state IN ('done', 'dead') THEN
    RAISE EXCEPTION 'A job that has ended is ended: it is %, and may not be made %.',
      OLD.state, NEW.state USING ERRCODE = '23514';
  END IF;
  IF NEW.state IN ('done', 'dead') AND OLD.state <> 'claimed' THEN
    RAISE EXCEPTION 'A job is finished only from where it was claimed, and this one was %.',
      OLD.state USING ERRCODE = '23514';
  END IF;
  IF NEW.attempts < OLD.attempts THEN
    RAISE EXCEPTION 'A job''s attempts are counted up: % may not become %.',
      OLD.attempts, NEW.attempts USING ERRCODE = '23514';
  END IF;
  IF NEW.run_after < OLD.run_after AND NOT platform.is_operator() THEN
    RAISE EXCEPTION 'A job waits as long as it was told to wait: it may not be made due sooner.'
      USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER platform_job_holds BEFORE UPDATE ON platform.job_queue
  FOR EACH ROW EXECUTE FUNCTION platform.job_holds();

-- ---------------------------------------------------------------------------------------
-- Attempts: what one claim of one job did.
--
-- A row is written when a job is claimed, and ended when it is finished or when its claim
-- runs out. There is no foreign key to the job: a referential action runs as the owner of the
-- table it is on, and row security is forced here, so a job pruned by the one who started its
-- run would carry its attempts into a rule that hides them. An attempt is pruned with its job,
-- by whoever may prune the job.

CREATE TABLE platform.job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job uuid NOT NULL,
  run uuid NOT NULL,
  pipeline text NOT NULL,
  step text NOT NULL,
  handler text NOT NULL,
  attempt integer NOT NULL,
  claimed_by text NOT NULL DEFAULT session_user,
  started_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  ended_at timestamptz,
  status text NOT NULL DEFAULT 'running'
    CONSTRAINT job_runs_status_check CHECK (status IN ('running', 'done', 'failed')),
  message text,
  CONSTRAINT job_runs_attempt_check CHECK (attempt >= 1),
  CONSTRAINT job_runs_message_check CHECK (message IS NULL OR octet_length(message) <= 8192),
  CONSTRAINT job_runs_attempt_key UNIQUE (job, attempt)
);
CREATE INDEX job_runs_run ON platform.job_runs (run, started_at DESC);
CREATE INDEX job_runs_pipeline ON platform.job_runs (pipeline, started_at DESC);
COMMENT ON TABLE platform.job_runs IS
  'What one claim of one job did: who held it, when it began, how it ended and what it said.';
ALTER TABLE platform.job_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.job_runs FORCE ROW LEVEL SECURITY;

CREATE POLICY job_runs_read ON platform.job_runs FOR SELECT TO platform_users
  USING (platform.may_run_handler(handler) OR platform.sees_run(run));
CREATE POLICY job_runs_insert ON platform.job_runs FOR INSERT TO platform_users
  WITH CHECK (claimed_by = session_user AND platform.may_run_handler(handler)
    AND status = 'running' AND ended_at IS NULL AND message IS NULL);
-- Whoever may run the handler may end an attempt of it: a claim that ran out is ended by the
-- one who takes the job next.
CREATE POLICY job_runs_update ON platform.job_runs FOR UPDATE TO platform_users
  USING (platform.may_run_handler(handler) OR platform.is_operator())
  WITH CHECK (platform.may_run_handler(handler) OR platform.is_operator());
CREATE POLICY job_runs_delete ON platform.job_runs FOR DELETE TO platform_users
  USING (platform.is_operator()
      OR EXISTS (SELECT FROM platform.pipeline_runs r
                  WHERE r.id = job_runs.run AND r.created_by = session_user));

-- An attempt is what it was: only how it ended and what it said may change, and an attempt
-- that has ended is ended.
CREATE FUNCTION platform.attempt_holds() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.job IS DISTINCT FROM OLD.job
     OR NEW.run IS DISTINCT FROM OLD.run OR NEW.pipeline IS DISTINCT FROM OLD.pipeline
     OR NEW.step IS DISTINCT FROM OLD.step OR NEW.handler IS DISTINCT FROM OLD.handler
     OR NEW.attempt IS DISTINCT FROM OLD.attempt OR NEW.claimed_by IS DISTINCT FROM OLD.claimed_by
     OR NEW.started_at IS DISTINCT FROM OLD.started_at THEN
    RAISE EXCEPTION 'An attempt is what it was: only how it ended and what it said may change.'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'An attempt that has ended is ended: it is %, and may not be made %.',
      OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'running' THEN
    RAISE EXCEPTION 'An attempt is ended as done or as failed, and not left running.'
      USING ERRCODE = '23514';
  END IF;
  NEW.ended_at := statement_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER platform_attempt_holds BEFORE UPDATE ON platform.job_runs
  FOR EACH ROW EXECUTE FUNCTION platform.attempt_holds();

-- ---------------------------------------------------------------------------------------
-- Starting, claiming, renewing and finishing: the four things a handler does.
--
-- Each runs with the caller's own rights, as everything here does: the policies decide which
-- rows a caller reaches, and these only write what the caller may write. A handler that may
-- not see a pipeline is told nothing of it, and a handler that may not run a job cannot
-- claim it.
--
-- Work that is ready is announced on the channel platform_jobs, with the run's id, so that a
-- handler that listens is woken rather than waiting for its next poll. Nothing here calls out
-- of the database: a handler comes to PostgreSQL, and PostgreSQL does not go to it.

-- Start a run of a pipeline: one row for the run, and one job for each step that comes after
-- nothing. With a key, a run already started under that key is answered again rather than
-- started a second time.
CREATE FUNCTION platform.enqueue(
  p_pipeline text, p_payload jsonb DEFAULT '{}'::jsonb, p_key text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_run uuid;
  v_definition jsonb;
BEGIN
  SELECT p.definition INTO v_definition FROM platform.pipelines p WHERE p.name = p_pipeline;
  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'No pipeline named % is yours to start.', p_pipeline USING ERRCODE = 'P0002';
  END IF;
  IF p_key IS NOT NULL THEN
    SELECT r.id INTO v_run FROM platform.pipeline_runs r
     WHERE r.pipeline = p_pipeline AND r.key = p_key;
    IF v_run IS NOT NULL THEN RETURN v_run; END IF;
  END IF;
  -- The run keeps the pipeline as it is now, with the attempts each step's handler has now.
  SELECT jsonb_set(v_definition, '{steps}', coalesce((
           SELECT jsonb_agg(s.step || jsonb_build_object('attempts', coalesce(h.attempts, 3))
                            ORDER BY s.ord)
             FROM jsonb_array_elements(coalesce(v_definition -> 'steps', '[]'::jsonb))
                    WITH ORDINALITY AS s(step, ord)
             LEFT JOIN platform.handlers h ON h.name = s.step ->> 'handler'), '[]'::jsonb))
    INTO v_definition;
  INSERT INTO platform.pipeline_runs (pipeline, key, definition, payload)
  VALUES (p_pipeline, p_key, v_definition, coalesce(p_payload, '{}'::jsonb))
  RETURNING id INTO v_run;
  INSERT INTO platform.job_queue (run, pipeline, step, handler, payload, max_attempts)
  SELECT v_run, p_pipeline, s ->> 'name', s ->> 'handler', coalesce(p_payload, '{}'::jsonb),
         coalesce((s ->> 'attempts')::integer, 3)
    FROM jsonb_array_elements(coalesce(v_definition -> 'steps', '[]'::jsonb)) s
   WHERE coalesce(jsonb_array_length(coalesce(s -> 'after', '[]'::jsonb)), 0) = 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pipeline % has no step that starts a run.', p_pipeline USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_notify('platform_jobs', v_run::text);
  RETURN v_run;
EXCEPTION WHEN unique_violation THEN
  -- Another session started the same run under the same key between the look and the write.
  SELECT r.id INTO v_run FROM platform.pipeline_runs r
   WHERE r.pipeline = p_pipeline AND r.key = p_key;
  IF v_run IS NULL THEN RAISE; END IF;
  RETURN v_run;
END $$;

-- Claim the jobs of one handler that are ready: those queued and due, and those whose claim
-- has run out. Each is locked as it is handed out, so two handlers are never given the same
-- job; each attempt is counted, and an attempt of its own is opened. A lease not given is the
-- handler's own.
CREATE FUNCTION platform.claim_jobs(
  p_handler text, p_limit integer DEFAULT 1, p_lease interval DEFAULT NULL
) RETURNS SETOF platform.job_queue
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    UPDATE platform.job_queue q
       SET state = 'claimed',
           claimed_by = session_user,
           claimed_until = now() + coalesce(p_lease, (SELECT h.lease FROM platform.handlers h
                                                       WHERE h.name = q.handler)),
           attempts = q.attempts + 1
     WHERE q.id IN (
       SELECT j.id FROM platform.job_queue j
        WHERE j.handler = p_handler
          AND ((j.state = 'queued' AND j.run_after <= now())
               OR (j.state = 'claimed' AND j.claimed_until <= now()))
        ORDER BY j.run_after, j.id
        FOR UPDATE SKIP LOCKED
        LIMIT least(greatest(coalesce(p_limit, 1), 1), 100))
    RETURNING q.*
  ), stale AS (
    -- The attempt of a claim that ran out is ended by whoever takes the job next.
    UPDATE platform.job_runs a
       SET status = 'failed',
           message = 'Its claim ran out before the job was finished.'
     WHERE a.status = 'running' AND a.job IN (SELECT id FROM claimed)
    RETURNING a.id
  ), opened AS (
    INSERT INTO platform.job_runs (job, run, pipeline, step, handler, attempt, claimed_by)
    SELECT id, run, pipeline, step, handler, attempts, claimed_by FROM claimed
    RETURNING id
  )
  SELECT * FROM claimed;
END $$;

-- Renew the claim of a job the caller holds. It answers whether the job is still theirs: a
-- job another handler has taken since is not, and its work is no longer the caller's to end.
CREATE FUNCTION platform.heartbeat_job(p_job uuid, p_lease interval DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE platform.job_queue q
     SET claimed_until = now() + coalesce(p_lease, (SELECT h.lease FROM platform.handlers h
                                                     WHERE h.name = q.handler))
   WHERE q.id = p_job AND q.state = 'claimed' AND q.claimed_by = session_user;
  RETURN found;
END $$;

-- Finish a job the caller holds, as done or as failed, and answer what the job became.
--
-- A job done keeps what the handler returned, and every step that comes after it — and whose
-- other steps before it are done — is queued, given what its definition says it is given. A
-- job failed is queued again for later, ten seconds doubled for each attempt, while attempts
-- remain; when they are spent it is dead. Either way the attempt is ended.
CREATE FUNCTION platform.finish_job(
  p_job uuid, p_outcome text, p_result jsonb DEFAULT NULL, p_error text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_job platform.job_queue;
  v_definition jsonb;
  v_payload jsonb;
  v_step jsonb;
  v_ready boolean;
BEGIN
  IF p_outcome NOT IN ('done', 'failed') THEN
    RAISE EXCEPTION 'A job is finished as done or as failed, and % is neither.', p_outcome
      USING ERRCODE = '23514';
  END IF;
  UPDATE platform.job_queue q
     SET state = CASE WHEN p_outcome = 'done' THEN 'done'
                      WHEN q.attempts < q.max_attempts THEN 'queued'
                      ELSE 'dead' END,
         result = CASE WHEN p_outcome = 'done' THEN coalesce(p_result, '{}'::jsonb) END,
         error = CASE WHEN p_outcome = 'done' THEN NULL
                      ELSE coalesce(p_error, 'The handler failed without saying why.') END,
         run_after = CASE WHEN p_outcome = 'done' THEN q.run_after
                          ELSE now() + least(interval '1 hour', interval '10 seconds'
                               * power(2::double precision, (q.attempts - 1)::double precision)) END,
         claimed_by = NULL,
         claimed_until = NULL
   WHERE q.id = p_job AND q.state = 'claimed' AND q.claimed_by = session_user
   RETURNING q.* INTO v_job;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No job % is claimed by you.', p_job USING ERRCODE = 'P0002';
  END IF;
  UPDATE platform.job_runs
     SET status = CASE WHEN p_outcome = 'done' THEN 'done' ELSE 'failed' END,
         message = CASE WHEN p_outcome = 'done' THEN NULL
                        ELSE coalesce(p_error, 'The handler failed without saying why.') END
   WHERE job = p_job AND attempt = v_job.attempts AND claimed_by = session_user;
  IF p_outcome <> 'done' THEN
    RETURN v_job.state;
  END IF;
  SELECT r.definition INTO v_definition FROM platform.pipeline_runs r WHERE r.id = v_job.run;
  FOR v_step IN SELECT * FROM jsonb_array_elements(coalesce(v_definition -> 'steps', '[]'::jsonb))
  LOOP
    CONTINUE WHEN NOT (coalesce(v_step -> 'after', '[]'::jsonb) ? v_job.step);
    -- Every step this one comes after must be done in this run: a step that waits for two
    -- others is queued by the second of them to finish.
    SELECT NOT EXISTS (
             SELECT FROM jsonb_array_elements_text(coalesce(v_step -> 'after', '[]'::jsonb)) a(name)
              WHERE NOT EXISTS (SELECT FROM platform.job_queue j
                                 WHERE j.run = v_job.run AND j.step = a.name AND j.state = 'done'))
      INTO v_ready;
    CONTINUE WHEN NOT v_ready;
    IF v_step ? 'input' THEN
      SELECT coalesce(jsonb_object_agg(e.key, CASE
               WHEN jsonb_typeof(e.value) = 'string' THEN coalesce(p.result, 'null'::jsonb)
               ELSE coalesce(p.result #> ARRAY(SELECT jsonb_array_elements_text(e.value -> 'path')),
                             'null'::jsonb) END), '{}'::jsonb)
        INTO v_payload
        FROM jsonb_each(v_step -> 'input') e
        JOIN platform.job_queue p
          ON p.run = v_job.run
         AND p.step = CASE WHEN jsonb_typeof(e.value) = 'string' THEN e.value #>> '{}'
                           ELSE e.value ->> 'step' END;
    ELSE
      SELECT r.payload INTO v_payload FROM platform.pipeline_runs r WHERE r.id = v_job.run;
    END IF;
    INSERT INTO platform.job_queue (run, pipeline, step, handler, payload, max_attempts)
    VALUES (v_job.run, v_job.pipeline, v_step ->> 'name', v_step ->> 'handler',
            coalesce(v_payload, '{}'::jsonb), coalesce((v_step ->> 'attempts')::integer, 3))
    ON CONFLICT (run, step) DO NOTHING;
  END LOOP;
  PERFORM pg_notify('platform_jobs', v_job.run::text);
  RETURN v_job.state;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.handlers, platform.pipelines TO platform_users;
GRANT SELECT, INSERT, DELETE ON platform.pipeline_runs TO platform_users;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.job_queue, platform.job_runs TO platform_users;
REVOKE ALL ON FUNCTION platform.may_name_runner(text), platform.may_run_handler(text),
  platform.may_work_definition(jsonb), platform.may_share_pipeline(text),
  platform.pipeline_is_sound(jsonb), platform.sees_pipeline(text), platform.may_enqueue(text),
  platform.sees_run(uuid), platform.handler_limit(), platform.pipeline_sound(),
  platform.pipeline_limit(), platform.job_holds(), platform.attempt_holds(),
  platform.enqueue(text, jsonb, text), platform.claim_jobs(text, integer, interval),
  platform.heartbeat_job(uuid, interval), platform.finish_job(uuid, text, jsonb, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.may_name_runner(text), platform.may_run_handler(text),
  platform.may_work_definition(jsonb), platform.may_share_pipeline(text),
  platform.pipeline_is_sound(jsonb), platform.sees_pipeline(text), platform.may_enqueue(text),
  platform.sees_run(uuid), platform.handler_limit(), platform.pipeline_sound(),
  platform.pipeline_limit(), platform.job_holds(), platform.attempt_holds(),
  platform.enqueue(text, jsonb, text), platform.claim_jobs(text, integer, interval),
  platform.heartbeat_job(uuid, interval), platform.finish_job(uuid, text, jsonb, text)
  TO platform_users;

RESET ROLE;
GRANT USAGE ON SCHEMA platform TO platform_admins;
