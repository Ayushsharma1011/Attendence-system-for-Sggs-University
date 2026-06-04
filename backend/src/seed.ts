import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "./db.js";

async function main() {
  const adminHash = await bcrypt.hash("Admin@12345", 12);
  const studentHash = await bcrypt.hash("Student@123", 12);

  await db().from("classes").upsert([
    { class_name: "MCA 1st Semester" },
    { class_name: "MCA 2nd Semester" },
    { class_name: "BCA 1st Semester" },
    { class_name: "BCA 2nd Semester" }
  ], { onConflict: "class_name" });

  await db().from("settings").upsert({
    id: 1,
    approved_public_ip: "117.239.7.248",
    approved_public_ips: ["117.239.7.248", "172.16.29.245"],
    geofence_lat: 30.646488,
    geofence_long: 76.402898,
    radius_meters: 1000,
    exact_location_enabled: false,
    exact_geofence_lat: 30.646488,
    exact_geofence_long: 76.402898,
    exact_radius_meters: 1000,
    allowed_ip_ranges: ["127.0.0.1", "::1", "10.20.0.0/16", "172.16.40.0/24", "203.0.113.10"],
    vpn_endpoints: ["198.51.100.20", "198.51.100.21"],
    gateway_identifiers: ["SGGSWU-GATEWAY-01", "SGGSWU-CAPTIVE-PORTAL"],
    security_settings: {
      vpnDetection: true,
      proxyDetection: true,
      deviceRestrictions: true,
      duplicateControls: true
    }
  }, { onConflict: "id" });

  await db().from("users").upsert({
    role: "admin",
    name: "SGGSWU Admin",
    email: "admin@sggswu.edu.in",
    password_hash: adminHash
  }, { onConflict: "email" });

  const { data: user, error: userError } = await db()
    .from("users")
    .upsert({
      role: "student",
      name: "Amanpreet Kaur",
      email: "amanpreet.mca@sggswu.edu.in",
      password_hash: studentHash
    }, { onConflict: "email" })
    .select("id")
    .single();
  if (userError) throw userError;

  const { data: cls, error: classError } = await db()
    .from("classes")
    .select("id")
    .eq("class_name", "MCA 1st Semester")
    .single();
  if (classError) throw classError;

  const { error: studentError } = await db().from("students").upsert({
    user_id: user.id,
    roll_number: "mca23001",
    registration_number: "SGGSWU-MCA-2023-001",
    class_id: cls.id,
    mobile: "7009648231",
    email: "amanpreet.mca@sggswu.edu.in"
  }, { onConflict: "roll_number" });
  if (studentError) throw studentError;

  console.log("Seed complete");
}

main();
