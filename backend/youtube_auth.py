"""
Albet AI Studio v1.2 — Skrip OAuth2 Sekali Klik untuk YouTube Data API v3.
Menghasilkan `YOUTUBE_REFRESH_TOKEN` permanen dan menyimpannya otomatis ke `.env` di root proyek.

Cara pakai:
1. Buat OAuth Client ID (tipe: Desktop App atau Web App dengan redirect http://127.0.0.1:8765/callback)
   di Google Cloud Console -> APIs & Services -> Credentials (aktifkan YouTube Data API v3).
2. Isi YOUTUBE_CLIENT_ID dan YOUTUBE_CLIENT_SECRET di file `.env` pada root proyek.
3. Jalankan:
   python -m backend.youtube_auth
"""

from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from backend.pipeline import ROOT_DIR, load_env_file

REDIRECT_HOST = "127.0.0.1"
REDIRECT_PORT = 8765
REDIRECT_URI = f"http://{REDIRECT_HOST}:{REDIRECT_PORT}/callback"
SCOPES = " ".join(
    [
        "https://www.googleapis.com/auth/youtube.upload",
        "https://www.googleapis.com/auth/youtube.readonly",
    ]
)


def _upsert_env_value(env_path: Path, key: str, value: str) -> None:
    lines: list[str] = []
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()
    found = False
    new_lines: list[str] = []
    for line in lines:
        if line.strip().startswith(f"{key}="):
            new_lines.append(f"{key}={value}")
            found = True
        else:
            new_lines.append(line)
    if not found:
        new_lines.append(f"{key}={value}")
    env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")


def _exchange_code_for_tokens(client_id: str, client_secret: str, code: str) -> dict[str, str]:
    form = urllib.parse.urlencode(
        {
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": REDIRECT_URI,
            "grant_type": "authorization_code",
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=form,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_channel_title(access_token: str) -> str | None:
    req = urllib.request.Request(
        "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
        headers={"Authorization": f"Bearer {access_token}"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            items = data.get("items") or []
            if items:
                return items[0].get("snippet", {}).get("title")
    except Exception:
        pass
    return None


def main() -> None:
    env_path = ROOT_DIR / ".env"
    load_env_file(env_path)
    client_id = os.environ.get("YOUTUBE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("YOUTUBE_CLIENT_SECRET", "").strip()

    if not client_id or not client_secret:
        print("ERROR: YOUTUBE_CLIENT_ID dan YOUTUBE_CLIENT_SECRET belum diisi di file .env root proyek.")
        print(f"Salin backend/.env.example -> {env_path}, lalu isi keduanya terlebih dahulu.")
        raise SystemExit(1)

    auth_params = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": REDIRECT_URI,
            "response_type": "code",
            "scope": SCOPES,
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    auth_url = f"https://accounts.google.com/o/oauth2/v2/auth?{auth_params}"
    auth_result: dict[str, str] = {}

    class _CallbackHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            if parsed.path == "/" or (parsed.path == "/callback" and "code" not in qs and "error" not in qs):
                self.send_response(302)
                self.send_header("Location", auth_url)
                self.end_headers()
                return
            if parsed.path != "/callback":
                self.send_response(404)
                self.end_headers()
                return
            if "code" in qs:
                auth_result["code"] = qs["code"][0]
                msg = "<h2>Albet AI Studio: Login YouTube Berhasil!</h2><p>Anda boleh menutup tab ini dan kembali ke terminal.</p>"
            else:
                auth_result["error"] = qs.get("error", ["unknown"])[0]
                msg = f"<h2>Otorisasi Dibatalkan: {auth_result['error']}</h2>"
            raw = msg.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            return

    server = HTTPServer((REDIRECT_HOST, REDIRECT_PORT), _CallbackHandler)
    print("Membuka halaman otorisasi Google OAuth2 YouTube di browser...")
    print(f"Atau buka link pendek ini di browser: http://{REDIRECT_HOST}:{REDIRECT_PORT}/")
    print(f"URL Google langsung:\n{auth_url}\n")
    try:
        webbrowser.open(auth_url)
    except Exception:
        pass

    while "code" not in auth_result and "error" not in auth_result:
        server.handle_request()
    server.server_close()

    if "error" in auth_result:
        print(f"Otorisasi gagal: {auth_result['error']}")
        raise SystemExit(1)

    tokens = _exchange_code_for_tokens(client_id, client_secret, auth_result["code"])
    refresh_token = str(tokens.get("refresh_token", "")).strip()
    access_token = str(tokens.get("access_token", "")).strip()
    if not refresh_token:
        print("Google tidak mengembalikan refresh_token. Cabut akses lama di myaccount.google.com/permissions lalu ulangi.")
        raise SystemExit(1)

    _upsert_env_value(env_path, "YOUTUBE_REFRESH_TOKEN", refresh_token)
    _upsert_env_value(env_path, "AUTOPUBLISH_CHANNEL", "official_api")
    channel_name = _fetch_channel_title(access_token) if access_token else None
    print("BERHASIL! YOUTUBE_REFRESH_TOKEN telah disimpan ke .env dan AUTOPUBLISH_CHANNEL disetel ke official_api.")
    if channel_name:
        print(f"Channel terhubung: {channel_name}")


if __name__ == "__main__":
    main()
