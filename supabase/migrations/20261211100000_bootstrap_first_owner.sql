-- Create the first Truck Desk owner workspace through a trusted Edge Function only.
-- The Edge Function verifies the caller's JWT, confirmed email, and server-side email allowlist.
-- This RPC is not executable by anon/authenticated clients.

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
declare
  v_workspace_id uuid;
  v_email_confirmed_at timestamptz;
begin
  if p_user_id is null then
    raise exception 'A user id is required';
  end if;

  if p_display_name is null or pg_catalog.length(pg_catalog.btrim(p_display_name)) not between 2 and 120 then
    raise exception 'Display name must contain 2 to 120 characters';
  end if;

  if p_workspace_name is null or pg_catalog.length(pg_catalog.btrim(p_workspace_name)) not between 2 and 120 then
    raise exception 'Workspace name must contain 2 to 120 characters';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('truck-desk-first-owner-bootstrap'));

  select u.email_confirmed_at
    into v_email_confirmed_at
    from auth.users as u
    where u.id = p_user_id;

  if v_email_confirmed_at is null then
    raise exception 'The owner email must be verified';
  end if;

  if exists (select 1 from public.workspaces) then
    raise exception 'Truck Desk owner workspace already initialized';
  end if;

  insert into public.profiles (id, display_name)
  values (p_user_id, pg_catalog.btrim(p_display_name))
  on conflict (id) do update
    set display_name = excluded.display_name,
        updated_at = pg_catalog.now();

  insert into public.workspaces (name, created_by)
  values (pg_catalog.btrim(p_workspace_name), p_user_id)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, p_user_id, 'owner');

  return v_workspace_id;
end;
$$;

revoke all on function public.bootstrap_owner_workspace(uuid, text, text) from public;
revoke all on function public.bootstrap_owner_workspace(uuid, text, text) from anon;
revoke all on function public.bootstrap_owner_workspace(uuid, text, text) from authenticated;
grant execute on function public.bootstrap_owner_workspace(uuid, text, text) to service_role;
