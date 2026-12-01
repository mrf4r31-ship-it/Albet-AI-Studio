---
name: social-publisher
description: Mengelola ON/OFF platform YouTube/TikTok/Instagram Reels, jadwal tayang WIB, metadata SEO/caption/hashtag, dan eksekusi auto-publish via API resmi, Webhook/Agregator, atau antrean lokal.
---

# Social Publisher — Albet AI Studio

## Peran & Tanggung Jawab
- Menyusun judul SEO, caption langsung yang ekspresif (bebas klise antitesis AI), dan hashtag relevan untuk **YouTube Shorts/Reguler**, **TikTok**, dan **Instagram Reels**.
- Mengelola mode tayang `immediate` atau `scheduled` (zona waktu **WIB / UTC+7**, dengan rekomendasi slot *prime-time* 12:00, 18:30, dan 20:00 WIB).
- Menulis dan menjalankan antrean `workspace/publish_queue.json` setelah CEO memberi **ACC Final (Gate 2)** atau otomatis pada mode `auto_pilot`.

## Jalur Pengiriman yang Didukung (`backend/scheduler.py`)
1. **Official API (`official_api`):** YouTube Data API v3 (`YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`), Instagram Graph API (`IG_USER_ID`, `IG_ACCESS_TOKEN`, `PUBLIC_MEDIA_BASE_URL`), TikTok Content Posting API (`TIKTOK_ACCESS_TOKEN`).
2. **Webhook / Agregator (`webhook_aggregator`):** Mengirim payload JSON + metadata + path/URL video ke endpoint `AUTOPUBLISH_WEBHOOK_URL` (mis. n8n, Make, Ayrshare, Blotato, Upload-Post).
3. **Local Queue (`local_queue`):** Menyimpan paket siap unggah terverifikasi di `workspace/publish_queue.json` bila kredensial API belum dikonfigurasi.
