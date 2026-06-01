# API Documentation

Base URL: `http://localhost:4000/api`

## Auth

`POST /auth/login`

```json
{
  "identifier": "admin@sggswu.edu.in",
  "password": "Admin@12345"
}
```

Returns a JWT and user profile.

## Student

`GET /student/dashboard`

Returns student profile, attendance percentage, and today's status.

`POST /attendance/punch-in`

```json
{
  "latitude": 30.643,
  "longitude": 76.3976,
  "accuracy": 12
}
```

Required headers:

- `Authorization: Bearer <jwt>`
- `X-Device-Id: <stable-device-id>`

The backend verifies the request IP/gateway against admin-configured public IP ranges, campus VPN endpoints, and trusted gateway identifiers. Browser WiFi SSIDs or Ethernet IDs are never trusted.

`POST /attendance/punch-out`

Uses the same body as punch-in.

`GET /attendance/history?range=monthly`

## Admin

`GET /admin/summary`

`GET /admin/classes`

`POST /admin/classes`

`GET /admin/students`

`POST /admin/students`

`GET /admin/attendance?classId=&date=`

`GET /admin/reports?range=weekly`

`GET /admin/settings`

`PUT /admin/settings`

```json
{
  "geofenceLat": 30.643,
  "geofenceLong": 76.3976,
  "radiusMeters": 50,
  "allowedIpRanges": ["10.20.0.0/16", "203.0.113.10"],
  "vpnEndpoints": ["198.51.100.20"],
  "gatewayIdentifiers": ["SGGSWU-GATEWAY-01"],
  "securitySettings": {
    "vpnDetection": true,
    "proxyDetection": true,
    "deviceRestrictions": true,
    "duplicateControls": true
  },
  "punchInStart": "09:00",
  "punchInEnd": "11:00",
  "punchOutStart": "15:00",
  "punchOutEnd": "18:00"
}
```
