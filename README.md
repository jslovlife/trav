# Couple Travel Assistant (Web)

Mobile-friendly travel web app for two people:

- Itinerary import from `行程.xlsx`
- Amap-based distance/time and navigation
- Real-time location sharing (no history)
- AWS-friendly Docker deployment (EC2 + docker-compose)

## Requirements

- Node.js 20+
- Docker (for local/prod)

## Local development

1. Copy env

   ```bash
   cp .env.example .env
   ```

2. Install dependencies

   ```bash
   npm install
   ```

3. Start database + dev servers

   ```bash
   docker compose up -d db
   npm run dev
   ```

- Web (Remix): http://localhost:3000
- API: http://localhost:8080/health

## Production (docker-compose)

1. Prepare `.env` with:

- `APP_SHARED_CODE`, `APP_SHARED_PASSWORD`
- `AMAP_JS_KEY`, `AMAP_WEB_SERVICE_KEY`
- S3 settings (`S3_*`)

2. Start:

```bash
docker compose up -d --build
```

App entry (recommended): `http(s)://YOUR_DOMAIN/` (served by Caddy on 80/443, including WebSocket for `/realtime`).

## China accessibility checklist

- No Google Fonts / Google Maps / blocked CDNs
- Static assets served from the same domain (web container)
- Amap JS SDK and Amap APIs are used for map/routing
