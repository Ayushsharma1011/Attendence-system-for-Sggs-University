# SGGS Smart Attendance System

A full-stack attendance management system for Sri Guru Granth Sahib World University, Fatehgarh Sahib.

## Stack

- Frontend: React, Vite, TypeScript, Tailwind CSS
- Backend: Node.js, Express, TypeScript
- Database: PostgreSQL or Supabase
- Auth: JWT, bcrypt, role based access control
- Location: Browser GPS with server-side geofence validation

## Official SGGSWU Data Used

The project uses public details from `https://sggswu.edu.in/`: university name, Fatehgarh Sahib address, contact numbers, facilities, current circular/event labels, campus overview text, and public website image URLs.

## Quick Start

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
npm run seed
npm run dev
```

Frontend: `http://localhost:5173`
Backend: `http://localhost:4000`

## Demo Accounts

- Admin: `admin@sggswu.edu.in` / `Admin@12345`
- Student: `mca23001` / `Student@123`

## Security Notes

Attendance validation is backend-authoritative. The browser only sends GPS coordinates and a persistent device identifier header. The API verifies the campus geofence, approved public IP ranges, campus VPN endpoints, trusted gateway headers, proxy signals, duplicate punch attempts, active device sessions, rate limits, and audit logs before saving attendance.

Modern browsers do not expose WiFi SSIDs or Ethernet identifiers, so this project does not rely on them. For production, connect the trusted gateway header to your campus firewall, captive portal, reverse proxy, or VPN gateway.

## Database

Run `database/schema.sql` in Supabase SQL editor or a PostgreSQL database. Seed data is in `database/seed.sql`.
