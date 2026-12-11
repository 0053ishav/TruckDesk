-- Switch Truck Desk identity from Supabase Auth UUIDs to Clerk subjects.
-- Internal UUIDs are deliberately preserved so workspace and financial history do not change.
alter table public.profiles
  add column if not exists clerk_user_id text,
  add column if not exists email text;
alter table public.profiles alter column id set default gen_random_uuid();

-- Preserve existing Supabase-authenticated owners by carrying their verified account email
-- into the profile. The first Clerk login can then claim the same internal UUID by email.
update public.profiles p
   set email = u.email
  from auth.users u
 where u.id = p.id
   and p.email is null
   and u.email is not null;

create unique index if not exists profiles_clerk_user_id_unique
  on public.profiles(clerk_user_id) where clerk_user_id is not null;
create unique index if not exists profiles_email_lower_unique
  on public.profiles(lower(email)) where email is not null;

-- Replace auth.users foreign keys with Truck Desk profile foreign keys.
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.workspaces drop constraint if exists workspaces_created_by_fkey;
alter table public.workspace_members drop constraint if exists workspace_members_user_id_fkey;
alter table public.service_directory drop constraint if exists service_directory_reviewed_by_fkey;

alter table public.workspaces
  add constraint workspaces_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete restrict;
alter table public.workspace_members
  add constraint workspace_members_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete cascade;

-- Resolve the Clerk JWT subject to Truck Desk's stable internal UUID.
-- This function is SECURITY DEFINER to avoid RLS recursion while reading profiles.
create or replace function public.current_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
   where p.clerk_user_id = (select auth.jwt() ->> 'sub')
   limit 1;
$$;
revoke all on function public.current_user_id() from public, anon;
grant execute on function public.current_user_id() to authenticated;
-- Never allow a client to alter the Clerk subject or verified email mapping.
revoke insert, update on public.profiles from authenticated;
grant update (display_name, preferred_language, updated_at) on public.profiles to authenticated;

-- Only the trusted Edge Functions (service_role) can create or link identities.
create or replace function public.ensure_clerk_profile(
  p_clerk_user_id text,
  p_email text,
  p_display_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_existing_clerk_id text;
begin
  if p_clerk_user_id is null or p_clerk_user_id !~ '^user_[A-Za-z0-9]+$' then
    raise exception 'A valid Clerk user id is required';
  end if;
  if p_email is null or pg_catalog.length(pg_catalog.btrim(p_email)) < 3 then
    raise exception 'A verified Clerk email is required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(p_email)));

  select p.id into v_user_id
    from public.profiles p
   where p.clerk_user_id = p_clerk_user_id
   limit 1;
  if v_user_id is not null then
    update public.profiles
       set email = pg_catalog.lower(pg_catalog.btrim(p_email)),
           display_name = coalesce(nullif(pg_catalog.btrim(p_display_name), ''), display_name),
           updated_at = pg_catalog.now()
     where id = v_user_id;
    return v_user_id;
  end if;

  select p.id, p.clerk_user_id
    into v_user_id, v_existing_clerk_id
    from public.profiles p
   where pg_catalog.lower(p.email) = pg_catalog.lower(pg_catalog.btrim(p_email))
   limit 1
   for update;

  if v_user_id is not null then
    if v_existing_clerk_id is not null and v_existing_clerk_id <> p_clerk_user_id then
      raise exception 'This email is already linked to another Clerk account';
    end if;
    update public.profiles
       set clerk_user_id = p_clerk_user_id,
           email = pg_catalog.lower(pg_catalog.btrim(p_email)),
           display_name = coalesce(nullif(pg_catalog.btrim(p_display_name), ''), display_name),
           updated_at = pg_catalog.now()
     where id = v_user_id;
    return v_user_id;
  end if;

  insert into public.profiles (clerk_user_id, email, display_name)
  values (
    p_clerk_user_id,
    pg_catalog.lower(pg_catalog.btrim(p_email)),
    nullif(pg_catalog.btrim(coalesce(p_display_name, '')), '')
  )
  returning id into v_user_id;
  return v_user_id;
end;
$$;
revoke all on function public.ensure_clerk_profile(text, text, text) from public, anon, authenticated;
grant execute on function public.ensure_clerk_profile(text, text, text) to service_role;

-- Rebuild the policies so no user-facing policy casts a Clerk string subject to UUID.
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select public.current_user_id()));
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = (select public.current_user_id()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select public.current_user_id()))
  with check (id = (select public.current_user_id()));

drop policy if exists workspaces_select_member on public.workspaces;
drop policy if exists workspaces_update_owner on public.workspaces;
create policy workspaces_select_member on public.workspaces
  for select to authenticated using (
    exists (select 1 from public.workspace_members wm
      where wm.workspace_id = public.workspaces.id
        and wm.user_id = (select public.current_user_id()))
  );
create policy workspaces_update_owner on public.workspaces
  for update to authenticated using (
    exists (select 1 from public.workspace_members wm
      where wm.workspace_id = public.workspaces.id
        and wm.user_id = (select public.current_user_id()) and wm.role = 'owner')
  ) with check (
    exists (select 1 from public.workspace_members wm
      where wm.workspace_id = public.workspaces.id
        and wm.user_id = (select public.current_user_id()) and wm.role = 'owner')
  );

drop policy if exists workspace_members_select_self on public.workspace_members;
create policy workspace_members_select_self on public.workspace_members
  for select to authenticated using (user_id = (select public.current_user_id()));

do $$
declare t text;
begin
  foreach t in array array[
    'vehicles','drivers','vehicle_driver_assignments','trips',
    'vehicle_documents','reminders','compliance_records','vehicle_maintenance_events'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_owner', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id())))',
      t || '_select_member', t, t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      t || '_insert_owner', t, t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner'')) with check (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      t || '_update_owner', t, t, t
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      t || '_delete_owner', t, t
    );
  end loop;

  foreach t in array array['trip_collections','expenses','driver_settlements','driver_settlement_payments'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_void_owner', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id())))',
      t || '_select_member', t, t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      t || '_insert_owner', t, t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (voided_at is null and exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner'')) with check (voided_at is not null and exists (select 1 from public.workspace_members wm where wm.workspace_id = public.%I.workspace_id and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      t || '_void_owner', t, t, t
    );
  end loop;
end $$;

-- Private Storage policies must resolve the same Clerk subject.
do $$
declare b text; p text;
begin
  foreach b in array array['trip-receipts','vehicle-documents'] loop
    p := replace(b, '-', '_');
    execute format('drop policy if exists truck_desk_%s_select_owner on storage.objects', p);
    execute format('drop policy if exists truck_desk_%s_insert_owner on storage.objects', p);
    execute format('drop policy if exists truck_desk_%s_update_owner on storage.objects', p);
    execute format('drop policy if exists truck_desk_%s_delete_owner on storage.objects', p);
    execute format(
      'create policy truck_desk_%s_select_owner on storage.objects for select to authenticated using (bucket_id = %L and exists (select 1 from public.workspace_members wm where wm.workspace_id::text = (storage.foldername(name))[1] and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      p, b
    );
    execute format(
      'create policy truck_desk_%s_insert_owner on storage.objects for insert to authenticated with check (bucket_id = %L and exists (select 1 from public.workspace_members wm where wm.workspace_id::text = (storage.foldername(name))[1] and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      p, b
    );
    execute format(
      'create policy truck_desk_%s_update_owner on storage.objects for update to authenticated using (bucket_id = %L and exists (select 1 from public.workspace_members wm where wm.workspace_id::text = (storage.foldername(name))[1] and wm.user_id = (select public.current_user_id()) and wm.role = ''owner'')) with check (bucket_id = %L and exists (select 1 from public.workspace_members wm where wm.workspace_id::text = (storage.foldername(name))[1] and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      p, b, b
    );
    execute format(
      'create policy truck_desk_%s_delete_owner on storage.objects for delete to authenticated using (bucket_id = %L and exists (select 1 from public.workspace_members wm where wm.workspace_id::text = (storage.foldername(name))[1] and wm.user_id = (select public.current_user_id()) and wm.role = ''owner''))',
      p, b
    );
  end loop;
end $$;

-- Change feed authorization now resolves the Clerk subject to the internal UUID.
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
  v_user_id uuid := public.current_user_id();
  v_workspace_id uuid;
  v_current_revision bigint := 0;
  v_after_revision bigint;
  v_next_revision bigint;
  v_changes jsonb := '[]'::jsonb;
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  if p_after_revision is null or p_after_revision !~ '^[0-9]{1,19}$' then raise exception 'invalid sync cursor'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'sync page size must be between 1 and 500'; end if;
  if p_workspace_id is null then raise exception 'workspace id required'; end if;

  select wm.workspace_id into v_workspace_id
    from public.workspace_members wm
   where wm.user_id = v_user_id and wm.workspace_id = p_workspace_id
   limit 1;
  if v_workspace_id is null then raise exception 'workspace membership required'; end if;

  select coalesce((select c.revision from private.workspace_sync_cursors c where c.workspace_id = v_workspace_id), 0)
    into v_current_revision;
  v_after_revision := p_after_revision::bigint;
  if v_after_revision > v_current_revision then raise exception 'sync cursor is ahead of the workspace; a full resync is required'; end if;

  select coalesce(max(page.revision), v_after_revision),
         coalesce(jsonb_agg(jsonb_build_object(
           'revision', page.revision::text, 'table_name', page.table_name,
           'record_id', page.record_id::text, 'operation', page.operation,
           'payload', page.payload, 'created_at', page.created_at
         ) order by page.revision), '[]'::jsonb)
    into v_next_revision, v_changes
    from (
      select c.revision, c.table_name, c.record_id, c.operation, c.payload, c.created_at
        from private.workspace_changes c
       where c.workspace_id = v_workspace_id and c.revision > v_after_revision
       order by c.revision limit p_limit
    ) page;

  return jsonb_build_object('workspace_id', v_workspace_id::text, 'next_cursor', v_next_revision::text, 'changes', v_changes);
end;
$$;

-- Bootstrap uses the already-verified Clerk identity mapping, not auth.users.
create or replace function public.bootstrap_owner_workspace(
  p_user_id uuid,
  p_display_name text,
  p_workspace_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_workspace_id uuid;
begin
  if p_user_id is null or not exists (
    select 1 from public.profiles p where p.id = p_user_id and p.clerk_user_id is not null and p.email is not null
  ) then raise exception 'A verified Clerk profile is required'; end if;
  if p_display_name is null or pg_catalog.length(pg_catalog.btrim(p_display_name)) not between 2 and 120 then
    raise exception 'Display name must contain 2 to 120 characters';
  end if;
  if p_workspace_name is null or pg_catalog.length(pg_catalog.btrim(p_workspace_name)) not between 2 and 120 then
    raise exception 'Workspace name must contain 2 to 120 characters';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('truck-desk-first-owner-bootstrap'));
  if exists (select 1 from public.workspaces) then raise exception 'Truck Desk owner workspace already initialized'; end if;

  insert into public.profiles (id, display_name)
  values (p_user_id, pg_catalog.btrim(p_display_name))
  on conflict (id) do update set display_name = excluded.display_name, updated_at = pg_catalog.now();

  insert into public.workspaces (name, created_by)
  values (pg_catalog.btrim(p_workspace_name), p_user_id)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, p_user_id, 'owner');
  return v_workspace_id;
end;
$$;
revoke all on function public.bootstrap_owner_workspace(uuid, text, text) from public, anon, authenticated;
grant execute on function public.bootstrap_owner_workspace(uuid, text, text) to service_role;
