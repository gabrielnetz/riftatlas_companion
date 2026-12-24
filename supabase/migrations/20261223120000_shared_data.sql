-- Data shared by groups of players. Each member uploads their own replays,
-- notes, list names and labels, and reads those of everyone in their groups.
-- Row-level security enforces both, so the extension can ship the public anon key.
-- Times are milliseconds since the epoch, as the extension stores them.

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name text not null
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Joining takes this code, so only people given it can join.
  invite_code text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 12),
  created_by uuid not null default auth.uid() references auth.users on delete cascade
);

create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (group_id, user_id)
);

create table public.replays (
  uploader uuid not null default auth.uid() references auth.users on delete cascade,
  game_key text not null,
  captured_at bigint not null,
  -- RiftAtlas's compact replay, as the extension stores it.
  replay jsonb not null,
  primary key (uploader, game_key)
);

-- The opponent's decklist text from RiftAtlas's game history; null when they keep it private.
create table public.opponent_decks (
  uploader uuid not null default auth.uid() references auth.users on delete cascade,
  game_key text not null,
  decklist text,
  primary key (uploader, game_key)
);

-- Notes are only ever added, so the time each was taken identifies it.
create table public.notes (
  uploader uuid not null default auth.uid() references auth.users on delete cascade,
  created_at bigint not null,
  room_code text,
  phase text,
  turn_number integer,
  sequence integer,
  label text,
  text text not null,
  primary key (uploader, created_at)
);

create table public.list_names (
  uploader uuid not null default auth.uid() references auth.users on delete cascade,
  deck_key text not null,
  name text not null,
  primary key (uploader, deck_key)
);

-- Labels of a list version, by deck key, or of a match or the opponent's deck in it, by match key.
create table public.labels (
  uploader uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('list', 'match', 'opponent')),
  key text not null,
  labels text[] not null,
  primary key (uploader, kind, key)
);

-- Membership checks bypass row-level security, which would otherwise recurse into group_members.
create function public.is_member(target_group uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_members where group_id = target_group and user_id = auth.uid()
  );
$$;

-- Whether the signed-in user is in a group with this user.
create function public.shares_group(other_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members mine
    join public.group_members theirs using (group_id)
    where mine.user_id = auth.uid() and theirs.user_id = other_user
  );
$$;

-- A group's creator is its first member.
create function public.add_group_creator() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.group_members (group_id, user_id) values (new.id, new.created_by);
  return new;
end;
$$;

create trigger add_group_creator after insert on public.groups
  for each row execute function public.add_group_creator();

-- Joins the group with this invite code and returns its id.
create function public.join_group(code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  joined uuid;
begin
  select id into joined from public.groups where invite_code = code;
  if joined is null then
    raise exception 'No group has this invite code';
  end if;
  insert into public.group_members (group_id, user_id) values (joined, auth.uid()) on conflict do nothing;
  return joined;
end;
$$;

revoke execute on function public.join_group(text) from public, anon;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.replays enable row level security;
alter table public.opponent_decks enable row level security;
alter table public.notes enable row level security;
alter table public.list_names enable row level security;
alter table public.labels enable row level security;

create policy "Members read their group-mates' profiles" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.shares_group(user_id));
create policy "Users write their own profile" on public.profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The creator check lets an insert return the new group before the trigger makes them a member.
create policy "Members read their groups" on public.groups for select to authenticated
  using (created_by = auth.uid() or public.is_member(id));
create policy "Users create groups" on public.groups for insert to authenticated
  with check (created_by = auth.uid());

create policy "Members read their groups' members" on public.group_members for select to authenticated
  using (public.is_member(group_id));

create policy "Members read their group-mates' replays" on public.replays for select to authenticated
  using (uploader = auth.uid() or public.shares_group(uploader));
create policy "Uploaders write their own replays" on public.replays for all to authenticated
  using (uploader = auth.uid()) with check (uploader = auth.uid());

create policy "Members read their group-mates' opponent decks" on public.opponent_decks for select to authenticated
  using (uploader = auth.uid() or public.shares_group(uploader));
create policy "Uploaders write their own opponent decks" on public.opponent_decks for all to authenticated
  using (uploader = auth.uid()) with check (uploader = auth.uid());

create policy "Members read their group-mates' notes" on public.notes for select to authenticated
  using (uploader = auth.uid() or public.shares_group(uploader));
create policy "Uploaders write their own notes" on public.notes for all to authenticated
  using (uploader = auth.uid()) with check (uploader = auth.uid());

create policy "Members read their group-mates' list names" on public.list_names for select to authenticated
  using (uploader = auth.uid() or public.shares_group(uploader));
create policy "Uploaders write their own list names" on public.list_names for all to authenticated
  using (uploader = auth.uid()) with check (uploader = auth.uid());

create policy "Members read their group-mates' labels" on public.labels for select to authenticated
  using (uploader = auth.uid() or public.shares_group(uploader));
create policy "Uploaders write their own labels" on public.labels for all to authenticated
  using (uploader = auth.uid()) with check (uploader = auth.uid());
