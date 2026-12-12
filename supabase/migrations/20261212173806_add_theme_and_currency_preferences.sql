-- User appearance/display preferences are personal; business currency belongs to the workspace.
-- Existing financial rows remain in their original INR paise representation.
alter table public.profiles
  add column if not exists theme_preference text not null default 'system'
    check (theme_preference in ('light', 'dark', 'system')),
  add column if not exists display_currency text not null default 'INR'
    check (display_currency ~ '^[A-Z]{3}$');

alter table public.workspaces
  add column if not exists business_currency text not null default 'INR'
    check (business_currency ~ '^[A-Z]{3}$');

-- The Clerk migration narrowed profile update privileges. Add only preference columns.
grant update (theme_preference, display_currency) on public.profiles to authenticated;

comment on column public.profiles.theme_preference is 'Per-user appearance preference: light, dark, or system.';
comment on column public.profiles.display_currency is 'Per-user preferred display currency; conversion requires an explicit stored rate snapshot.';
comment on column public.workspaces.business_currency is 'Workspace reporting/default currency. Existing INR paise records are not rewritten by changing this setting.';
