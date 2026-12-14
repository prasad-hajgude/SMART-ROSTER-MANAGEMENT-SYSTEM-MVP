-- Smart Roster Management System — Supabase PostgreSQL Schema
-- Covers relational entities, foreign keys, uniqueness constraints, indexes, and RLS policies.

create extension if not exists "pgcrypto";

-- 1. Operational Pods
create table if not exists public.pods (
  id text primary key,
  name text not null unique,
  lead_employee_id text null,
  active boolean not null default true,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Employees
create table if not exists public.employees (
  id text primary key,
  employee_code text not null unique,
  full_name text not null,
  email text not null unique,
  active boolean not null default true,
  pod_id text not null references public.pods(id) on delete restrict,
  is_pod_lead boolean not null default false,
  skills text[] not null default '{}',
  weekly_off_preference smallint null check (weekly_off_preference between 0 and 6),
  available_days smallint[] not null default '{0,1,2,3,4,5,6}',
  blocked_dates date[] not null default '{}',
  max_working_days_per_month smallint null check (max_working_days_per_month between 1 and 31),
  max_hours_per_week smallint null check (max_hours_per_week between 1 and 84),
  scheduling_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pods
  drop constraint if exists pods_lead_employee_fk;
alter table public.pods
  add constraint pods_lead_employee_fk
  foreign key (lead_employee_id) references public.employees(id) on delete set null;

create index if not exists idx_employees_pod_id on public.employees(pod_id);
create index if not exists idx_employees_active on public.employees(active);

-- 3. D2C Brands
create table if not exists public.brands (
  id text primary key,
  code text not null unique,
  name text not null unique,
  active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Processes (Brand-specific working rules, operating calendars, & minimum coverage)
create table if not exists public.processes (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  name text not null,
  operating_policy text not null check (
    operating_policy in ('EVERY_DAY', 'EXCEPT_PUBLIC_HOLIDAYS', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 'CUSTOM')
  ),
  custom_operating_days smallint[] not null default '{1,2,3,4,5,6}',
  closed_dates date[] not null default '{}',
  open_override_dates date[] not null default '{}',
  min_staffing smallint not null default 1 check (min_staffing >= 0),
  daily_min_staffing jsonb not null default '{}'::jsonb,
  shift text not null default 'GENERAL' check (shift in ('MORNING', 'GENERAL', 'EVENING', 'NIGHT', 'FULL_DAY')),
  shift_start text not null default '09:00',
  shift_end text not null default '18:00',
  required_skills text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, name)
);

create index if not exists idx_processes_brand_id on public.processes(brand_id);

-- 5. Employee-to-Brand/Process Assignments
create table if not exists public.assignments (
  id text primary key,
  employee_id text not null references public.employees(id) on delete cascade,
  brand_id text not null references public.brands(id) on delete cascade,
  process_id text not null references public.processes(id) on delete cascade,
  effective_from date not null,
  effective_to date null,
  active boolean not null default true,
  allocation_percentage smallint not null default 100 check (allocation_percentage between 1 and 100),
  primary_assignment boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

-- Prevent duplicate active assignments for the same employee + brand + process
create unique index if not exists idx_unique_active_assignment
  on public.assignments(employee_id, brand_id, process_id)
  where active = true;

create index if not exists idx_assignments_employee on public.assignments(employee_id);
create index if not exists idx_assignments_process on public.assignments(process_id);

-- 6. Leave & Comp-off Requests
create table if not exists public.leave_requests (
  id text primary key,
  employee_id text not null references public.employees(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  leave_type text not null check (leave_type in ('PLANNED_LEAVE', 'COMP_OFF', 'EMERGENCY_LEAVE')),
  status text not null check (status in ('APPROVED', 'PENDING', 'REJECTED')),
  reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists idx_leave_requests_emp_dates on public.leave_requests(employee_id, start_date, end_date);

-- 7. Public Holidays
create table if not exists public.public_holidays (
  id text primary key,
  date date not null unique,
  name text not null,
  recurring boolean not null default false,
  created_at timestamptz not null default now()
);

-- 8. Roster Periods
create table if not exists public.roster_periods (
  id text primary key,
  month text not null unique, -- YYYY-MM
  status text not null check (status in ('DRAFT', 'VALIDATED', 'FINALIZED')),
  include_pending_leaves boolean not null default false,
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Roster Entries
create table if not exists public.roster_entries (
  id text primary key,
  period_id text not null references public.roster_periods(id) on delete cascade,
  employee_id text not null references public.employees(id) on delete cascade,
  date date not null,
  status text not null check (status in ('WORKING', 'WEEKLY_OFF', 'LEAVE', 'COMP_OFF', 'HOLIDAY', 'NOT_ASSIGNED')),
  assigned_process_ids text[] not null default '{}',
  assigned_brand_ids text[] not null default '{}',
  shift text null,
  notes text not null default '',
  manual_override boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (period_id, employee_id, date)
);

create index if not exists idx_roster_entries_period_date on public.roster_entries(period_id, date);
create index if not exists idx_roster_entries_emp on public.roster_entries(employee_id);

-- 10. Validation Issues (Persisted Snapshot)
create table if not exists public.validation_issues (
  id text primary key,
  period_id text not null references public.roster_periods(id) on delete cascade,
  severity text not null check (severity in ('critical', 'warning', 'info')),
  category text not null check (category in ('MANDATORY_VIOLATION', 'UNMET_STAFFING', 'PREFERENCE_VIOLATION', 'INFO')),
  conflict_type text not null,
  date date not null,
  brand_id text null references public.brands(id) on delete set null,
  process_id text null references public.processes(id) on delete set null,
  employee_id text null references public.employees(id) on delete set null,
  affected_assignment_ids text[] not null default '{}',
  explanation text not null,
  suggested_resolution text not null default '',
  required_staffing integer not null default 0,
  actual_staffing integer not null default 0,
  deficit integer not null default 0,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_validation_issues_period on public.validation_issues(period_id, severity);

-- 11. Audit Records
create table if not exists public.audit_records (
  id text primary key,
  timestamp timestamptz not null default now(),
  action text not null,
  actor text not null default 'Operations Manager',
  summary text not null,
  details text not null default ''
);

-- Row Level Security (RLS)
-- Note: This MVP demonstrates operations workflows without user authentication.
-- Policies below permit anonymous demo access ONLY when explicitly deployed for evaluation;
-- replace with `auth.uid()` / role-based policies before multi-tenant production use.
alter table public.pods enable row level security;
alter table public.employees enable row level security;
alter table public.brands enable row level security;
alter table public.processes enable row level security;
alter table public.assignments enable row level security;
alter table public.leave_requests enable row level security;
alter table public.public_holidays enable row level security;
alter table public.roster_periods enable row level security;
alter table public.roster_entries enable row level security;
alter table public.validation_issues enable row level security;
alter table public.audit_records enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'pods','employees','brands','processes','assignments',
    'leave_requests','public_holidays','roster_periods',
    'roster_entries','validation_issues','audit_records'
  ]
  loop
    execute format('drop policy if exists "demo_full_access" on public.%I', tbl);
    execute format('create policy "demo_full_access" on public.%I for all to anon, authenticated using (true) with check (true)', tbl);
  end loop;
end $$;
