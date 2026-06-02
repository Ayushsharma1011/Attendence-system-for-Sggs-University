# Deployment Guide

## Supabase

1. Create a Supabase project.
2. Run `database/schema.sql`.
3. Run `database/seed.sql`.
4. Copy the database connection string.

## Backend on Railway or Render

Set environment variables:

- `DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `JWT_SECRET`
- `CORS_ORIGIN`
- `PORT`

Build command:

```bash
npm --prefix backend install && npm --prefix backend run build
```

Start command:

```bash
npm --prefix backend start
```

## Frontend on Vercel

No frontend env file is required. The app reads public Supabase config from the backend `/api/config/public` endpoint.

Build command:

```bash
npm --prefix frontend install && npm --prefix frontend run build
```

Output directory:

```text
frontend/dist
```
