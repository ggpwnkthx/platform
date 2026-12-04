-- The one person of the example: their account at the issuer, and the PostgreSQL role of
-- the same name. The role may log in, and it has no password: only a token from the
-- issuer opens it, and the token names the role by its email.
--
-- The role is made here, and not by the run: the deployment of the platform makes its
-- roles in the database it is made of, and this database is the example's own.
CREATE ROLE :"role" LOGIN;
