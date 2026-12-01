"""Skrip verifikasi otomatis backend, kontrak JSON, 10 SKILL.md, & 5 aset SFX .wav."""

from __future__ import annotations

import json
import re
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import backend.pipeline as pip
import backend.scheduler as sch
import backend.server as srv


def main() -> None:
    # 1. Verifikasi 5 file SFX + 1 BGM WAV valid
    wav_files = [
        "assets/sfx/whoosh_fast.wav",
        "assets/sfx/pop_chart.wav",
        "assets/sfx/bass_impact.wav",
        "assets/sfx/riser_tension.wav",
        "assets/sfx/marker_draw.wav",
        "assets/bgm/ambient_pulse.wav",
    ]
    for rel in wav_files:
        path = ROOT / rel
        assert path.exists(), f"WAV hilang: {rel}"
        with wave.open(str(path), "rb") as wf:
            assert wf.getnframes() > 0, f"WAV kosong: {rel}"

    # 2. Validasi contracts/blueprint.example.json terhadap contracts/blueprint.schema.json
    schema = json.loads((ROOT / "contracts/blueprint.schema.json").read_text(encoding="utf-8"))
    example = json.loads((ROOT / "contracts/blueprint.example.json").read_text(encoding="utf-8"))
    for key in schema["required"]:
        assert key in example, f"Key wajib hilang: {key}"
    assert example["studio_name"] == schema["properties"]["studio_name"]["const"]
    assert re.match(schema["properties"]["version"]["pattern"], example["version"])
    assert example["status"] in schema["properties"]["status"]["enum"]
    cfg_props = schema["properties"]["config"]["properties"]
    assert example["config"]["format"] in cfg_props["format"]["enum"]
    assert example["config"]["video_style"] in cfg_props["video_style"]["enum"]
    assert example["config"]["render_engine"] in cfg_props["render_engine"]["enum"]
    assert example["config"]["production_mode"] in cfg_props["production_mode"]["enum"]

    for scene in example["scenes"]:
        narration = scene["narration"]
        assert not pip.detect_ai_cliches(narration), f"Klise AI ditemukan di narasi: {narration}"
    for plat_name, plat_cfg in example["publish_schedule"]["platforms"].items():
        caption = plat_cfg["caption"]
        assert not pip.detect_ai_cliches(caption), f"Klise AI ditemukan di caption {plat_name}: {caption}"

    # 3. Verifikasi 10 SKILL.md terbaca
    skills = pip.load_skill_documents()
    assert len(skills) == 10, f"Diharapkan 10 SKILL.md, ditemukan {len(skills)}"

    # 4. Verifikasi import & status API server + anti-cliché sanitizer
    sample_cliche = "Ini bukan hanya soal waktu, tapi soal energi harianmu."
    assert len(pip.detect_ai_cliches(sample_cliche)) > 0
    cleaned = pip.sanitize_direct_copy(sample_cliche)
    assert len(pip.detect_ai_cliches(cleaned)) == 0

    status = srv.get_status_payload()
    assert status["studio_name"] == "Albet AI Studio"
    assert len(status["employees"]) == 10
    assert isinstance(sch.SocialPublishScheduler(pip.StudioPipeline()).load_queue(), list)

    print("VERIFIKASI BACKEND LULUS: 6 WAV valid, blueprint.example.json valid, 10 SKILL.md valid, server/pipeline/scheduler import bersih.")


if __name__ == "__main__":
    main()
