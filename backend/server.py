"""
Albet AI Studio v1.1 API Server.
- Berjalan native dengan FastAPI + Uvicorn (`uvicorn backend.server:app --reload`) saat terpasang.
- Memiliki fallback HTTP server stdlib (`python -m backend.server`) agar seluruh endpoint
  /api/* tetap dapat dijalankan langsung tanpa error import meski pip install belum dijalankan.
"""

from __future__ import annotations

import json
import os
from email.parser import BytesParser
from email.policy import default as email_default_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from backend.pipeline import (
    INPUT_DIR,
    StudioPipeline,
    check_system_capabilities,
    now_wib_iso,
)
from backend.scheduler import SocialPublishScheduler

pipeline = StudioPipeline()
scheduler = SocialPublishScheduler(pipeline)


def get_status_payload() -> dict[str, Any]:
    blueprint = pipeline.load_blueprint()
    return {
        "studio_name": "Albet AI Studio",
        "api_version": "v1.1",
        "server_time_wib": now_wib_iso(),
        "capabilities": check_system_capabilities(),
        "blueprint": blueprint,
        "employees": pipeline.get_employee_statuses(blueprint),
        "publish_queue": scheduler.load_queue(),
        "activity_log": pipeline.activity_log[:30],
    }


def _save_upload(filename: str, content: bytes) -> dict[str, Any]:
    INPUT_DIR.mkdir(parents=True, exist_ok=True)
    target = INPUT_DIR / filename
    target.write_bytes(content)
    return {
        "ok": True,
        "path": f"input/{filename}",
        "bytes": len(content),
        "uploaded_at_wib": now_wib_iso(),
    }


def _extract_uploaded_bytes(raw_body: bytes, content_type: str | None) -> bytes:
    """Ekstrak byte file asli dari multipart/form-data agar tidak menyimpan header boundary."""
    ct = (content_type or "").strip()
    if not ct.lower().startswith("multipart/form-data"):
        return raw_body
    header_block = f"Content-Type: {ct}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8")
    msg = BytesParser(policy=email_default_policy).parsebytes(header_block + raw_body)
    if msg.is_multipart():
        for part in msg.iter_parts():
            if part.get_filename() or part.get_param("name", header="content-disposition") == "file":
                payload = part.get_payload(decode=True)
                if payload is not None:
                    return payload
    return raw_body


try:
    from fastapi import FastAPI, File, HTTPException, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from pydantic import BaseModel

    app = FastAPI(title="Albet AI Studio v1.1 API", version="1.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    class StartProjectRequest(BaseModel):
        theme: str
        format: str = "reels"
        video_style: str = "motion_graph"
        render_engine: str | None = None
        production_mode: str = "full_ai"
        voice_id: str = "id-ID-ArdiNeural"
        auto_pilot: bool = False

    class ApproveScriptRequest(BaseModel):
        scenes: list[dict[str, Any]] | None = None

    class ReviseRequest(BaseModel):
        target: str
        note: str = ""

    @app.get("/api/status")
    def api_status() -> dict[str, Any]:
        return get_status_payload()

    @app.post("/api/upload/reference")
    async def api_upload_reference(file: UploadFile = File(...)) -> dict[str, Any]:
        data = await file.read()
        return _save_upload("reference.mp4", data)

    @app.post("/api/upload/personal")
    async def api_upload_personal(file: UploadFile = File(...)) -> dict[str, Any]:
        data = await file.read()
        return _save_upload("personal_footage.mp4", data)

    @app.post("/api/project/start")
    def api_project_start(req: StartProjectRequest) -> dict[str, Any]:
        try:
            bp = pipeline.start_project(
                theme=req.theme,
                fmt=req.format,
                video_style=req.video_style,
                render_engine=req.render_engine,
                production_mode=req.production_mode,
                voice_id=req.voice_id,
                auto_pilot=req.auto_pilot,
            )
            if req.auto_pilot:
                scheduler.enqueue_from_blueprint(bp)
            return get_status_payload()
        except ValueError as err:
            raise HTTPException(status_code=400, detail=str(err)) from err

    @app.post("/api/approve/script")
    def api_approve_script(req: ApproveScriptRequest | None = None) -> dict[str, Any]:
        try:
            pipeline.approve_script(updated_scenes=req.scenes if req else None)
            return get_status_payload()
        except ValueError as err:
            raise HTTPException(status_code=400, detail=str(err)) from err

    @app.post("/api/revise")
    def api_revise(req: ReviseRequest) -> dict[str, Any]:
        try:
            pipeline.revise_project(target=req.target, note=req.note)
            return get_status_payload()
        except ValueError as err:
            raise HTTPException(status_code=400, detail=str(err)) from err

    @app.post("/api/publish/settings")
    def api_publish_settings(settings: dict[str, Any]) -> dict[str, Any]:
        try:
            pipeline.update_publish_settings(settings)
            return get_status_payload()
        except ValueError as err:
            raise HTTPException(status_code=400, detail=str(err)) from err

    @app.post("/api/approve/video")
    def api_approve_video() -> dict[str, Any]:
        bp = pipeline.load_blueprint()
        if not bp:
            raise HTTPException(status_code=400, detail="Belum ada proyek aktif.")
        scheduler.enqueue_from_blueprint(bp)
        return get_status_payload()

    @app.post("/api/publish/run-due")
    def api_run_due_publish() -> dict[str, Any]:
        processed = scheduler.process_due_jobs()
        return {"processed_count": len(processed), **get_status_payload()}

except ImportError:
    app = None


class _FallbackStudioHandler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, data: dict[str, Any]) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send_json(200, {"ok": True})

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path == "/api/status":
            self._send_json(200, get_status_payload())
            return
        self._send_json(404, {"error": f"Endpoint tidak ditemukan: {path}"})

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            content_type = self.headers.get("Content-Type", "")
            if path == "/api/upload/reference":
                file_bytes = _extract_uploaded_bytes(raw, content_type)
                self._send_json(200, _save_upload("reference.mp4", file_bytes))
                return
            if path == "/api/upload/personal":
                file_bytes = _extract_uploaded_bytes(raw, content_type)
                self._send_json(200, _save_upload("personal_footage.mp4", file_bytes))
                return

            body = json.loads(raw.decode("utf-8") or "{}")
            if path == "/api/project/start":
                bp = pipeline.start_project(
                    theme=str(body.get("theme", "")),
                    fmt=str(body.get("format", "reels")),
                    video_style=str(body.get("video_style", "motion_graph")),
                    render_engine=body.get("render_engine"),
                    production_mode=str(body.get("production_mode", "full_ai")),
                    voice_id=str(body.get("voice_id", "id-ID-ArdiNeural")),
                    auto_pilot=bool(body.get("auto_pilot", False)),
                )
                if body.get("auto_pilot"):
                    scheduler.enqueue_from_blueprint(bp)
                self._send_json(200, get_status_payload())
                return
            if path == "/api/approve/script":
                pipeline.approve_script(updated_scenes=body.get("scenes"))
                self._send_json(200, get_status_payload())
                return
            if path == "/api/revise":
                pipeline.revise_project(target=str(body.get("target", "")), note=str(body.get("note", "")))
                self._send_json(200, get_status_payload())
                return
            if path == "/api/publish/settings":
                pipeline.update_publish_settings(body)
                self._send_json(200, get_status_payload())
                return
            if path == "/api/approve/video":
                bp = pipeline.load_blueprint()
                if not bp:
                    self._send_json(400, {"error": "Belum ada proyek aktif."})
                    return
                scheduler.enqueue_from_blueprint(bp)
                self._send_json(200, get_status_payload())
                return
            if path == "/api/publish/run-due":
                processed = scheduler.process_due_jobs()
                self._send_json(200, {"processed_count": len(processed), **get_status_payload()})
                return
            self._send_json(404, {"error": f"Endpoint tidak ditemukan: {path}"})
        except ValueError as err:
            self._send_json(400, {"error": str(err)})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})


def run_dev_server(host: str = "127.0.0.1", port: int = 8000) -> None:
    if app is not None:
        try:
            import uvicorn  # type: ignore

            uvicorn.run(app, host=host, port=port)
            return
        except ImportError:
            pass
    server = ThreadingHTTPServer((host, port), _FallbackStudioHandler)
    print(f"Albet AI Studio v1.1 API (stdlib fallback) listening on http://{host}:{port}")
    server.serve_forever()


if __name__ == "__main__":
    run_dev_server(port=int(os.environ.get("PORT", "8000")))
