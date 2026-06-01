create extension if not exists "uuid-ossp";

create table if not exists users (
  id uuid primary key default uuid_generate_v4(),
  role text not null check (role in ('admin', 'student')),
  name text not null,
  email text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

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
  mobile text not null,
  email text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  geofence_lat numeric(10, 7) not null,
  geofence_long numeric(10, 7) not null,
  radius_meters int not null,
  allowed_ip_ranges jsonb not null default '[]',
  vpn_endpoints jsonb not null default '[]',
  gateway_identifiers jsonb not null default '[]',
  security_settings jsonb not null default '{"vpnDetection":true,"proxyDetection":true,"deviceRestrictions":true,"duplicateControls":true}',
  punch_in_start time not null default '09:00',
  punch_in_end time not null default '11:00',
  punch_out_start time not null default '15:00',
  punch_out_end time not null default '18:00',
  updated_at timestamptz not null default now()
);

create table if not exists attendance (
  id uuid primary key default uuid_generate_v4(),
  student_id uuid not null references students(id) on delete cascade,
  attendance_date date not null default current_date,
  punch_in timestamptz,
  punch_out timestamptz,
  total_hours numeric(5, 2),
  latitude numeric(10, 7) not null,
  longitude numeric(10, 7) not null,
  network_verification_status text not null default 'rejected' check (network_verification_status in ('verified', 'rejected')),
  device_identifier text,
  ip_address text,
  fraud_flags jsonb not null default '{}',
  status text not null check (status in ('present', 'absent', 'late')),
  created_at timestamptz not null default now(),
  unique (student_id, attendance_date)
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
create index if not exists idx_device_sessions_user on device_sessions(user_id, revoked_at);
create index if not exists idx_audit_logs_user on audit_logs(user_id, created_at desc);
