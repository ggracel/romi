-- foqs.romi: povabila na igro in obvestila na telefon
create table public.romi_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  from_id uuid not null references auth.users(id) on delete cascade,
  to_id uuid not null references auth.users(id) on delete cascade,
  from_name text not null,
  to_name text not null,
  msg text not null check (char_length(msg) between 1 and 60),
  when_txt text not null default '',
  at timestamptz,
  muted boolean not null default false,
  reply text check (reply in ('y','l','n')),
  created_at timestamptz not null default now(),
  replied_at timestamptz
);
create index romi_invites_to on public.romi_invites (to_id, created_at desc);
create index romi_invites_from on public.romi_invites (from_id, created_at desc);
alter table public.romi_invites enable row level security;
revoke all on public.romi_invites from anon, authenticated;
grant select on public.romi_invites to authenticated;
create policy "romi_invites own" on public.romi_invites for select to authenticated
  using (from_id = (select auth.uid()) or (to_id = (select auth.uid()) and not muted));
alter publication supabase_realtime add table public.romi_invites;

-- naprave, ki so vklopile obvestila Romija (loceno od foqs.habit). Dostop ima samo strezniska funkcija.
create table public.romi_push (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index romi_push_user on public.romi_push (user_id);
alter table public.romi_push enable row level security;
revoke all on public.romi_push from anon, authenticated;

create table public.romi_invite_mute (
  user_id uuid not null references auth.users(id) on delete cascade,
  muted_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_id)
);
create index romi_invite_mute_muted on public.romi_invite_mute (muted_id);
alter table public.romi_invite_mute enable row level security;
revoke all on public.romi_invite_mute from anon, authenticated;

-- stikalo: dokler open = false, povabila vidijo samo preizkusevalci
create table public.romi_invite_cfg (
  id int primary key default 1 check (id = 1),
  open boolean not null default false,
  testers uuid[] not null default '{}'
);
alter table public.romi_invite_cfg enable row level security;
revoke all on public.romi_invite_cfg from anon, authenticated;
insert into public.romi_invite_cfg (id, open, testers) values (1, false, array['4e881127-c45c-49d0-9e4c-21521715063c']::uuid[]);

create function public.romi_invite_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.open or auth.uid() = any (c.testers) from public.romi_invite_cfg c where c.id = 1), false);
$$;
revoke all on function public.romi_invite_on() from public, anon;
grant execute on function public.romi_invite_on() to authenticated, service_role;

-- zapis povabil: preveri sobo, posiljatelja in omejitev (isti osebi najvec enkrat na 10 minut, najvec 30 na uro)
create function public.romi_invite_create(p_from uuid, p_room uuid, p_ids uuid[], p_msg text, p_when text, p_at timestamptz)
returns table (id uuid, to_id uuid, to_name text, state text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_room public.romi_rooms; v_open boolean; v_testers uuid[]; v_n int; v_id uuid; v_new uuid; v_name text; v_from text; v_mute boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('romi-inv-' || p_from::text, 0));
  select c.open, c.testers into v_open, v_testers from public.romi_invite_cfg c where c.id = 1;
  if not coalesce(v_open, false) and not (p_from = any (v_testers)) then raise exception 'Povabila še niso vklopljena.' using errcode = 'P0001'; end if;
  select * into v_room from public.romi_rooms r where r.id = p_room;
  if v_room.id is null then raise exception 'Te sobe ni več.' using errcode = 'P0001'; end if;
  if v_room.admin <> p_from then raise exception 'Povabi lahko samo admin sobe.' using errcode = 'P0001'; end if;
  if v_room.private or v_room.status <> 'waiting' then raise exception 'V to sobo ni več mogoče povabiti.' using errcode = 'P0001'; end if;
  delete from public.romi_invites i where i.created_at < now() - interval '7 days';
  select count(*) into v_n from public.romi_invites i where i.from_id = p_from and i.created_at > now() - interval '1 hour';
  v_from := public.romi_live_name(p_from);
  for v_id in select distinct u from unnest(p_ids) u limit 12 loop
    v_name := public.romi_live_name(v_id);
    if v_name is null then continue; end if;
    if v_id = p_from and v_open then continue; end if;
    if not v_open and not (v_id = any (v_testers)) then continue; end if;
    if exists (select 1 from public.romi_invites i where i.from_id = p_from and i.to_id = v_id and i.created_at > now() - interval '10 minutes') then
      return query select null::uuid, v_id, v_name, 'wait'::text; continue;
    end if;
    if v_n >= 30 then return query select null::uuid, v_id, v_name, 'limit'::text; continue; end if;
    v_mute := exists (select 1 from public.romi_invite_mute m where m.user_id = v_id and m.muted_id = p_from);
    insert into public.romi_invites (room_id, from_id, to_id, from_name, to_name, msg, when_txt, at, muted)
      values (p_room, p_from, v_id, v_from, v_name, p_msg, p_when, p_at, v_mute) returning romi_invites.id into v_new;
    v_n := v_n + 1;
    return query select v_new, v_id, v_name, case when v_mute then 'muted' else 'sent' end;
  end loop;
  -- soba za kasnejsi termin naj ga docaka (cakalnice se sicer pobrisejo po 60 minutah)
  if p_at is not null then update public.romi_rooms r set updated_at = greatest(r.updated_at, p_at) where r.id = p_room and r.status = 'waiting'; end if;
end $$;
revoke all on function public.romi_invite_create(uuid, uuid, uuid[], text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.romi_invite_create(uuid, uuid, uuid[], text, text, timestamptz) to service_role;

-- koga lahko povabim: igralci Romija, najprej tisti, s katerimi sem ze igral
create function public.romi_invite_people(p_user uuid)
returns table (id uuid, name text, push boolean, last_at timestamptz, crew boolean)
language sql stable security definer set search_path = '' as $$
  with cfg as (select c.open, c.testers from public.romi_invite_cfg c where c.id = 1),
  h as (select x.user_ids, x.finished_at from public.romi_history x where p_user = any (x.user_ids) and x.kind = 'room' order by x.finished_at desc limit 200),
  met as (select u, max(h.finished_at) t from h, unnest(h.user_ids) u group by u),
  lastg as (select h.user_ids from h where cardinality(h.user_ids) > 1 order by h.finished_at desc limit 1),
  ppl as (select s.user_id u from public.romi_stats s union select met.u from met union select unnest(cfg.testers) from cfg where not cfg.open)
  select p.u, public.romi_live_name(p.u), exists (select 1 from public.romi_push d where d.user_id = p.u), met.t,
         coalesce(p.u = any ((select lastg.user_ids from lastg)::uuid[]), false)
  from ppl p left join met on met.u = p.u, cfg
  where (cfg.open and p.u <> p_user or not cfg.open and p.u = any (cfg.testers)) and exists (select 1 from auth.users a where a.id = p.u)
  order by met.t desc nulls last, 2 limit 60;
$$;
revoke all on function public.romi_invite_people(uuid) from public, anon, authenticated;
grant execute on function public.romi_invite_people(uuid) to service_role;
