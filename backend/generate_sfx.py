"""
Generator otomatis 5 aset SFX .wav dan 1 BGM ambient .wav memakai Python stdlib (wave + math).
Menjamin pipeline audio Albet AI Studio selalu memiliki file audio valid tanpa error file hilang.
"""

from __future__ import annotations

import math
import struct
import wave
from pathlib import Path

SAMPLE_RATE = 44100


def write_wav(path: Path, samples: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for sample in samples:
            clamped = max(-1.0, min(1.0, sample))
            frames.extend(struct.pack("<h", int(clamped * 32767)))
        wf.writeframes(bytes(frames))


def gen_whoosh_fast(duration: float = 0.42) -> list[float]:
    total = int(SAMPLE_RATE * duration)
    out: list[float] = []
    phase = 0.0
    for i in range(total):
        t = i / SAMPLE_RATE
        p = t / duration
        env = math.sin(math.pi * p) ** 1.4
        freq = 220.0 + 1600.0 * math.sin(math.pi * p)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        # Filtered pseudo-air texture blended with sweep
        air = math.sin(phase) * 0.45 + math.sin(phase * 2.13) * 0.25 + math.sin(phase * 3.71) * 0.15
        out.append(air * env * 0.65)
    return out


def gen_pop_chart(duration: float = 0.22) -> list[float]:
    total = int(SAMPLE_RATE * duration)
    out: list[float] = []
    phase = 0.0
    for i in range(total):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 22.0) * min(1.0, t / 0.008)
        freq = 480.0 + 720.0 * math.exp(-t * 32.0)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        out.append((math.sin(phase) * 0.78 + math.sin(phase * 2.0) * 0.18) * env * 0.85)
    return out


def gen_bass_impact(duration: float = 0.65) -> list[float]:
    total = int(SAMPLE_RATE * duration)
    out: list[float] = []
    phase = 0.0
    for i in range(total):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 6.5) * min(1.0, t / 0.004)
        freq = 42.0 + 135.0 * math.exp(-t * 18.0)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        sub = math.sin(phase)
        punch = math.tanh(sub * 1.8)
        out.append(punch * env * 0.9)
    return out


def gen_riser_tension(duration: float = 1.2) -> list[float]:
    total = int(SAMPLE_RATE * duration)
    out: list[float] = []
    phase = 0.0
    for i in range(total):
        t = i / SAMPLE_RATE
        p = t / duration
        env = (p ** 1.8) * (1.0 - max(0.0, (p - 0.92) / 0.08))
        freq = 140.0 * (2.0 ** (p * 3.0))
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        tone = math.sin(phase) * 0.6 + math.sin(phase * 1.5) * 0.25 + math.sin(phase * 2.0) * 0.15
        out.append(tone * env * 0.55)
    return out


def gen_marker_draw(duration: float = 0.34) -> list[float]:
    total = int(SAMPLE_RATE * duration)
    out: list[float] = []
    phase = 0.0
    for i in range(total):
        t = i / SAMPLE_RATE
        p = t / duration
        env = math.sin(math.pi * p) ** 0.7
        freq = 1250.0 + 420.0 * math.sin(2.0 * math.pi * 16.0 * t)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        scratch = math.sin(phase) * 0.4 + math.sin(phase * 2.7) * 0.3 + math.sin(phase * 4.1) * 0.18
        out.append(scratch * env * 0.38)
    return out


def gen_ambient_bgm(duration: float = 8.0) -> list[float]:
    """Loopable calm studio electronic pad (-18 dB friendly)."""
    total = int(SAMPLE_RATE * duration)
    out: list[float] = []
    freqs = [110.0, 164.81, 220.0, 261.63]  # Am7 warm chord
    for i in range(total):
        t = i / SAMPLE_RATE
        # Smooth crossfade loop envelope
        fade = 1.0
        if t < 0.25:
            fade = t / 0.25
        elif t > duration - 0.25:
            fade = (duration - t) / 0.25
        pulse = 0.75 + 0.25 * math.sin(2.0 * math.pi * 1.0 * t)
        val = sum(math.sin(2.0 * math.pi * f * t) for f in freqs) / len(freqs)
        out.append(val * pulse * fade * 0.18)
    return out


def ensure_all_audio_assets(root_dir: Path | None = None) -> dict[str, str]:
    root = root_dir or Path(__file__).resolve().parent.parent
    sfx_dir = root / "assets" / "sfx"
    bgm_dir = root / "assets" / "bgm"
    generated: dict[str, str] = {}

    sfx_specs = {
        "whoosh_fast.wav": gen_whoosh_fast,
        "pop_chart.wav": gen_pop_chart,
        "bass_impact.wav": gen_bass_impact,
        "riser_tension.wav": gen_riser_tension,
        "marker_draw.wav": gen_marker_draw,
    }
    for filename, fn in sfx_specs.items():
        target = sfx_dir / filename
        write_wav(target, fn())
        generated[filename] = str(target.relative_to(root)).replace("\\", "/")

    bgm_target = bgm_dir / "ambient_pulse.wav"
    write_wav(bgm_target, gen_ambient_bgm())
    generated["ambient_pulse.wav"] = str(bgm_target.relative_to(root)).replace("\\", "/")
    return generated


if __name__ == "__main__":
    result = ensure_all_audio_assets()
    for name, rel in result.items():
        print(f"Generated: {rel} ({name})")
