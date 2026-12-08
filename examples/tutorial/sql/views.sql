-- The library's view, written as PostgreSQL.
--
-- One view over three tables: each loan with the tool and the member it is for, and whether
-- it is late. It is security_invoker, so it asks as the reader: the rows it shows are the
-- rows they may see, and it reads no column they may not. A view is a saved query: what it
-- computes is not a column of any table, so the interface does not offer to write it.
--
-- Run once, as the server's superuser, after sql/library.sql and before sql/demo.sql.

SET ROLE librarians;

CREATE VIEW library.loan_overview WITH (security_invoker) AS
  SELECT l.id, t.name AS tool, m.name AS member, l.lent_on, l.due_on, l.returned_on,
         (l.returned_on IS NULL AND l.due_on < current_date) AS overdue
    FROM library.loans l
    JOIN library.tools t ON t.id = l.tool_id
    JOIN library.members m ON m.id = l.member_id;
COMMENT ON VIEW library.loan_overview IS 'Each loan with the tool and the member it is for, and whether it is late.';

RESET ROLE;

GRANT SELECT ON library.loan_overview TO members;

INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES
  ('table', 'library', 'loan_overview', NULL, 'display_name', '"Loan overview"'),
  ('table', 'library', 'loan_overview', NULL, 'display_column', '"tool"'),
  ('column', 'library', 'loan_overview', 'lent_on', 'display_name', '"Lent on"'),
  ('column', 'library', 'loan_overview', 'due_on', 'display_name', '"Due on"'),
  ('column', 'library', 'loan_overview', 'returned_on', 'display_name', '"Returned on"');
