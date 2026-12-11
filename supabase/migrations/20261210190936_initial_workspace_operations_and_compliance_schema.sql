-- Truck Desk clean-install baseline.
-- This squashed snapshot contains the final state represented by remote migration versions
-- 20261210190936, 20261210191003 and 20261210191024. The latter two files are history markers.

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text,
 preferred_language text not null default 'en' check (preferred_language in ('en','hi')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.workspaces (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 120),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.workspace_members (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'owner' check (role in ('owner','manager','viewer')),
 created_at timestamptz not null default now(),
 unique(workspace_id,user_id)
);
create unique index workspace_members_one_owner_per_workspace
 on public.workspace_members(workspace_id) where role='owner';

create table public.vehicles (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 nickname text,
 registration_number_normalized text not null,
 registration_number_display text not null,
 registration_state text,
 vehicle_category text not null default 'heavy_commercial',
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 archived_at timestamptz,
 unique(workspace_id,id),
 unique(workspace_id,registration_number_normalized),
 check(length(trim(registration_number_normalized)) between 4 and 20),
 check(length(trim(registration_number_display)) between 4 and 24)
);
create table public.drivers (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),
 phone text,
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 archived_at timestamptz,
 unique(workspace_id,id)
);
create table public.vehicle_driver_assignments (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 driver_id uuid not null,
 assigned_from date not null default current_date,
 assigned_to date,
 created_at timestamptz not null default now(),
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete cascade,
 foreign key(workspace_id,driver_id) references public.drivers(workspace_id,id) on delete restrict,
 check(assigned_to is null or assigned_to >= assigned_from),
 unique(workspace_id,id)
);
create unique index vehicle_driver_assignments_one_active_per_vehicle
 on public.vehicle_driver_assignments(workspace_id,vehicle_id) where assigned_to is null;

create table public.trips (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 driver_id uuid,
 origin text not null check(length(trim(origin)) between 1 and 160),
 destination text not null check(length(trim(destination)) between 1 and 160),
 start_date date not null default current_date,
 status text not null default 'in_progress' check(status in ('in_progress','completed','cancelled')),
 agreed_freight_paise bigint not null check(agreed_freight_paise > 0),
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 completed_at timestamptz,
 unique(workspace_id,id),
 unique(workspace_id,id,vehicle_id),
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete restrict,
 foreign key(workspace_id,driver_id) references public.drivers(workspace_id,id) on delete restrict
);
create table public.trip_collections (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 trip_id uuid not null,
 collection_type text not null check(collection_type in ('advance','subsequent')),
 amount_paise bigint not null check(amount_paise > 0),
 collection_date date not null default current_date,
 reference text,
 receipt_storage_key text,
 notes text,
 created_at timestamptz not null default now(),
 voided_at timestamptz,
 void_reason text,
 foreign key(workspace_id,trip_id) references public.trips(workspace_id,id) on delete restrict,
 unique(workspace_id,id)
);
create table public.expenses (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 trip_id uuid,
 category text not null check(category in ('diesel','toll','driver_allowance','food','loading_unloading','repair_maintenance','other')),
 amount_paise bigint not null check(amount_paise > 0),
 expense_date date not null default current_date,
 receipt_storage_key text,
 notes text,
 created_at timestamptz not null default now(),
 voided_at timestamptz,
 void_reason text,
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete restrict,
 foreign key(workspace_id,trip_id,vehicle_id) references public.trips(workspace_id,id,vehicle_id) on delete restrict,
 unique(workspace_id,id)
);
create table public.driver_settlements (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 trip_id uuid not null,
 driver_id uuid not null,
 amount_due_paise bigint check(amount_due_paise is null or amount_due_paise >= 0),
 notes text,
 created_at timestamptz not null default now(),
 voided_at timestamptz,
 void_reason text,
 foreign key(workspace_id,trip_id) references public.trips(workspace_id,id) on delete restrict,
 foreign key(workspace_id,driver_id) references public.drivers(workspace_id,id) on delete restrict,
 unique(workspace_id,id)
);
create unique index driver_settlements_one_active_per_trip_driver
 on public.driver_settlements(workspace_id,trip_id,driver_id) where voided_at is null;
create table public.driver_settlement_payments (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 settlement_id uuid not null,
 amount_paise bigint not null check(amount_paise > 0),
 payment_date date not null default current_date,
 reference text,
 notes text,
 created_at timestamptz not null default now(),
 voided_at timestamptz,
 void_reason text,
 foreign key(workspace_id,settlement_id) references public.driver_settlements(workspace_id,id) on delete restrict,
 unique(workspace_id,id)
);

create table public.service_directory (
 slug text primary key check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 title_en text not null,
 title_hi text,
 task_type text not null,
 applicable_state text,
 vehicle_categories text[] not null default '{}',
 provider_name text,
 official_url text,
 source_url text,
 instructions_en text,
 instructions_hi text,
 prerequisites jsonb not null default '[]'::jsonb,
 limitations jsonb not null default '[]'::jsonb,
 verification_status text not null default 'draft' check(verification_status in ('draft','verified','needs_review','retired')),
 last_verified_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 next_review_due date,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.vehicle_documents (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 document_type text not null,
 issue_date date,
 expiry_date date,
 storage_key text,
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete restrict,
 unique(workspace_id,id),
 check(expiry_date is null or issue_date is null or expiry_date >= issue_date)
);
create table public.reminders (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 task_type text not null,
 due_date date not null,
 notes text,
 status text not null default 'upcoming' check(status in ('upcoming','completed','dismissed')),
 date_source text not null default 'user_entered' check(date_source='user_entered'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete restrict,
 unique(workspace_id,id)
);
create table public.compliance_records (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 task_type text not null,
 payment_date date,
 amount_paise bigint check(amount_paise is null or amount_paise >= 0),
 currency text not null default 'INR' check(currency='INR'),
 reference_number text,
 receipt_storage_key text,
 notes text,
 record_status text not null default 'user_recorded' check(record_status='user_recorded'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete restrict,
 unique(workspace_id,id)
);
create table public.vehicle_maintenance_events (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 vehicle_id uuid not null,
 event_date date not null default current_date,
 category text not null,
 description text,
 cost_paise bigint check(cost_paise is null or cost_paise >= 0),
 odometer_km bigint check(odometer_km is null or odometer_km >= 0),
 next_service_date date,
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,vehicle_id) references public.vehicles(workspace_id,id) on delete restrict,
 unique(workspace_id,id)
);

create index vehicles_workspace_active_idx on public.vehicles(workspace_id,created_at desc) where archived_at is null;
create index drivers_workspace_active_idx on public.drivers(workspace_id,name) where archived_at is null;
create index trips_workspace_status_date_idx on public.trips(workspace_id,status,start_date desc);
create index trip_collections_workspace_trip_date_idx on public.trip_collections(workspace_id,trip_id,collection_date desc) where voided_at is null;
create index expenses_workspace_trip_date_idx on public.expenses(workspace_id,trip_id,expense_date desc) where voided_at is null;
create index driver_settlement_payments_workspace_settlement_date_idx on public.driver_settlement_payments(workspace_id,settlement_id,payment_date desc) where voided_at is null;
create index reminders_workspace_due_date_idx on public.reminders(workspace_id,due_date) where status='upcoming';
create index vehicle_documents_workspace_vehicle_idx on public.vehicle_documents(workspace_id,vehicle_id,expiry_date);
create index compliance_records_workspace_vehicle_date_idx on public.compliance_records(workspace_id,vehicle_id,payment_date desc);
create index maintenance_workspace_vehicle_date_idx on public.vehicle_maintenance_events(workspace_id,vehicle_id,event_date desc);
create index workspace_members_user_id_idx on public.workspace_members(user_id);
create index workspaces_created_by_idx on public.workspaces(created_by);
create index trips_workspace_vehicle_idx on public.trips(workspace_id,vehicle_id);
create index trips_workspace_driver_idx on public.trips(workspace_id,driver_id) where driver_id is not null;
create index assignments_workspace_driver_idx on public.vehicle_driver_assignments(workspace_id,driver_id);
create index expenses_workspace_vehicle_idx on public.expenses(workspace_id,vehicle_id);
create index expenses_workspace_trip_vehicle_idx on public.expenses(workspace_id,trip_id,vehicle_id) where trip_id is not null;
create index driver_settlements_workspace_driver_idx on public.driver_settlements(workspace_id,driver_id);
create index reminders_workspace_vehicle_idx on public.reminders(workspace_id,vehicle_id);
create index service_directory_reviewed_by_idx on public.service_directory(reviewed_by) where reviewed_by is not null;

do $$ declare t text; begin
 foreach t in array array['profiles','workspaces','workspace_members','vehicles','drivers','vehicle_driver_assignments','trips','trip_collections','expenses','driver_settlements','driver_settlement_payments','service_directory','vehicle_documents','reminders','compliance_records','vehicle_maintenance_events']
 loop execute format('alter table public.%I enable row level security',t); end loop;
end $$;
create policy profiles_select_own on public.profiles for select to authenticated using(id=(select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated with check(id=(select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy workspaces_select_member on public.workspaces for select to authenticated using(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.workspaces.id and wm.user_id=(select auth.uid())));
create policy workspaces_update_owner on public.workspaces for update to authenticated using(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.workspaces.id and wm.user_id=(select auth.uid()) and wm.role='owner')) with check(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.workspaces.id and wm.user_id=(select auth.uid()) and wm.role='owner'));
create policy workspace_members_select_self on public.workspace_members for select to authenticated using(user_id=(select auth.uid()));

do $$
declare t text;
begin
 foreach t in array array['vehicles','drivers','vehicle_driver_assignments','trips','vehicle_documents','reminders','compliance_records','vehicle_maintenance_events'] loop
  execute format('create policy %I on public.%I for select to authenticated using(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid())))',t||'_select_member',t,t);
  execute format('create policy %I on public.%I for insert to authenticated with check(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner''))',t||'_insert_owner',t,t);
  execute format('create policy %I on public.%I for update to authenticated using(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner'')) with check(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner''))',t||'_update_owner',t,t,t);
  execute format('create policy %I on public.%I for delete to authenticated using(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner''))',t||'_delete_owner',t,t);
 end loop;
 foreach t in array array['trip_collections','expenses','driver_settlements','driver_settlement_payments'] loop
  execute format('create policy %I on public.%I for select to authenticated using(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid())))',t||'_select_member',t,t);
  execute format('create policy %I on public.%I for insert to authenticated with check(exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner''))',t||'_insert_owner',t,t);
  execute format('create policy %I on public.%I for update to authenticated using(voided_at is null and exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner'')) with check(voided_at is not null and exists(select 1 from public.workspace_members wm where wm.workspace_id=public.%I.workspace_id and wm.user_id=(select auth.uid()) and wm.role=''owner''))',t||'_void_owner',t,t,t);
 end loop;
end $$;
create policy service_directory_read_authenticated on public.service_directory for select to authenticated using(true);

grant usage on schema public to authenticated;
grant select,insert,update on public.profiles to authenticated;
grant select,update on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select,insert,update,delete on public.vehicles,public.drivers,public.vehicle_driver_assignments,public.trips,public.vehicle_documents,public.reminders,public.compliance_records,public.vehicle_maintenance_events to authenticated;
grant select,insert on public.trip_collections,public.expenses,public.driver_settlements,public.driver_settlement_payments to authenticated;
grant update(voided_at,void_reason) on public.trip_collections,public.expenses,public.driver_settlements,public.driver_settlement_payments to authenticated;
grant select on public.service_directory to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('trip-receipts','trip-receipts',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']),
 ('vehicle-documents','vehicle-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']);
do $$ declare b text; p text; begin
 foreach b in array array['trip-receipts','vehicle-documents'] loop
  p := replace(b,'-','_');
  execute format('create policy truck_desk_%s_select_owner on storage.objects for select to authenticated using(bucket_id=%L and exists(select 1 from public.workspace_members wm where wm.workspace_id::text=(storage.foldername(name))[1] and wm.user_id=(select auth.uid()) and wm.role=''owner''))',p,b);
  execute format('create policy truck_desk_%s_insert_owner on storage.objects for insert to authenticated with check(bucket_id=%L and exists(select 1 from public.workspace_members wm where wm.workspace_id::text=(storage.foldername(name))[1] and wm.user_id=(select auth.uid()) and wm.role=''owner''))',p,b);
  execute format('create policy truck_desk_%s_update_owner on storage.objects for update to authenticated using(bucket_id=%L and exists(select 1 from public.workspace_members wm where wm.workspace_id::text=(storage.foldername(name))[1] and wm.user_id=(select auth.uid()) and wm.role=''owner'')) with check(bucket_id=%L and exists(select 1 from public.workspace_members wm where wm.workspace_id::text=(storage.foldername(name))[1] and wm.user_id=(select auth.uid()) and wm.role=''owner''))',p,b,b);
  execute format('create policy truck_desk_%s_delete_owner on storage.objects for delete to authenticated using(bucket_id=%L and exists(select 1 from public.workspace_members wm where wm.workspace_id::text=(storage.foldername(name))[1] and wm.user_id=(select auth.uid()) and wm.role=''owner''))',p,b);
 end loop;
end $$;
comment on table public.service_directory is 'Global curated official-service directory; user workspaces have read-only access.';
comment on column public.trips.agreed_freight_paise is 'Agreed freight in integer paise; not the amount collected.';
comment on column public.trip_collections.amount_paise is 'Freight cash received in integer paise; advances and later collections remain separate rows.';
comment on column public.expenses.amount_paise is 'Expense amount in integer paise. Driver trip payment is stored separately in driver settlements.';
comment on column public.compliance_records.record_status is 'Always user_recorded; this is not government verification.';
