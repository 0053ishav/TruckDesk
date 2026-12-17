-- Recoverable deletion tombstones for trips and financial records.
-- Rows remain in place so relationships and payment evidence are preserved.
alter table public.trips add column if not exists deleted_at timestamptz;
alter table public.trip_collections add column if not exists deleted_at timestamptz;
alter table public.expenses add column if not exists deleted_at timestamptz;
alter table public.driver_settlements add column if not exists deleted_at timestamptz;
alter table public.driver_settlement_payments add column if not exists deleted_at timestamptz;

create index if not exists idx_trips_workspace_deleted_at on public.trips (workspace_id, deleted_at);
create index if not exists idx_trip_collections_workspace_deleted_at on public.trip_collections (workspace_id, deleted_at);
create index if not exists idx_expenses_workspace_deleted_at on public.expenses (workspace_id, deleted_at);
create index if not exists idx_driver_settlements_workspace_deleted_at on public.driver_settlements (workspace_id, deleted_at);
create index if not exists idx_driver_settlement_payments_workspace_deleted_at on public.driver_settlement_payments (workspace_id, deleted_at);

-- The existing financial UPDATE policies only authorize void transitions.
-- Recoverable deletion and restoration update deleted_at without changing
-- voided_at, so owners need an explicit owner-scoped UPDATE policy as well.
-- Keep the workspace-membership predicate in both USING and WITH CHECK.
drop policy if exists trip_collections_update_owner on public.trip_collections;
create policy trip_collections_update_owner
  on public.trip_collections
  for update
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = trip_collections.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  )
  with check (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = trip_collections.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  );

drop policy if exists expenses_update_owner on public.expenses;
create policy expenses_update_owner
  on public.expenses
  for update
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = expenses.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  )
  with check (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = expenses.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  );

drop policy if exists driver_settlements_update_owner on public.driver_settlements;
create policy driver_settlements_update_owner
  on public.driver_settlements
  for update
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = driver_settlements.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  )
  with check (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = driver_settlements.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  );

drop policy if exists driver_settlement_payments_update_owner on public.driver_settlement_payments;
create policy driver_settlement_payments_update_owner
  on public.driver_settlement_payments
  for update
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = driver_settlement_payments.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  )
  with check (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = driver_settlement_payments.workspace_id
        and wm.user_id = (select public.current_user_id())
        and wm.role = 'owner'
    )
  );

-- A deleted settlement no longer occupies the one-active-settlement slot for a trip.
drop index if exists public.driver_settlements_one_active_per_trip_driver;
create unique index driver_settlements_one_active_per_trip_driver
  on public.driver_settlements(workspace_id, trip_id, driver_id)
  where voided_at is null and deleted_at is null;
