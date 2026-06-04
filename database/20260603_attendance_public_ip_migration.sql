alter table attendance add column if not exists public_ip text;
alter table attendance add column if not exists verification_method text;
alter table attendance add column if not exists roll_number text;
alter table attendance add column if not exists punch_in timestamptz;
alter table attendance add column if not exists punch_out timestamptz;
alter table attendance add column if not exists latitude numeric(10, 7);
alter table attendance add column if not exists longitude numeric(10, 7);
alter table attendance add column if not exists distance_from_college numeric(10, 2);
alter table attendance add column if not exists status text;
alter table attendance add column if not exists created_at timestamptz not null default now();

update attendance
set public_ip = coalesce(public_ip, public_ipv4, ip_address)
where public_ip is null;

update attendance
set verification_method = 'NETWORK_AND_GPS'
where verification_method is null
  and network_verification_status = 'verified';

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

create index if not exists idx_attendance_public_ip on attendance(public_ip);

alter table settings add column if not exists approved_public_ips jsonb not null default '["117.239.7.248", "172.16.29.245"]';
alter table settings add column if not exists exact_location_enabled boolean not null default false;
alter table settings add column if not exists exact_geofence_lat numeric(10, 7);
alter table settings add column if not exists exact_geofence_long numeric(10, 7);
alter table settings add column if not exists exact_radius_meters int not null default 10;

update settings
set approved_public_ips = '["117.239.7.248", "172.16.29.245"]'
where id = 1
  and (approved_public_ips is null or approved_public_ips = '[]'::jsonb);

do $$
begin
  if exists (
    select 1
    from information_schema.table_constraints
    where table_name = 'failed_attendance_logs'
      and constraint_name = 'failed_attendance_logs_failure_reason_check'
  ) then
    alter table failed_attendance_logs drop constraint failed_attendance_logs_failure_reason_check;
  end if;

  alter table failed_attendance_logs
    add constraint failed_attendance_logs_failure_reason_check
    check (failure_reason in (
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
    ));
end $$;
