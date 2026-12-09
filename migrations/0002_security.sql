-- Hardening, 2026-12-09.
--
-- 1. The notes' titles and contents, and the folders' names, are sealed by
--    the app before they are written (AES-256-GCM, lib/crypto.ts): the
--    database only ever holds `v1.…` values. Their lengths are checked by
--    the app (lib/notes.ts), on the text; here, that they are sealed. NOT
--    VALID: rows written before are sealed by `bun run seal-notes`, which
--    then validates the constraints.
-- 2. Sessions live here, so that logging out (or out of another device)
--    really ends them.
-- 3. A login code (TOTP) is used once.
-- 4. Failed logins keep a keyed hash of the address, not the address.

alter table folders drop constraint folders_name_check;
alter table notes drop constraint notes_title_check;
alter table notes drop constraint notes_content_check;

alter table folders add constraint folders_name_sealed
  check (name like 'v1.%' and length(name) <= 1000) not valid;
alter table notes add constraint notes_title_sealed
  check (title like 'v1.%' and length(title) <= 1000) not valid;
alter table notes add constraint notes_content_sealed
  check (content like 'v1.%' and length(content) <= 2100000) not valid;

-- Searching now happens in the app, on the opened notes.
drop extension if exists unaccent;

create table sessions (
  -- The SHA-256 of the token the cookie holds (hex): the row opens nothing.
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  -- "Safari sur iPhone", for the list of devices; nothing more of the browser.
  device text not null default '' check (length(device) <= 60),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- Pushed back as the session is used (lib/queries.ts, touchSession), but a
  -- session never outlives 90 days from its creation.
  expires_at timestamptz not null
);

create index sessions_expires_at_idx on sessions (expires_at);

-- The last code step used, so that a code works once.
create table totp_state (
  id boolean primary key default true check (id),
  last_step bigint not null default 0
);

insert into totp_state default values;

-- The addresses kept so far were in clear: they go (a day's worth at most).
truncate login_failures;
comment on column login_failures.address is
  'Keyed hash of the address (lib/auth.ts, addressKey), never the address.';
