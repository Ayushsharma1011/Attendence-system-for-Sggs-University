import "dotenv/config";
import bcrypt from "bcryptjs";
import { query, pool } from "./db.js";

async function main() {
  const adminHash = await bcrypt.hash("Admin@12345", 12);
  const studentHash = await bcrypt.hash("Student@123", 12);

  await query(`
    insert into classes (class_name) values
      ('MCA 1st Semester'), ('MCA 2nd Semester'), ('BCA 1st Semester'), ('BCA 2nd Semester')
    on conflict do nothing
  `);

  await query(
    `insert into settings (
       geofence_lat, geofence_long, radius_meters, allowed_ip_ranges,
       vpn_endpoints, gateway_identifiers, security_settings
     )
     values (
       30.6430,
       76.3976,
       50,
       '["127.0.0.1", "::1", "10.20.0.0/16", "172.16.40.0/24", "203.0.113.10"]',
       '["198.51.100.20", "198.51.100.21"]',
       '["SGGSWU-GATEWAY-01", "SGGSWU-CAPTIVE-PORTAL"]',
       '{"vpnDetection":true,"proxyDetection":true,"deviceRestrictions":true,"duplicateControls":true}'
     )
     on conflict (id) do update set
       allowed_ip_ranges = excluded.allowed_ip_ranges,
       vpn_endpoints = excluded.vpn_endpoints,
       gateway_identifiers = excluded.gateway_identifiers,
       security_settings = excluded.security_settings`
  );

  await query(
    `insert into users (role, name, email, password_hash)
     values ('admin', 'SGGSWU Admin', 'admin@sggswu.edu.in', $1)
     on conflict (email) do update set password_hash = excluded.password_hash`,
    [adminHash]
  );

  const user = await query<{ id: string }>(
    `insert into users (role, name, email, password_hash)
     values ('student', 'Amanpreet Kaur', 'amanpreet.mca@sggswu.edu.in', $1)
     on conflict (email) do update set password_hash = excluded.password_hash
     returning id`,
    [studentHash]
  );
  const cls = await query<{ id: string }>("select id from classes where class_name = 'MCA 1st Semester'");

  await query(
    `insert into students (user_id, roll_number, registration_number, class_id, mobile, email)
     values ($1, 'mca23001', 'SGGSWU-MCA-2023-001', $2, '7009648231', 'amanpreet.mca@sggswu.edu.in')
     on conflict (roll_number) do nothing`,
    [user.rows[0].id, cls.rows[0].id]
  );

  console.log("Seed complete");
}

main().finally(() => pool.end());
