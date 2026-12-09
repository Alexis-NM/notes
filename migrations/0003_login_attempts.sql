-- Logins are now counted before they are checked (lib/queries.ts,
-- startLoginAttempt), so that attempts sent together cannot all slip under
-- the limit. A success removes its row: the rows left are failures. Those
-- made with the right password are told apart: they mean the password is
-- known, and only a few a day are let through to the code.
alter table login_failures
  add column id uuid primary key default gen_random_uuid(),
  add column password_right boolean not null default false;
