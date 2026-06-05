create extension if not exists "uuid-ossp";

create table if not exists users (
  id uuid primary key default uuid_generate_v4(),
  role text not null check (role in ('admin', 'student')),
  name text not null,
  email text unique not null,
  password_hash text not null,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);

alter table users add column if not exists is_blocked boolean not null default false;

create unique index if not exists one_super_admin on users ((role)) where role = 'admin';

create table if not exists classes (
  id uuid primary key default uuid_generate_v4(),
  class_name text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists students (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid unique not null references users(id) on delete cascade,
  roll_number text unique not null,
  registration_number text unique not null,
  class_id uuid not null references classes(id),
  course text,
  semester text,
  profile_photo_url text,
  mobile text not null,
  email text unique not null,
  created_at timestamptz not null default now()
);

alter table students add column if not exists course text;
alter table students add column if not exists semester text;
alter table students add column if not exists profile_photo_url text;

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  approved_public_ip text not null default '117.239.7.248',
  approved_public_ips jsonb not null default '["117.239.7.248", "172.16.29.245"]',
  geofence_lat numeric(10, 7) not null,
  geofence_long numeric(10, 7) not null,
  radius_meters int not null,
  exact_location_enabled boolean not null default false,
  exact_geofence_lat numeric(10, 7),
  exact_geofence_long numeric(10, 7),
  exact_radius_meters int not null default 10,
  allowed_ip_ranges jsonb not null default '[]',
  vpn_endpoints jsonb not null default '[]',
  gateway_identifiers jsonb not null default '[]',
  security_settings jsonb not null default '{"vpnDetection":true,"proxyDetection":true,"deviceRestrictions":true,"duplicateControls":true}',
  punch_in_start time not null default '09:00',
  punch_in_end time not null default '11:00',
  punch_out_start time not null default '15:00',
  punch_out_end time not null default '18:00',
  morning_punch_in_start time not null default '09:30',
  morning_punch_in_end time not null default '10:00',
  morning_punch_out_start time not null default '12:55',
  morning_punch_out_end time not null default '13:00',
  afternoon_punch_in_start time not null default '14:00',
  afternoon_punch_in_end time not null default '14:30',
  afternoon_punch_out_start time not null default '15:30',
  afternoon_punch_out_end time not null default '16:00',
  updated_at timestamptz not null default now()
);

alter table settings add column if not exists approved_public_ip text not null default '117.239.7.248';
alter table settings add column if not exists approved_public_ips jsonb not null default '["117.239.7.248", "172.16.29.245"]';
alter table settings add column if not exists exact_location_enabled boolean not null default false;
alter table settings add column if not exists exact_geofence_lat numeric(10, 7);
alter table settings add column if not exists exact_geofence_long numeric(10, 7);
alter table settings add column if not exists exact_radius_meters int not null default 10;
alter table settings add column if not exists morning_punch_in_start time not null default '09:30';
alter table settings add column if not exists morning_punch_in_end time not null default '10:00';
alter table settings add column if not exists morning_punch_out_start time not null default '12:55';
alter table settings add column if not exists morning_punch_out_end time not null default '13:00';
alter table settings add column if not exists afternoon_punch_in_start time not null default '14:00';
alter table settings add column if not exists afternoon_punch_in_end time not null default '14:30';
alter table settings add column if not exists afternoon_punch_out_start time not null default '15:30';
alter table settings add column if not exists afternoon_punch_out_end time not null default '16:00';

create table if not exists attendance (
  id uuid primary key default uuid_generate_v4(),
  student_id uuid not null references students(id) on delete cascade,
  student_name text,
  roll_number text,
  attendance_session text not null default 'morning' check (attendance_session in ('morning', 'afternoon')),
  attendance_date date not null default current_date,
  punch_in timestamptz,
  punch_out timestamptz,
  total_hours numeric(5, 2),
  public_ip text,
  public_ipv4 text,
  latitude numeric(10, 7) not null,
  longitude numeric(10, 7) not null,
  distance_from_college numeric(10, 2),
  verification_method text check (verification_method in ('NETWORK_IP', 'GPS_LOCATION', 'NETWORK_AND_GPS')),
  network_verification_status text not null default 'rejected' check (network_verification_status in ('verified', 'rejected')),
  device_identifier text,
  ip_address text,
  fraud_flags jsonb not null default '{}',
  status text not null check (status in ('present', 'absent', 'late')),
  created_at timestamptz not null default now(),
  unique (student_id, attendance_date, attendance_session)
);

alter table attendance add column if not exists student_name text;
alter table attendance add column if not exists roll_number text;
alter table attendance add column if not exists attendance_session text not null default 'morning';
alter table attendance add column if not exists public_ip text;
alter table attendance add column if not exists public_ipv4 text;
alter table attendance add column if not exists distance_from_college numeric(10, 2);
alter table attendance add column if not exists verification_method text;
update attendance set public_ip = coalesce(public_ip, public_ipv4, ip_address);
update attendance set verification_method = 'NETWORK_AND_GPS' where verification_method is null and network_verification_status = 'verified';

do $$
begin
  if not exists (
    select 1
    from information_schema.table_constraints
    where table_name = 'attendance'
      and constraint_name = 'attendance_verification_method_check'
  ) then
    alter table attendance
      add constraint attendance_verification_method_check
      check (verification_method in ('NETWORK_IP', 'GPS_LOCATION', 'NETWORK_AND_GPS'));
  end if;
end $$;

do $$
begin
  if exists (
    select 1
    from information_schema.table_constraints
    where constraint_name = 'attendance_student_id_attendance_date_key'
      and table_name = 'attendance'
  ) then
    alter table attendance drop constraint attendance_student_id_attendance_date_key;
  end if;
end $$;

create unique index if not exists attendance_student_date_session_key
  on attendance(student_id, attendance_date, attendance_session);

create table if not exists failed_attendance_logs (
  id uuid primary key default uuid_generate_v4(),
  student_id uuid references students(id) on delete set null,
  student_name text,
  timestamp timestamptz not null default now(),
  public_ip text,
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  failure_reason text not null check (failure_reason in (
    'Wrong Network IP',
    'Outside College Radius',
    'Duplicate Attendance',
    'Unauthorized Access',
    'Location Permission Denied',
    'Outside Allowed Time',
    'Unverified Device',
    'Missing Student Profile',
    'Verification Failed',
    'Database Error'
  )),
  created_at timestamptz not null default now()
);

create table if not exists device_sessions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references users(id) on delete cascade,
  device_id text not null,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, device_id)
);

create table if not exists audit_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references users(id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}',
  ip_address text,
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_student_date on attendance(student_id, attendance_date desc);
create index if not exists idx_attendance_ip_address on attendance(ip_address);
create index if not exists idx_attendance_public_ip on attendance(public_ip);
create index if not exists idx_attendance_public_ipv4 on attendance(public_ipv4);
create index if not exists idx_device_sessions_user on device_sessions(user_id, revoked_at);
create index if not exists idx_audit_logs_user on audit_logs(user_id, created_at desc);
create index if not exists idx_failed_attendance_logs_student on failed_attendance_logs(student_id, created_at desc);
