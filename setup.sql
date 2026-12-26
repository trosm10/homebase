-- =====================================================================
-- Homebase: database setup
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run more than once.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- Tables ----------------------------------------------------

-- One row per person (you and your wife). Created by the app on first sign-in.
create table if not exists public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  name        text not null,
  ntfy_topic  text,                      -- private push channel for this person's phone
  created_at  timestamptz not null default now()
);

-- Notes and to-dos.
create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  author      uuid references auth.users default auth.uid(),
  kind        text not null default 'note' check (kind in ('note', 'todo')),
  title       text,
  body        text,
  tags        text[] not null default '{}',
  pinned      boolean not null default false,
  done        boolean not null default false
);

-- Reminders. The database itself sends them (see send_due_reminders below),
-- so they arrive even when nobody has the app open.
create table if not exists public.reminders (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users default auth.uid(),
  message     text not null,
  remind_at   timestamptz not null,
  recipients  uuid[] not null,           -- profile ids to notify
  repeat      text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  note_id     uuid references public.notes on delete cascade,
  link        text,                      -- tapping the notification opens this (the app)
  sent_at     timestamptz,               -- last time it was sent
  active      boolean not null default true
);

create index if not exists reminders_due_idx on public.reminders (remind_at) where active;

-- ---------- Security --------------------------------------------------
-- Only signed-in users can read or write anything. You will create exactly
-- two accounts and turn public sign-ups off, so "signed in" means "you two".

alter table public.profiles  enable row level security;
alter table public.notes     enable row level security;
alter table public.reminders enable row level security;

drop policy if exists "profiles read"   on public.profiles;
drop policy if exists "profiles insert" on public.profiles;
drop policy if exists "profiles update" on public.profiles;
create policy "profiles read"   on public.profiles for select to authenticated using (true);
create policy "profiles insert" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "notes all" on public.notes;
create policy "notes all" on public.notes for all to authenticated using (true) with check (true);

drop policy if exists "reminders all" on public.reminders;
create policy "reminders all" on public.reminders for all to authenticated using (true) with check (true);

-- ---------- Live updates (her phone updates the moment you add something) ----

do $$
begin
  begin alter publication supabase_realtime add table public.notes;     exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.reminders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles;  exception when duplicate_object then null; end;
end $$;

-- ---------- Reminder sender -------------------------------------------
-- Runs every minute. Finds reminders that are due, pushes them to each
-- recipient's phone through ntfy.sh (free), then either marks them sent or
-- moves repeating ones to their next time.

create or replace function public.send_due_reminders()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r     record;
  p     record;
  who   text;
  nxt   timestamptz;
  step  interval;
begin
  for r in
    select * from reminders
    where active
      and remind_at <= now()
      and (sent_at is null or sent_at < remind_at)
    for update skip locked
  loop
    select name into who from profiles where id = r.created_by;

    for p in
      select * from profiles
      where id = any (r.recipients) and coalesce(ntfy_topic, '') <> ''
    loop
      perform net.http_post(
        url     := 'https://ntfy.sh',
        body    := jsonb_strip_nulls(jsonb_build_object(
                     'topic',    p.ntfy_topic,
                     'title',    case
                                   when r.created_by = p.id or who is null then 'Reminder'
                                   else 'Reminder from ' || who
                                 end,
                     'message',  r.message,
                     'tags',     jsonb_build_array('bell'),
                     'priority', 4,
                     'click',    r.link
                   )),
        headers := '{"Content-Type": "application/json"}'::jsonb
      );
    end loop;

    if r.repeat = 'none' then
      update reminders set sent_at = now(), active = false where id = r.id;
    else
      step := case r.repeat
                when 'daily'   then interval '1 day'
                when 'weekly'  then interval '7 days'
                else                interval '1 month'
              end;
      nxt := r.remind_at;
      while nxt <= now() loop
        nxt := nxt + step;
      end loop;
      update reminders set sent_at = now(), remind_at = nxt where id = r.id;
    end if;
  end loop;
end;
$$;

revoke all on function public.send_due_reminders() from public, anon, authenticated;

-- Schedule it every minute (replaces any earlier schedule with the same name).
do $$
begin
  perform cron.unschedule('homebase-reminders')
  where exists (select 1 from cron.job where jobname = 'homebase-reminders');
end $$;

select cron.schedule('homebase-reminders', '* * * * *', $$select public.send_due_reminders();$$);
