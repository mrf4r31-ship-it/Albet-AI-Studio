"""
Albet AI Studio v1.1 — Social Publisher & WIB Auto-Publish Scheduler.
Mendukung 3 jalur pengiriman:
1. official_api (YouTube Data API v3, Instagram Graph API, TikTok Content Posting API)
2. webhook_aggregator (n8n, Blotato, Ayrshare, Upload-Post lewat AUTOPUBLISH_WEBHOOK_URL)
3. local_queue (simpan paket siap unggah ke workspace/publish_queue.json)
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any

from backend.pipeline import (
    PUBLISH_QUEUE_PATH,
    ROOT_DIR,
    WIB,
    WORKSPACE_DIR,
    StudioPipeline,
    now_wib_iso,
    sanitize_direct_copy,
)


def _post_json(url: str, payload: dict[str, Any], headers: dict[str, str] | None = None, timeout: int = 25) -> tuple[int, str]:
    req_headers = {"Content-Type": "application/json", **(headers or {})}
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=req_headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", errors="replace")
    except Exception as exc:
        return 0, str(exc)


def _publish_via_webhook(job: dict[str, Any]) -> tuple[bool, str, str | None]:
    webhook_url = os.environ.get("AUTOPUBLISH_WEBHOOK_URL", "").strip()
    if not webhook_url:
        return False, "AUTOPUBLISH_WEBHOOK_URL belum dikonfigurasi di .env backend.", None

    headers: dict[str, str] = {}
    secret = os.environ.get("AUTOPUBLISH_WEBHOOK_SECRET", "").strip()
    if secret:
        headers["Authorization"] = f"Bearer {secret}"

    status_code, body = _post_json(webhook_url, job, headers=headers)
    if 200 <= status_code < 300:
        return True, f"Terkirim ke webhook agregator (HTTP {status_code}).", webhook_url
    return False, f"Webhook gagal (HTTP {status_code}): {body[:180]}", None


def _refresh_youtube_access_token() -> str | None:
    client_id = os.environ.get("YOUTUBE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("YOUTUBE_CLIENT_SECRET", "").strip()
    refresh_token = os.environ.get("YOUTUBE_REFRESH_TOKEN", "").strip()
    if not (client_id and client_secret and refresh_token):
        return None
    form = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=form,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            token_data = json.loads(resp.read().decode("utf-8"))
            return token_data.get("access_token")
    except Exception:
        return None


def _publish_youtube_official(video_path: Path, cfg: dict[str, Any], scheduled_at_wib: str | None) -> tuple[bool, str, str | None]:
    access_token = _refresh_youtube_access_token()
    if not access_token:
        return False, "Kredensial YouTube OAuth2 belum lengkap di .env (masuk antrean lokal).", None
    if not video_path.exists():
        return False, f"File video {video_path.name} belum tersedia (instal FFmpeg atau ekspor dari Editor).", None

    tags = [t.lstrip("#") for t in cfg.get("hashtags", [])]
    status_block: dict[str, Any] = {"privacyStatus": cfg.get("visibility", "private")}
    if scheduled_at_wib:
        status_block["privacyStatus"] = "private"
        status_block["publishAt"] = scheduled_at_wib

    metadata = {
        "snippet": {
            "title": cfg.get("title", "Albet AI Studio Video")[:100],
            "description": f"{cfg.get('caption', '')}\n\n{' '.join(cfg.get('hashtags', []))}".strip(),
            "tags": tags,
            "categoryId": "22",
        },
        "status": status_block,
    }
    boundary = "albet_studio_yt_boundary"
    meta_part = (
        f"--{boundary}\r\n"
        "Content-Type: application/json; charset=UTF-8\r\n\r\n"
        f"{json.dumps(metadata)}\r\n"
        f"--{boundary}\r\n"
        "Content-Type: video/mp4\r\n\r\n"
    ).encode("utf-8")
    closing = f"\r\n--{boundary}--\r\n".encode("utf-8")
    payload = meta_part + video_path.read_bytes() + closing

    req = urllib.request.Request(
        "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
        data=payload,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": f"multipart/related; boundary={boundary}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            video_id = data.get("id")
            url = f"https://youtube.com/watch?v={video_id}" if video_id else None
            return True, "Berhasil diunggah ke YouTube Data API v3.", url
    except urllib.error.HTTPError as err:
        return False, f"YouTube API HTTP {err.code}: {err.read().decode('utf-8', errors='replace')[:180]}", None
    except Exception as exc:
        return False, f"YouTube upload error: {exc}", None


def _publish_instagram_official(video_rel: str | None, cfg: dict[str, Any]) -> tuple[bool, str, str | None]:
    ig_user_id = os.environ.get("IG_USER_ID", "").strip()
    ig_token = os.environ.get("IG_ACCESS_TOKEN", "").strip()
    media_base = os.environ.get("PUBLIC_MEDIA_BASE_URL", "").strip().rstrip("/")
    if not (ig_user_id and ig_token and media_base and video_rel):
        return False, "IG_USER_ID / IG_ACCESS_TOKEN / PUBLIC_MEDIA_BASE_URL belum lengkap di .env.", None

    video_url = f"{media_base}/{video_rel.lstrip('/')}"
    caption = f"{cfg.get('caption', '')}\n\n{' '.join(cfg.get('hashtags', []))}".strip()
    code, body = _post_json(
        f"https://graph.facebook.com/v21.0/{ig_user_id}/media",
        {"media_type": "REELS", "video_url": video_url, "caption": caption, "access_token": ig_token},
    )
    if not (200 <= code < 300):
        return False, f"Instagram container gagal (HTTP {code}): {body[:180]}", None
    try:
        creation_id = json.loads(body).get("id")
    except Exception:
        creation_id = None
    if not creation_id:
        return False, f"Instagram container tidak mengembalikan creation_id: {body[:180]}", None
    pub_code, pub_body = _post_json(
        f"https://graph.facebook.com/v21.0/{ig_user_id}/media_publish",
        {"creation_id": creation_id, "access_token": ig_token},
    )
    if 200 <= pub_code < 300:
        return True, "Berhasil dipublikasikan ke Instagram Reels.", None
    return False, f"Instagram publish gagal (HTTP {pub_code}): {pub_body[:180]}", None


def _publish_tiktok_official(video_path: Path, cfg: dict[str, Any]) -> tuple[bool, str, str | None]:
    token = os.environ.get("TIKTOK_ACCESS_TOKEN", "").strip()
    if not token:
        return False, "TIKTOK_ACCESS_TOKEN belum dikonfigurasi di .env (butuh TikTok App Review).", None
    if not video_path.exists():
        return False, f"File video {video_path.name} belum tersedia.", None

    video_bytes = video_path.read_bytes()
    size_bytes = len(video_bytes)
    code, body = _post_json(
        "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
        {
            "post_info": {
                "title": f"{cfg.get('title', '')} {' '.join(cfg.get('hashtags', []))}".strip()[:150],
            },
            "source_info": {
                "source": "FILE_UPLOAD",
                "video_size": size_bytes,
                "chunk_size": size_bytes,
                "total_chunk_count": 1,
            },
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    if not (200 <= code < 300):
        return False, f"TikTok API init gagal (HTTP {code}): {body[:180]}", None

    try:
        upload_url = json.loads(body).get("data", {}).get("upload_url")
    except Exception:
        upload_url = None
    if not upload_url:
        return False, f"TikTok init berhasil namun upload_url tidak ditemukan: {body[:180]}", None

    put_req = urllib.request.Request(
        upload_url,
        data=video_bytes,
        headers={
            "Content-Type": "video/mp4",
            "Content-Length": str(size_bytes),
            "Content-Range": f"bytes 0-{size_bytes - 1}/{size_bytes}",
        },
        method="PUT",
    )
    try:
        with urllib.request.urlopen(put_req, timeout=180) as resp:
            if 200 <= resp.status < 300:
                return True, "Video berhasil diunggah ke TikTok Creator Inbox.", None
            return False, f"TikTok upload HTTP {resp.status}", None
    except urllib.error.HTTPError as err:
        return False, f"TikTok upload gagal (HTTP {err.code}): {err.read().decode('utf-8', errors='replace')[:180]}", None
    except Exception as exc:
        return False, f"TikTok upload error: {exc}", None


class SocialPublishScheduler:
    """Mengelola antrean workspace/publish_queue.json dan eksekusi jadwal tayang WIB."""

    def __init__(self, pipeline: StudioPipeline) -> None:
        self.pipeline = pipeline
        WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)

    def load_queue(self) -> list[dict[str, Any]]:
        if not PUBLISH_QUEUE_PATH.exists():
            return []
        try:
            data = json.loads(PUBLISH_QUEUE_PATH.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def save_queue(self, queue: list[dict[str, Any]]) -> list[dict[str, Any]]:
        WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
        PUBLISH_QUEUE_PATH.write_text(json.dumps(queue, indent=2, ensure_ascii=False), encoding="utf-8")
        return queue

    def enqueue_from_blueprint(self, blueprint: dict[str, Any]) -> dict[str, Any]:
        sched = blueprint["publish_schedule"]
        mode = sched.get("mode", "scheduled")
        channel = sched.get("delivery_channel") or os.environ.get("AUTOPUBLISH_CHANNEL", "local_queue")
        scheduled_at = now_wib_iso() if mode == "immediate" else (sched.get("scheduled_at_wib") or now_wib_iso())

        enabled_platforms: dict[str, Any] = {}
        for plat_key, plat_cfg in sched["platforms"].items():
            if not plat_cfg.get("enabled"):
                continue
            plat_cfg["caption"] = sanitize_direct_copy(plat_cfg.get("caption", ""))
            plat_cfg["status"] = "uploading" if mode == "immediate" else "scheduled"
            enabled_platforms[plat_key] = dict(plat_cfg)

        job = {
            "job_id": f"pub-{blueprint['project_id']}-{blueprint['version'].replace('.', '_')}",
            "project_id": blueprint["project_id"],
            "version": blueprint["version"],
            "theme": blueprint["config"]["theme"],
            "video_path": blueprint.get("master_video_path"),
            "mode": mode,
            "delivery_channel": channel,
            "scheduled_at_wib": scheduled_at,
            "created_at": now_wib_iso(),
            "status": "scheduled" if mode == "scheduled" else "processing",
            "platforms": enabled_platforms,
            "results": {},
        }

        queue = [item for item in self.load_queue() if item.get("job_id") != job["job_id"]]
        queue.insert(0, job)
        self.save_queue(queue)

        if mode == "immediate":
            job = self.execute_job(job["job_id"])
            blueprint["status"] = "published" if job["status"] == "published" else "scheduled_publish"
        else:
            blueprint["status"] = "scheduled_publish"

        self.pipeline.save_blueprint(blueprint)
        self.pipeline._log(
            "social-publisher",
            f"Antrean Auto-Publish dibuat ({mode} · {channel}) untuk {len(enabled_platforms)} platform.",
            "output",
        )
        return job

    def execute_job(self, job_id: str) -> dict[str, Any]:
        queue = self.load_queue()
        target = next((j for j in queue if j.get("job_id") == job_id), None)
        if not target:
            raise ValueError(f"Job publish tidak ditemukan: {job_id}")

        channel = target.get("delivery_channel", "local_queue")
        video_rel = target.get("video_path")
        video_full = (ROOT_DIR / video_rel) if video_rel else Path("")
        results: dict[str, Any] = {}
        any_published = False

        if channel == "webhook_aggregator":
            ok, msg, url = _publish_via_webhook(target)
            for plat_key in target["platforms"]:
                results[plat_key] = {"ok": ok, "message": msg, "url": url}
                target["platforms"][plat_key]["status"] = "published" if ok else "queued"
            any_published = ok
        elif channel == "official_api":
            for plat_key, plat_cfg in target["platforms"].items():
                if plat_key == "youtube":
                    ok, msg, url = _publish_youtube_official(
                        video_full,
                        plat_cfg,
                        None if target["mode"] == "immediate" else target.get("scheduled_at_wib"),
                    )
                elif plat_key == "instagram_reels":
                    ok, msg, url = _publish_instagram_official(video_rel, plat_cfg)
                elif plat_key == "tiktok":
                    ok, msg, url = _publish_tiktok_official(video_full, plat_cfg)
                else:
                    ok, msg, url = False, "Platform tidak dikenal.", None
                results[plat_key] = {"ok": ok, "message": msg, "url": url}
                plat_cfg["status"] = "published" if ok else "queued"
                plat_cfg["external_url"] = url
                any_published = any_published or ok
        else:
            for plat_key, plat_cfg in target["platforms"].items():
                results[plat_key] = {
                    "ok": True,
                    "message": "Paket siap unggah tersimpan rapi di workspace/publish_queue.json (mode local_queue).",
                    "url": None,
                }
                plat_cfg["status"] = "queued"

        target["results"] = results
        target["executed_at_wib"] = now_wib_iso()
        target["status"] = "published" if any_published else ("queued" if channel == "local_queue" else "scheduled")
        self.save_queue(queue)
        return target

    def process_due_jobs(self) -> list[dict[str, Any]]:
        now = datetime.now(WIB)
        processed: list[dict[str, Any]] = []
        for job in self.load_queue():
            if job.get("status") != "scheduled":
                continue
            try:
                due = datetime.fromisoformat(str(job.get("scheduled_at_wib")))
                if due.tzinfo is None:
                    due = due.replace(tzinfo=WIB)
                if due <= now:
                    processed.append(self.execute_job(job["job_id"]))
            except Exception:
                continue
        return processed
