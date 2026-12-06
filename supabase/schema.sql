-- DT Super Admin database (Supabase / Postgres). Already applied to the live project; kept here so it can be recreated.
-- Run in Supabase > SQL Editor on an EMPTY project. Edge Functions live in supabase/functions/*.
create table public.admins(uid uuid primary key references auth.users(id) on delete cascade, email text not null, role text not null check (role in ('superAdmin','admin','support','billing')), updated_at bigint, updated_by uuid);
create table public.companies(id uuid primary key default gen_random_uuid(), name text not null, owner text default '', phone text default '', email text default '', city text default '', address text default '', notes text default '', status text not null default 'active', country text default 'Pakistan', product_name text default 'DT Enterprise ERP', created_at bigint not null default (extract(epoch from now())*1000)::bigint, created_by uuid);
create table public.licenses(id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, product_id text not null, plan text not null check (plan in ('trial','monthly','annual','lifetime')), status text not null default 'active' check (status in ('active','suspended','revoked','expired')), key_hash text not null unique, key_hint text not null, expires_at bigint, max_devices int not null default 1, notes text default '', created_at bigint not null, updated_at bigint not null, created_by uuid);
create table public.devices(id text primary key, license_id uuid references public.licenses(id) on delete cascade, company_id uuid references public.companies(id) on delete cascade, product_id text, computer_name text, windows_version text, app_version text, status text not null default 'active' check (status in ('pending','active','suspended','blocked','removed')), first_seen bigint, last_seen bigint);
create table public.themes(company_id uuid primary key references public.companies(id) on delete cascade, version int not null default 1, config jsonb not null default '{}');
create table public.module_configs(company_id uuid references public.companies(id) on delete cascade, product_id text, enabled text[] not null default '{}', version int not null default 1, primary key(company_id, product_id));
create table public.billing(id uuid primary key default gen_random_uuid(), invoice_no text not null unique, company_id uuid not null references public.companies(id) on delete cascade, license_id uuid, items jsonb not null, subtotal bigint not null, discount bigint not null default 0, total bigint not null, paid_amount bigint not null default 0, status text not null default 'unpaid', issued_at bigint not null, due_date bigint, notes text default '', void_reason text, created_by uuid);
create table public.payments(id uuid primary key default gen_random_uuid(), company_id uuid, invoice_id uuid references public.billing(id) on delete cascade, invoice_no text, amount bigint not null, method text not null, reference text default '', received_at bigint not null, created_by uuid);
create table public.support_tickets(id text primary key, source text not null default 'app', device_id text, company_name text default '', computer_name text default '', subject text default 'Support chat', status text not null default 'open', created_at bigint not null, last_message_at bigint not null, unread_staff boolean not null default true);
create table public.support_messages(id uuid primary key default gen_random_uuid(), ticket_id text not null references public.support_tickets(id) on delete cascade, sender text not null check (sender in ('app','staff')), body text not null check (char_length(body) between 1 and 2000), staff_email text, created_at bigint not null);
create table public.activity_logs(id uuid primary key default gen_random_uuid(), admin_id text, admin_email text, role text, action text not null, entity text, entity_id text, company_id text, details jsonb default '{}', created_at bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.system_settings(key text primary key, value jsonb not null default '{}');
create table public.app_devices(device_id text primary key, company_name text default '', computer_name text default '', app_version text default '', city text, region text, country text, lat double precision, lon double precision, consent boolean not null default false, first_seen bigint, last_seen bigint, source text default 'none', accuracy double precision, windows_version text default '');
create table public.license_attempts(id bigserial primary key, who text not null, at bigint not null);
create index on public.license_attempts(who, at); create index on public.licenses(company_id); create index on public.devices(license_id); create index on public.support_messages(ticket_id, created_at); create index on public.activity_logs(created_at desc); create index on public.billing(company_id);

create or replace function public.admin_role() returns text language sql stable security definer set search_path=public as $$ select role from public.admins where uid = auth.uid() $$;
revoke all on function public.admin_role() from public, anon; grant execute on function public.admin_role() to authenticated;
do $$ declare t text; begin
 foreach t in array array['admins','companies','licenses','devices','themes','module_configs','billing','payments','support_tickets','support_messages','activity_logs','system_settings','app_devices','license_attempts'] loop execute format('alter table public.%I enable row level security', t); end loop;
 foreach t in array array['admins','companies','licenses','devices','themes','module_configs','billing','payments','support_tickets','support_messages','activity_logs','system_settings','app_devices'] loop execute format('create policy staff_read on public.%I for select to authenticated using (public.admin_role() is not null)', t); end loop;
end $$;
create policy own_read on public.admins for select to authenticated using (uid = auth.uid());
create policy co_w on public.companies for all to authenticated using (public.admin_role() in ('superAdmin','admin')) with check (public.admin_role() in ('superAdmin','admin'));
create policy th_w on public.themes for all to authenticated using (public.admin_role()='superAdmin') with check (public.admin_role()='superAdmin');
create policy mc_w on public.module_configs for all to authenticated using (public.admin_role() in ('superAdmin','admin')) with check (public.admin_role() in ('superAdmin','admin'));
create policy st_u on public.support_tickets for update to authenticated using (public.admin_role() in ('superAdmin','admin','support')) with check (public.admin_role() in ('superAdmin','admin','support'));
create policy st_d on public.support_tickets for delete to authenticated using (public.admin_role() in ('superAdmin','admin','support'));
create policy sm_i on public.support_messages for insert to authenticated with check (public.admin_role() in ('superAdmin','admin','support') and sender='staff');
create policy sm_d on public.support_messages for delete to authenticated using (public.admin_role() in ('superAdmin','admin','support'));
create policy al_i on public.activity_logs for insert to authenticated with check (public.admin_role() is not null and admin_id = auth.uid()::text);
create policy al_d on public.activity_logs for delete to authenticated using (public.admin_role()='superAdmin');
create policy ss_w on public.system_settings for all to authenticated using (public.admin_role()='superAdmin') with check (public.admin_role()='superAdmin');
create policy dv_d on public.devices for delete to authenticated using (public.admin_role() in ('superAdmin','admin'));
create policy ad_d on public.app_devices for delete to authenticated using (public.admin_role() in ('superAdmin','admin'));
alter publication supabase_realtime add table public.support_tickets, public.support_messages, public.devices, public.licenses, public.companies, public.billing, public.activity_logs, public.app_devices, public.payments, public.themes;

create or replace function public.next_counter(p_name text) returns bigint language plpgsql security definer set search_path=public as $$
declare n bigint; begin
  insert into public.system_settings(key,value) values ('counter_'||p_name, '{"n":1}'::jsonb) on conflict(key) do update set value = jsonb_build_object('n', coalesce((public.system_settings.value->>'n')::bigint,0)+1) returning (value->>'n')::bigint into n; return n; end $$;
revoke all on function public.next_counter(text) from public, anon, authenticated;
create or replace function public.record_payment(p_invoice uuid, p_amount bigint, p_method text, p_ref text, p_uid uuid, p_now bigint) returns jsonb language plpgsql security definer set search_path=public as $$
declare i public.billing%rowtype; pid uuid; st text; paid bigint; begin
  select * into i from public.billing where id=p_invoice for update;
  if not found then raise exception 'NOT_FOUND:Invoice not found'; end if;
  if i.status='void' then raise exception 'PRECONDITION:This invoice is void'; end if;
  paid := i.paid_amount + p_amount; if paid > i.total then raise exception 'INVALID:Payment is more than the balance due'; end if;
  st := case when paid >= i.total then 'paid' else 'partial' end;
  update public.billing set paid_amount=paid, status=st where id=p_invoice;
  insert into public.payments(company_id,invoice_id,invoice_no,amount,method,reference,received_at,created_by) values (i.company_id,p_invoice,i.invoice_no,p_amount,p_method,coalesce(p_ref,''),p_now,p_uid) returning id into pid;
  return jsonb_build_object('paymentId',pid,'status',st,'companyId',i.company_id); end $$;
revoke all on function public.record_payment(uuid,bigint,text,text,uuid,bigint) from public, anon, authenticated;
-- First Super Admin: when this email's account is created in Authentication > Users it becomes superAdmin automatically.
create or replace function public.bootstrap_super_admin() returns trigger language plpgsql security definer set search_path=public as $$
begin if lower(new.email) = 'digitaltarget.digital@gmail.com' then insert into public.admins(uid,email,role,updated_at) values (new.id,new.email,'superAdmin',(extract(epoch from now())*1000)::bigint) on conflict (uid) do nothing; end if; return new; end $$;
revoke all on function public.bootstrap_super_admin() from public, anon, authenticated;
create trigger dt_bootstrap_super_admin after insert on auth.users for each row execute function public.bootstrap_super_admin();

alter table public.licenses add column if not exists status_reason text;
alter table public.licenses add column if not exists key_enc text;
