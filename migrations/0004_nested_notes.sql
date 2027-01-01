-- Notes inside notes, 2026-12-31.
--
-- A note is in one place: a folder, another note, or the root (neither).
-- Only added to: the version of the app that knows nothing of it keeps
-- working while the next one goes online.

alter table notes
  -- The note this one is inside. Never `cascade`: a note deleted for good
  -- must not take away one that was put in it, or taken out, meanwhile
  -- (lib/queries.ts names what goes with it).
  add column parent_id uuid references notes (id) on delete set null,
  add constraint notes_one_place
    check (folder_id is null or parent_id is null);

create index notes_parent_id_idx on notes (parent_id)
  where parent_id is not null;

-- A note never ends up inside itself, as folders do not (0001_notes.sql).
create function prevent_note_cycle() returns trigger
language plpgsql
as $$
begin
  if new.parent_id is not null and exists (
    with recursive ancestors (id) as (
      select new.parent_id
      union
      select n.parent_id from notes n
      join ancestors a on n.id = a.id
      where n.parent_id is not null
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'A note cannot go inside itself or a note it holds.';
  end if;
  return new;
end;
$$;

create trigger notes_prevent_cycle
  before insert or update of parent_id on notes
  for each row execute function prevent_note_cycle();
