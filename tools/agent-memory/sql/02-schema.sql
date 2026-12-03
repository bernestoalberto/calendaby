\set ON_ERROR_STOP on
DO $$ BEGIN
  IF current_database() <> 'calendaby_memory' THEN
    RAISE EXCEPTION 'run this file in the calendaby_memory database';
  END IF;
END $$;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS memory_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  goal text NOT NULL,
  task text,
  kind text NOT NULL CHECK (kind IN ('spec','plan','decision','finding','handoff','note')),
  agent text NOT NULL,
  to_agent text,
  body text NOT NULL CHECK (length(body) <= 6000),
  embedding vector(768),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  CHECK ((kind = 'handoff') = (to_agent IS NOT NULL))
);
ALTER TABLE memory_entries DROP CONSTRAINT IF EXISTS memory_entries_to_agent_known;
ALTER TABLE memory_entries ADD CONSTRAINT memory_entries_to_agent_known CHECK (to_agent IN ('master', 'planner', 'implementer', 'simplifier', 'dead-code-remover', 'plan-reviewer', 'code-reviewer', 'standards-reviewer', 'check-auditor', 'test-auditor', 'lint-checker', 'type-checker', 'fallow-checker', 'unit-tester', 'e2e-tester', 'regression-tester', 'browser-tester'));
ALTER TABLE memory_entries DROP CONSTRAINT IF EXISTS memory_entries_handoff_length;
ALTER TABLE memory_entries ADD CONSTRAINT memory_entries_handoff_length CHECK (kind <> 'handoff' OR length(body) <= 2000);
ALTER TABLE memory_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE memory_entries FROM PUBLIC, calendaby_master, calendaby_author, calendaby_reviewer, calendaby_tester;
GRANT USAGE ON SCHEMA public TO calendaby_master, calendaby_author, calendaby_reviewer, calendaby_tester, calendaby_expirer;
GRANT SELECT ON TABLE memory_entries TO calendaby_master, calendaby_author, calendaby_reviewer, calendaby_tester;
GRANT INSERT (goal, task, kind, agent, to_agent, body, embedding, expires_at) ON TABLE memory_entries TO calendaby_master, calendaby_author, calendaby_reviewer, calendaby_tester;

-- The name is set by the client, so it is only trusted within the names its login owns.
CREATE OR REPLACE FUNCTION public.memory_agent() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
  SELECT name
  FROM (SELECT current_setting('calendaby.agent', true) AS name) AS setting
  WHERE CASE current_user
    WHEN 'calendaby_master' THEN name IN ('master')
    WHEN 'calendaby_author' THEN name IN ('planner', 'implementer', 'simplifier', 'dead-code-remover')
    WHEN 'calendaby_reviewer' THEN name IN ('plan-reviewer', 'code-reviewer', 'standards-reviewer', 'check-auditor', 'test-auditor')
    WHEN 'calendaby_tester' THEN name IN ('lint-checker', 'type-checker', 'fallow-checker', 'unit-tester', 'e2e-tester', 'regression-tester', 'browser-tester')
  END
$$;

DROP POLICY IF EXISTS master_insert ON memory_entries;
CREATE POLICY master_insert ON memory_entries FOR INSERT TO calendaby_master WITH CHECK (
  agent = memory_agent()
  AND kind IN ('spec', 'decision')
  AND expires_at IS NULL
);

DROP POLICY IF EXISTS author_insert ON memory_entries;
CREATE POLICY author_insert ON memory_entries FOR INSERT TO calendaby_author WITH CHECK (
  agent = memory_agent()
  AND kind IN ('plan', 'handoff', 'note')
  AND (kind <> 'plan' OR memory_agent() = 'planner')
  AND CASE kind
    WHEN 'note' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '24 hours'
    WHEN 'handoff' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '720 hours'
    ELSE expires_at IS NULL
  END
);

DROP POLICY IF EXISTS reviewer_insert ON memory_entries;
CREATE POLICY reviewer_insert ON memory_entries FOR INSERT TO calendaby_reviewer WITH CHECK (
  agent = memory_agent()
  AND kind IN ('finding', 'handoff', 'note')
  AND CASE kind
    WHEN 'note' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '24 hours'
    WHEN 'handoff' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '720 hours'
    ELSE expires_at IS NULL
  END
);

DROP POLICY IF EXISTS tester_insert ON memory_entries;
CREATE POLICY tester_insert ON memory_entries FOR INSERT TO calendaby_tester WITH CHECK (
  agent = memory_agent()
  AND kind IN ('finding', 'handoff', 'note')
  AND CASE kind
    WHEN 'note' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '24 hours'
    WHEN 'handoff' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '720 hours'
    ELSE expires_at IS NULL
  END
);

DROP POLICY IF EXISTS master_select ON memory_entries;
CREATE POLICY master_select ON memory_entries FOR SELECT TO calendaby_master USING ((expires_at IS NULL OR expires_at > now())
  AND memory_agent() IS NOT NULL
  AND (kind IN ('spec', 'plan', 'finding', 'decision')
    OR (kind = 'handoff' AND to_agent = memory_agent())
    OR (kind = 'note' AND agent = memory_agent())));

DROP POLICY IF EXISTS author_select ON memory_entries;
CREATE POLICY author_select ON memory_entries FOR SELECT TO calendaby_author USING ((expires_at IS NULL OR expires_at > now())
  AND memory_agent() IS NOT NULL
  AND (kind IN ('spec', 'plan', 'finding', 'decision')
    OR (kind = 'handoff' AND to_agent = memory_agent())
    OR (kind = 'note' AND agent = memory_agent())));

DROP POLICY IF EXISTS reviewer_select ON memory_entries;
CREATE POLICY reviewer_select ON memory_entries FOR SELECT TO calendaby_reviewer USING ((expires_at IS NULL OR expires_at > now())
  AND memory_agent() IS NOT NULL
  AND (kind IN ('spec', 'plan', 'finding', 'decision')
    OR (kind = 'handoff' AND to_agent = memory_agent())
    OR (kind = 'note' AND agent = memory_agent())));

DROP POLICY IF EXISTS tester_select ON memory_entries;
CREATE POLICY tester_select ON memory_entries FOR SELECT TO calendaby_tester USING ((expires_at IS NULL OR expires_at > now())
  AND memory_agent() IS NOT NULL
  AND (kind IN ('spec', 'plan', 'finding')
    OR (kind = 'handoff' AND to_agent = memory_agent())
    OR (kind = 'note' AND agent = memory_agent())));

-- No login may delete, and a DELETE would only reach rows its caller can read.
CREATE OR REPLACE FUNCTION public.memory_expire(goal_id text) RETURNS bigint
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  WITH gone AS (
    DELETE FROM public.memory_entries
    WHERE (kind = 'note' AND goal = $1) OR expires_at <= now()
    RETURNING 1
  )
  SELECT count(*) FROM gone
$$;
GRANT SELECT, DELETE ON TABLE public.memory_entries TO calendaby_expirer;
-- A new owner needs CREATE on the schema unless a superuser runs this; it is taken back at once.
GRANT CREATE ON SCHEMA public TO calendaby_expirer;
ALTER FUNCTION public.memory_expire(text) OWNER TO calendaby_expirer;
REVOKE CREATE ON SCHEMA public FROM calendaby_expirer;
REVOKE ALL ON FUNCTION public.memory_expire(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.memory_expire(text) TO calendaby_master;
