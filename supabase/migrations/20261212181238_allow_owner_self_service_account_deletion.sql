-- Owner-only self-service deletion. The profile can be deleted only after its owned workspace is gone.
grant delete on public.workspaces, public.profiles to authenticated;

create policy workspaces_delete_owner
on public.workspaces
for delete
to authenticated
using (
  created_by = (select public.current_user_id())
  and exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspaces.id
      and wm.user_id = (select public.current_user_id())
      and wm.role = 'owner'
  )
);

create policy profiles_delete_self_after_workspace
on public.profiles
for delete
to authenticated
using (
  id = (select public.current_user_id())
  and not exists (
    select 1 from public.workspaces w
    where w.created_by = profiles.id
  )
);
