-- Demonstration rows for the tutorial example. Run after the schema and the view, as the
-- superuser.
--
-- Every name here is made up. The dates are written relative to today, so that there is
-- always a loan out, a loan late and a loan returned to look at.
--
-- The rows are made by the server's own user, as the campaigns example's are: each row
-- says who made it, and these say `postgres`. A row written in the interface says the name
-- of the person who wrote it, and the tutorial points that out where it shows versions.
-- (In PostgreSQL in the page, `SET SESSION AUTHORIZATION` cannot be undone — the page signs
-- people in that way — so the rows are not written as the librarian here.)

INSERT INTO library.members (name, email, joined_on, notes) VALUES
  ('Sam Reyes', 'sam@example.com', current_date - 400, 'Volunteers on Saturdays.'),
  ('Riley Chen', 'riley@example.com', current_date - 320, 'Runs the repair evenings.'),
  ('Jo Marlow', 'jo@example.com', current_date - 210, NULL),
  ('Priya Nair', 'priya@example.com', current_date - 120, 'Wants a longer loan for the allotment.'),
  ('Tomas Vega', 'tomas@example.com', current_date - 45, 'New member; ID seen.');

INSERT INTO library.tools (name, category, condition, replacement_cost, shelf, specs) VALUES
  ('Cordless drill', 'power', 'good', 129.00, 'A1', '{"voltage": "18 V", "weight_kg": 1.6}'),
  ('Circular saw', 'power', 'good', 189.00, 'A2', '{"voltage": "230 V", "weight_kg": 4.1}'),
  ('Hammer drill', 'power', 'fair', 149.00, 'A3', '{"voltage": "230 V", "weight_kg": 2.9}'),
  ('Socket set', 'hand', 'good', 45.00, 'B1', '{"pieces": 46}'),
  ('Torque wrench', 'hand', 'good', 60.00, 'B2', '{"range_nm": "20-200"}'),
  ('Pruning shears', 'garden', 'good', 24.50, 'C1', '{"length_cm": 60}'),
  ('Garden fork', 'garden', 'fair', 32.00, 'C2', '{}'),
  ('Wheelbarrow', 'garden', 'good', 95.00, 'C3', '{"volume_l": 85}'),
  ('Laser level', 'measuring', 'good', 78.00, 'D1', '{"range_m": 15}'),
  ('Stud finder', 'measuring', 'fair', 25.00, 'D2', '{"battery": "9 V"}');

INSERT INTO library.tags (title) VALUES
  ('Woodworking'), ('Garden'), ('Electrical'), ('Beginner-friendly'), ('Heavy');

INSERT INTO library.tool_tags (tool_id, tag_id)
SELECT t.id, g.id
  FROM (VALUES
    ('Cordless drill', 'Woodworking'), ('Cordless drill', 'Beginner-friendly'),
    ('Circular saw', 'Woodworking'), ('Circular saw', 'Heavy'),
    ('Hammer drill', 'Woodworking'), ('Hammer drill', 'Heavy'),
    ('Socket set', 'Woodworking'), ('Socket set', 'Beginner-friendly'),
    ('Torque wrench', 'Woodworking'),
    ('Pruning shears', 'Garden'), ('Pruning shears', 'Beginner-friendly'),
    ('Garden fork', 'Garden'), ('Wheelbarrow', 'Garden'), ('Wheelbarrow', 'Heavy'),
    ('Laser level', 'Electrical'), ('Laser level', 'Beginner-friendly'),
    ('Stud finder', 'Electrical')
  ) AS p(tool, tag)
  JOIN library.tools t ON t.name = p.tool
  JOIN library.tags g ON g.title = p.tag;

-- One loan says nothing of when it is due: the trigger fills it in, a fortnight after the
-- day it was lent.
INSERT INTO library.loans (tool_id, member_id, lent_on, due_on, returned_on)
SELECT t.id, m.id, l.lent_on, l.due_on, l.returned_on
  FROM (VALUES
    ('Cordless drill', 'Sam Reyes', current_date - 10, current_date + 4, NULL),
    ('Laser level', 'Sam Reyes', current_date - 20, current_date - 6, NULL),
    ('Socket set', 'Sam Reyes', current_date - 40, current_date - 26, current_date - 30),
    ('Circular saw', 'Riley Chen', current_date - 5, NULL, NULL),
    ('Pruning shears', 'Riley Chen', current_date - 30, current_date - 16, current_date - 25),
    ('Wheelbarrow', 'Jo Marlow', current_date - 3, current_date + 11, NULL),
    ('Torque wrench', 'Priya Nair', current_date - 8, current_date + 6, NULL),
    ('Garden fork', 'Tomas Vega', current_date - 25, current_date - 11, NULL)
  ) AS l(tool, member, lent_on, due_on, returned_on)
  JOIN library.tools t ON t.name = l.tool
  JOIN library.members m ON m.name = l.member;

-- A tool that has been changed since it was made, so that it has versions to show from the
-- start: the stud finder came back from the repair evening with a fault.
UPDATE library.tools SET condition = 'needs repair', shelf = 'D3'
 WHERE name = 'Stud finder';
