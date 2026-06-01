insert into classes (class_name) values
  ('MCA 1st Semester'),
  ('MCA 2nd Semester'),
  ('BCA 1st Semester'),
  ('BCA 2nd Semester')
on conflict do nothing;

insert into settings (
  geofence_lat,
  geofence_long,
  radius_meters,
  allowed_ip_ranges,
  vpn_endpoints,
  gateway_identifiers,
  security_settings,
  punch_in_start,
  punch_in_end,
  punch_out_start,
  punch_out_end
) values (
  30.6430,
  76.3976,
  50,
  '["127.0.0.1", "::1", "10.20.0.0/16", "172.16.40.0/24", "203.0.113.10"]',
  '["198.51.100.20", "198.51.100.21"]',
  '["SGGSWU-GATEWAY-01", "SGGSWU-CAPTIVE-PORTAL"]',
  '{"vpnDetection":true,"proxyDetection":true,"deviceRestrictions":true,"duplicateControls":true}',
  '09:00',
  '11:00',
  '15:00',
  '18:00'
) on conflict (id) do update set
  geofence_lat = excluded.geofence_lat,
  geofence_long = excluded.geofence_long,
  radius_meters = excluded.radius_meters,
  allowed_ip_ranges = excluded.allowed_ip_ranges,
  vpn_endpoints = excluded.vpn_endpoints,
  gateway_identifiers = excluded.gateway_identifiers,
  security_settings = excluded.security_settings;
