-- Make Clerk profile provisioning idempotent without ever merging identities by email.
-- A different Clerk subject claiming an existing verified email is an explicit conflict.
-- Existing profiles, workspace memberships, and workspace ownership are left untouched.

create or replace function public.ensure_clerk_profile(
  p_clerk_user_id text,
  p_email text,
  p_display_name text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id text;
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
begin
  if p_clerk_user_id is null or p_clerk_user_id !~ '^user_[A-Za-z0-9]+$' then
    raise exception 'A valid Clerk user ID is required';
  end if;

  if v_email is null or pg_catalog.length(v_email) < 3 then
    raise exception 'A verified Clerk email is required';
  end if;

  -- Fast, descriptive path for an already-present conflicting identity.
  -- Lock the matching profile while deciding; do not read or mutate its workspace data.
  perform 1
    from public.profiles p
   where pg_catalog.lower(p.email) = v_email
     and p.id <> p_clerk_user_id
   for update;

  if found then
    raise exception using
      errcode = 'P0001',
      message = 'CLERK_EMAIL_IDENTITY_CONFLICT',
      detail = 'A profile with this verified email belongs to a different Clerk user ID. No profile or workspace data was changed.';
  end if;

  begin
    insert into public.profiles (id, email, display_name)
    values (
      p_clerk_user_id,
      v_email,
      nullif(pg_catalog.btrim(coalesce(p_display_name, '')), '')
    )
    on conflict (id) do update
      set email = excluded.email,
          display_name = coalesce(excluded.display_name, public.profiles.display_name),
          updated_at = pg_catalog.now()
    returning id into v_user_id;
  exception
    when unique_violation then
      -- Covers a concurrent insert racing the pre-check as well as the unique
      -- lower(email) index. Never resolve this by changing the other profile ID.
      raise exception using
        errcode = 'P0001',
        message = 'CLERK_EMAIL_IDENTITY_CONFLICT',
        detail = 'A profile with this verified email belongs to a different Clerk user ID. No profile or workspace data was changed.';
  end;

  return v_user_id;
end;
$$;

revoke all on function public.ensure_clerk_profile(text, text, text)
  from public, anon, authenticated;
grant execute on function public.ensure_clerk_profile(text, text, text)
  to service_role;
