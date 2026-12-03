\set ON_ERROR_STOP on
-- No password is set here: the owner sets each one with \password.
SELECT 'CREATE ROLE calendaby_master LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'calendaby_master') \gexec
ALTER ROLE calendaby_master LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SELECT 'CREATE ROLE calendaby_author LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'calendaby_author') \gexec
ALTER ROLE calendaby_author LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SELECT 'CREATE ROLE calendaby_reviewer LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'calendaby_reviewer') \gexec
ALTER ROLE calendaby_reviewer LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SELECT 'CREATE ROLE calendaby_tester LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'calendaby_tester') \gexec
ALTER ROLE calendaby_tester LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
-- Only owns memory_expire, which must delete rows that row-level security hides from its caller.
SELECT 'CREATE ROLE calendaby_expirer NOLOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'calendaby_expirer') \gexec
ALTER ROLE calendaby_expirer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
SELECT 'CREATE DATABASE calendaby_memory'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'calendaby_memory') \gexec
REVOKE CONNECT, TEMPORARY ON DATABASE calendaby_memory FROM PUBLIC;
GRANT CONNECT ON DATABASE calendaby_memory TO calendaby_master, calendaby_author, calendaby_reviewer, calendaby_tester;
