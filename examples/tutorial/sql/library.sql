-- The library: the tools, the members, what is lent, and the words a tool is tagged with.
--
-- A small model, made to be read in one sitting: every table here is one a person could
-- name, and every rule is one the interface can show being kept. What the tutorial teaches
-- with it is the interface, so the model is plain and the rules are few:
--
--   what a row is          tools, members, loans, tags, and tool_tags between tools and tags
--   what a column may hold a category is one of four words; a cost is not below zero
--   what a row may say     a loan is not due before it is lent, nor returned before it
--   what the database does a loan with no date due is due a fortnight after it is lent
--   who may see what       a member sees their own loans and their own row; the cost of a
--                          tool is the librarians'
--
-- Run once, as the server's superuser, after packages/core/migrations/0001_platform.sql and
-- sql/roles.sql.

CREATE SCHEMA library AUTHORIZATION librarians;
COMMENT ON SCHEMA library IS 'A tool library: the tools, the members, and what is lent.';

-- Everything below is made by the group that owns the schema, so the group owns it.
SET ROLE librarians;

-- ---------------------------------------------------------------------------------------
-- Members: the people who borrow. The address is the one they sign in with, so a row policy
-- can ask for it.
SELECT platform.create_table('library', 'members');
ALTER TABLE library.members
  ADD COLUMN name text NOT NULL UNIQUE,
  ADD COLUMN email text NOT NULL UNIQUE,
  ADD COLUMN joined_on date NOT NULL DEFAULT current_date,
  ADD COLUMN notes text;
COMMENT ON COLUMN library.members.email IS 'The address the member signs in with.';
COMMENT ON COLUMN library.members.notes IS 'What the librarians keep in mind about the member.';

-- ---------------------------------------------------------------------------------------
-- Tools: what there is to borrow. The category and the condition are held to a few words
-- by CHECK constraints, which the interface reads back as the choices it offers.
SELECT platform.create_table('library', 'tools');
ALTER TABLE library.tools
  ADD COLUMN name text NOT NULL UNIQUE,
  ADD COLUMN category text NOT NULL DEFAULT 'hand'
    CONSTRAINT tools_category_check CHECK (category IN ('hand', 'power', 'garden', 'measuring')),
  ADD COLUMN condition text NOT NULL DEFAULT 'good'
    CONSTRAINT tools_condition_check CHECK (condition IN ('good', 'fair', 'needs repair')),
  ADD COLUMN replacement_cost numeric(8,2)
    CONSTRAINT tools_replacement_cost_check CHECK (replacement_cost >= 0),
  ADD COLUMN shelf text,
  ADD COLUMN specs jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN library.tools.replacement_cost IS 'What it costs the library to replace it.';
COMMENT ON COLUMN library.tools.specs IS 'Whatever the maker says of it: weight, power, and the like.';

-- ---------------------------------------------------------------------------------------
-- Tags, and the link table that puts them on tools: a tool may have many, and a tag may be
-- on many tools. A link table is two keys and nothing else, so the interface folds it away
-- under the tables and draws it in a tool's form as a picker.
SELECT platform.create_table('library', 'tags');
ALTER TABLE library.tags
  ADD COLUMN title text NOT NULL UNIQUE;

SELECT platform.create_table('library', 'tool_tags');
ALTER TABLE library.tool_tags
  ADD COLUMN tool_id uuid NOT NULL REFERENCES library.tools ON DELETE CASCADE,
  ADD COLUMN tag_id uuid NOT NULL REFERENCES library.tags ON DELETE CASCADE,
  ADD CONSTRAINT tool_tags_pair UNIQUE (tool_id, tag_id);
CREATE INDEX ON library.tool_tags (tag_id);

-- ---------------------------------------------------------------------------------------
-- Loans: a tool, to a member, from a day. A key says a row may not be removed while another
-- points at it, so a tool that has been lent is not thrown away.
SELECT platform.create_table('library', 'loans');
ALTER TABLE library.loans
  ADD COLUMN tool_id uuid NOT NULL REFERENCES library.tools ON DELETE RESTRICT,
  ADD COLUMN member_id uuid NOT NULL REFERENCES library.members ON DELETE RESTRICT,
  ADD COLUMN lent_on date NOT NULL DEFAULT current_date,
  ADD COLUMN due_on date,
  ADD COLUMN returned_on date,
  ADD CONSTRAINT loans_dates_check CHECK (
    (due_on IS NULL OR due_on >= lent_on)
    AND (returned_on IS NULL OR returned_on >= lent_on));
CREATE INDEX ON library.loans (member_id);
CREATE INDEX ON library.loans (tool_id);
COMMENT ON COLUMN library.loans.due_on IS 'When it is to be back: a fortnight after it is lent, unless it is said.';

-- What the database does by itself: a loan that says nothing of when it is due is due a
-- fortnight after it is lent. The Workflow page shows this as a flow that starts here.
CREATE FUNCTION library.set_due_on() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.due_on IS NULL THEN
    NEW.due_on := NEW.lent_on + 14;
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION library.set_due_on() IS 'A loan with no date due is due a fortnight after it is lent.';
CREATE TRIGGER loans_due BEFORE INSERT ON library.loans
  FOR EACH ROW EXECUTE FUNCTION library.set_due_on();

RESET ROLE;

-- ---------------------------------------------------------------------------------------
-- Row security. The tables were made with row security on and no policy, which lets nobody
-- but their owner in: these say which rows a member may see. The owner group is not held to
-- them — PostgreSQL lets the owner of a table read and write all of it — so the librarians
-- see the whole library without a policy of their own.
CREATE POLICY own_row ON library.members FOR SELECT
  USING (email = session_user);
CREATE POLICY read ON library.tools FOR SELECT USING (true);
CREATE POLICY read ON library.tags FOR SELECT USING (true);
CREATE POLICY read ON library.tool_tags FOR SELECT USING (true);
CREATE POLICY own_loans ON library.loans FOR SELECT
  USING (member_id IN (SELECT id FROM library.members WHERE email = session_user));

-- ---------------------------------------------------------------------------------------
-- Rights. Grants say which tables and which columns; the policies above say which rows.
GRANT USAGE ON SCHEMA library TO members;
GRANT SELECT ON ALL TABLES IN SCHEMA library TO members;
-- What a tool costs the library to replace is the librarians' alone: a member reads the
-- tool without that column, and the interface does not show what they may not read.
REVOKE SELECT ON library.tools FROM members;
GRANT SELECT (id, created_at, updated_at, created_by, updated_by, version,
              name, category, condition, shelf, specs)
   ON library.tools TO members;

-- ---------------------------------------------------------------------------------------
-- How the interface names and reads the tables. Metadata is the owner's to write.
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
SELECT 'table', 'library', t, NULL, k, to_jsonb(v)
  FROM (VALUES
    ('members', 'display_name', 'Members'), ('members', 'display_column', 'name'),
    ('tools', 'display_name', 'Tools'), ('tools', 'display_column', 'name'),
    ('tags', 'display_name', 'Tags'), ('tags', 'display_column', 'title'),
    ('tool_tags', 'display_name', 'Tool tags'),
    ('loans', 'display_name', 'Loans')
  ) AS m(t, k, v);

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('schema', 'library', NULL, NULL, 'display_name', '"Library"'),
  ('column', 'library', 'members', 'joined_on', 'display_name', '"Joined on"'),
  ('column', 'library', 'tools', 'replacement_cost', 'display_name', '"Replacement cost"'),
  ('column', 'library', 'tools', 'specs', 'display_name', '"Specifications"'),
  ('column', 'library', 'loans', 'tool_id', 'display_name', '"Tool"'),
  ('column', 'library', 'loans', 'member_id', 'display_name', '"Member"'),
  ('column', 'library', 'loans', 'lent_on', 'display_name', '"Lent on"'),
  ('column', 'library', 'loans', 'due_on', 'display_name', '"Due on"'),
  ('column', 'library', 'loans', 'returned_on', 'display_name', '"Returned on"'),
  ('column', 'library', 'tool_tags', 'tool_id', 'display_name', '"Tool"'),
  ('column', 'library', 'tool_tags', 'tag_id', 'display_name', '"Tag"');
