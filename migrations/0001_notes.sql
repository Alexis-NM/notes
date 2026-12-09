-- The private notes, in nested folders. One owner: no user_id.
-- Ids come from the browser (crypto.randomUUID), so that a note exists as
-- soon as it is typed, before the server has answered.

-- Searching ignores accents: "ete" finds "été".
create extension if not exists unaccent;

create table folders (
  id uuid primary key,
  -- null: at the root.
  parent_id uuid references folders (id) on delete cascade,
  name text not null check (name = btrim(name) and length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index folders_parent_id_idx on folders (parent_id);

-- A folder never ends up inside itself, whatever two devices do at once.
create function prevent_folder_cycle() returns trigger
language plpgsql
as $$
begin
  if new.parent_id is not null and exists (
    with recursive ancestors (id) as (
      select new.parent_id
      union
      select f.parent_id from folders f
      join ancestors a on f.id = a.id
      where f.parent_id is not null
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'A folder cannot go inside itself or one of its subfolders.';
  end if;
  return new;
end;
$$;

create trigger folders_prevent_cycle
  before insert or update of parent_id on folders
  for each row execute function prevent_folder_cycle();

create table notes (
  id uuid primary key,
  -- null: at the root. A deleted folder leaves its notes there.
  folder_id uuid references folders (id) on delete set null,
  -- The first line of the content, without its Markdown (lib/notes.ts).
  title text not null default '' check (length(title) <= 120),
  -- Markdown.
  content text not null default '' check (length(content) <= 500000),
  -- Raised by every save: a save made from an older version is a conflict.
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- In the trash since then; emptied after 30 days.
  deleted_at timestamptz
);

create index notes_folder_id_idx on notes (folder_id);
create index notes_recent_idx on notes (updated_at desc) where deleted_at is null;
create index notes_trash_idx on notes (deleted_at) where deleted_at is not null;

-- Failed logins, to slow down guessing (app/login/actions.ts). Kept a day.
create table login_failures (
  at timestamptz not null default now(),
  address text not null
);

create index login_failures_at_idx on login_failures (at);
