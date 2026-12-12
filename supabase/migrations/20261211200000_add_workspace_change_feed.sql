-- Workspace-scoped, ordered change feed for mobile pull synchronization.
-- A per-workspace row lock makes revisions commit-ordered, avoiding sequence gaps
-- that could cause a client cursor to skip a transaction that commits late.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.workspace_sync_cursors (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0)
);

create table private.workspace_changes (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  revision bigint not null check (revision > 0),
  table_name text not null check (table_name in (
    'vehicles', 'drivers', 'vehicle_driver_assignments', 'trips',
    'trip_collections', 'expenses', 'driver_settlements',
    'driver_settlement_payments'
  )),
  record_id uuid not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, revision)
);

create index workspace_changes_workspace_revision_idx
  on private.workspace_changes(workspace_id, revision);

alter table private.workspace_sync_cursors enable row level security;
alter table private.workspace_changes enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

create or replace function private.capture_workspace_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_workspace_id uuid;
  v_record_id uuid;
  v_revision bigint;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  v_workspace_id := (v_row ->> 'workspace_id')::uuid;
  v_record_id := (v_row ->> 'id')::uuid;

  if v_workspace_id is null or v_record_id is null then
    raise exception 'workspace change feed requires workspace_id and id';
  end if;

  insert into private.workspace_sync_cursors (workspace_id, revision)
  values (v_workspace_id, 0)
  on conflict (workspace_id) do nothing;

  -- The row lock is held until the business transaction commits. Revisions
  -- therefore reflect commit order within a workspace, not device clocks.
  update private.workspace_sync_cursors
     set revision = revision + 1
   where workspace_id = v_workspace_id
   returning revision into v_revision;

  insert into private.workspace_changes (
    workspace_id, revision, table_name, record_id, operation, payload
  ) values (
    v_workspace_id, v_revision, tg_table_name, v_record_id, tg_op, v_row
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.capture_workspace_change() from public, anon, authenticated;

create trigger vehicles_capture_workspace_change
after insert or update or delete on public.vehicles
for each row execute function private.capture_workspace_change();

create trigger drivers_capture_workspace_change
after insert or update or delete on public.drivers
for each row execute function private.capture_workspace_change();

create trigger vehicle_driver_assignments_capture_workspace_change
after insert or update or delete on public.vehicle_driver_assignments
for each row execute function private.capture_workspace_change();

create trigger trips_capture_workspace_change
after insert or update or delete on public.trips
for each row execute function private.capture_workspace_change();

create trigger trip_collections_capture_workspace_change
after insert or update or delete on public.trip_collections
for each row execute function private.capture_workspace_change();

create trigger expenses_capture_workspace_change
after insert or update or delete on public.expenses
for each row execute function private.capture_workspace_change();

create trigger driver_settlements_capture_workspace_change
after insert or update or delete on public.driver_settlements
for each row execute function private.capture_workspace_change();

create trigger driver_settlement_payments_capture_workspace_change
after insert or update or delete on public.driver_settlement_payments
for each row execute function private.capture_workspace_change();

-- Seed a full initial snapshot so devices installed after this migration can
-- download records that existed before the change feed was introduced.
with snapshot as (
  select workspace_id, 1 as entity_order, created_at, id,
         'vehicles'::text as table_name, to_jsonb(v) as payload
    from public.vehicles v
  union all
  select workspace_id, 2, created_at, id, 'drivers', to_jsonb(d)
    from public.drivers d
  union all
  select workspace_id, 3, created_at, id, 'vehicle_driver_assignments', to_jsonb(a)
    from public.vehicle_driver_assignments a
  union all
  select workspace_id, 4, created_at, id, 'trips', to_jsonb(t)
    from public.trips t
  union all
  select workspace_id, 5, created_at, id, 'trip_collections', to_jsonb(c)
    from public.trip_collections c
  union all
  select workspace_id, 6, created_at, id, 'expenses', to_jsonb(e)
    from public.expenses e
  union all
  select workspace_id, 7, created_at, id, 'driver_settlements', to_jsonb(s)
    from public.driver_settlements s
  union all
  select workspace_id, 8, created_at, id, 'driver_settlement_payments', to_jsonb(p)
    from public.driver_settlement_payments p
),
numbered as (
  select workspace_id,
         row_number() over (
           partition by workspace_id
           order by entity_order, created_at, id
         )::bigint as revision,
         table_name, id as record_id, payload
    from snapshot
)
insert into private.workspace_changes (
  workspace_id, revision, table_name, record_id, operation, payload
)
select workspace_id, revision, table_name, record_id, 'INSERT', payload
  from numbered;

insert into private.workspace_sync_cursors (workspace_id, revision)
select workspace_id, max(revision)
  from private.workspace_changes
 group by workspace_id
on conflict (workspace_id) do update
  set revision = greatest(
    private.workspace_sync_cursors.revision,
    excluded.revision
  );

create or replace function public.pull_workspace_changes(
  p_workspace_id uuid,
  p_after_revision text default '0',
  p_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
  v_current_revision bigint := 0;
  v_after_revision bigint;
  v_next_revision bigint;
  v_changes jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  if p_after_revision is null or p_after_revision !~ '^[0-9]{1,19}$' then
    raise exception 'invalid sync cursor';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'sync page size must be between 1 and 500';
  end if;

  if p_workspace_id is null then
    raise exception 'workspace id required';
  end if;

  select wm.workspace_id
    into v_workspace_id
    from public.workspace_members wm
   where wm.user_id = v_user_id
     and wm.workspace_id = p_workspace_id
   limit 1;

  if v_workspace_id is null then
    raise exception 'workspace membership required';
  end if;

  select coalesce((
    select c.revision
      from private.workspace_sync_cursors c
     where c.workspace_id = v_workspace_id
  ), 0)
  into v_current_revision;

  v_after_revision := p_after_revision::bigint;
  if v_after_revision > v_current_revision then
    raise exception 'sync cursor is ahead of the workspace; a full resync is required';
  end if;

  select
    coalesce(max(page.revision), v_after_revision),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'revision', page.revision::text,
          'table_name', page.table_name,
          'record_id', page.record_id::text,
          'operation', page.operation,
          'payload', page.payload,
          'created_at', page.created_at
        ) order by page.revision
      ),
      '[]'::jsonb
    )
  into v_next_revision, v_changes
  from (
    select c.revision, c.table_name, c.record_id,
           c.operation, c.payload, c.created_at
      from private.workspace_changes c
     where c.workspace_id = v_workspace_id
       and c.revision > v_after_revision
     order by c.revision
     limit p_limit
  ) page;

  return jsonb_build_object(
    'workspace_id', v_workspace_id::text,
    'next_cursor', v_next_revision::text,
    'changes', v_changes
  );
end;
$$;

revoke all on function public.pull_workspace_changes(uuid, text, integer) from public, anon;
grant execute on function public.pull_workspace_changes(uuid, text, integer) to authenticated;

comment on function public.pull_workspace_changes(uuid, text, integer) is
  'Returns ordered workspace changes for an authenticated member. The supplied workspace must be an active membership of auth.uid().';
