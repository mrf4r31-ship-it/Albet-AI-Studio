"""
Albet AI Studio — LLM Scene Director, Visual Metaphor Translator, & Prompt Sanitizer.

Menyelaraskan seluruh ilustrasi scene dengan narasi dan estetika maskot Manhwa ALBET STUDIO:
1. Penerjemah narasi abstrak -> 1 adegan fisik konkret (metafora visual) dengan struktur wajib:
   [Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood]
2. Kontinuitas antar-scene: menyertakan konteks 1 scene sebelumnya saat menyusun scene berikutnya.
3. Anti-bug & anti-artefak: nol teks/angka/grafik berangka, hindari close-up tangan/jari & kerumunan rapat,
   safe-zone off-center (subjek utama di kiri/tengah-atas, ruang gelap bersih di kanan-bawah untuk maskot
   dan area bawah untuk subtitle).
4. Global Style Lock (GLOBAL_STYLE_SUFFIX) & Negative Prompt (GLOBAL_NEGATIVE_PROMPT) otomatis.
5. Validasi JSON ketat ({"scene_id", "visual_concept", "image_prompt"}) + sanitasi tanda kutip & panjang prompt.
"""

from __future__ import annotations

import json
import os
import re
import urllib.request
from typing import Any

GLOBAL_STYLE_SUFFIX = (
    ", modern Korean manhwa webtoon background art style, clean crisp lineart, "
    "rich cinematic cel-shading, cohesive moody atmospheric lighting, high detail, "
    "2D anime illustration, no text, no watermark"
)

GLOBAL_NEGATIVE_PROMPT = (
    "text, letters, numbers, watermark, signature, logo, gibberish text, "
    "deformed hands, extra fingers, mutated anatomy, extra limbs, distorted face, "
    "blurry, lowres, 3d render, photorealistic, cluttered composition, "
    "split screen, collage, bad perspective"
)

SCENE_DIRECTOR_MIN_PROMPT_CHARS = 55
SCENE_DIRECTOR_MAX_BODY_CHARS = 580

SAFE_ZONE_COMPOSITION_DIRECTIVE = (
    "off-center composition with the single main focal subject placed on the left or upper-center, "
    "leaving clean dark unobstructed negative space in the bottom-right corner and bottom area"
)

SCENE_DIRECTOR_SYSTEM_PROMPT = (
    "You are the Lead Visual Scene Director for ALBET STUDIO (modern Korean manhwa webtoon aesthetic).\n"
    "Your job is to translate an Indonesian narration segment into ONE concrete, visually evocative physical scene "
    "that matches the story emotion and flows seamlessly from the previous scene.\n\n"
    "MANDATORY RULES:\n"
    "1. VISUAL METAPHOR ONLY (NEVER LITERAL ABSTRACT TRANSLATION):\n"
    "   - Never translate abstract Indonesian concepts literally.\n"
    "   - WRONG: narration 'gaji bocor' -> 'leaking salary money'.\n"
    "   - RIGHT: narration 'gaji bocor' -> 'medium wide shot of an empty leather wallet resting on a wooden desk "
    "next to scattered coffee cups and crumpled blank paper receipts, cozy dim apartment room, moody blue-amber evening lighting'.\n"
    "2. MANDATORY 4-PART ENGLISH PROMPT STRUCTURE:\n"
    "   [Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood]\n"
    "   - Always write `image_prompt` in rich, descriptive English.\n"
    "3. SINGLE FOCAL SUBJECT LIMIT:\n"
    "   - Maximum ONE main subject or focal object per scene. Never cram multiple characters, busy props, or dense crowds into one frame.\n"
    "4. SCENE-TO-SCENE CONTINUITY:\n"
    "   - When previous scene context is provided, maintain cohesive color mood, time-of-day progression, and atmosphere so the transition feels natural.\n"
    "5. STRICT ANTI-BUG & ANTI-ARTIFACT RULES:\n"
    "   - FORBIDDEN: Never ask to draw text, letters, numbers, readable phone/laptop screens, numbered charts, graphs, labels, road signs, or nameplates.\n"
    "   - If a screen is needed, describe it strictly as: glowing screen with abstract blurred shapes, no readable text.\n"
    "   - If paper or notebooks are needed, describe them as: blank paper sheets with soft shadows, no readable text.\n"
    "   - AVOID close-up hands, complex finger poses, or dense crowds. Prefer wide shot, medium wide shot, medium shot, over-the-shoulder, or symbolic object/silhouette focus.\n"
    "   - NEVER use quotation marks inside `image_prompt`.\n"
    "6. SAFE ZONE FOR MASCOT & SUBTITLES:\n"
    "   - Frame with off-center composition: place the main focal subject on the left or upper-center, leaving clean dark unobstructed negative space in the bottom-right corner (for the ALBET STUDIO mascot) and along the bottom edge (for subtitles).\n"
    "7. STRICT JSON OUTPUT ONLY (no markdown fence, no extra prose):\n"
    '   {"scene_id": "<id>", "visual_concept": "<short Indonesian/English concrete visual metaphor summary>", "image_prompt": "<English 4-part prompt without quotes or style suffix>"}'
)

# Metafora visual konkret deterministik (selaras dengan aturan anti-teks, 1 fokus, tanpa close-up tangan)
CONCRETE_METAPHOR_RULES: tuple[tuple[re.Pattern[str], str, str], ...] = (
    (
        re.compile(r"(gaji\s+bocor|bocor\s+halus|boros|habis\s+di\s+tengah\s+bulan|belanja\s+impulsif|ludes)", re.I),
        "Dompet kulit kosong di meja kayu bersama gelas kopi berserakan dan struk kusut",
        "medium wide shot of an empty leather wallet resting on the left side of a wooden desk next to scattered takeout coffee cups and crumpled blank paper sheets with soft shadows, no readable text, quiet apartment room, dim moody evening lighting",
    ),
    (
        re.compile(r"(investasi|saham|reksadana|dividen|crypto|kripto|trading|emas|aset|portofolio)", re.I),
        "Meja kerja malam dengan layar monitor bercahaya abstrak dan koin emas berkilau",
        "medium wide shot of a sleek glowing monitor with abstract blurred shapes, no readable text, resting beside a neat stack of brass coins on the upper-left of a dark walnut desk, quiet modern study room overlooking rain-streaked city lights, moody teal and warm amber rim lighting",
    ),
    (
        re.compile(r"(gaji|uang|keuangan|finansial|rupiah|tabung|menabung|hemat|frugal|celengan|budget)", re.I),
        "Toples kaca bening berisi koin di meja kayu diterangi cahaya lampu meja hangat",
        "medium shot of a clear glass jar filled with warm glowing coins resting on the left side of a tidy wooden desk beside a closed minimalist leather notebook, quiet evening room with deep shadows on the right, warm golden desk lamp glow against cool navy evening shadows",
    ),
    (
        re.compile(r"(utang|cicilan|tagihan|pinjol|beban|tekanan|kewalahan)", re.I),
        "Siluet satu orang duduk di depan tumpukan map kertas tebal di meja gelap",
        "wide shot of a lone silhouette seated on the left behind a towering stack of blank paper folders on a dark desk, quiet moody room with tall rainy window, dramatic cool slate-blue shadows and a single dim overhead light beam",
    ),
    (
        re.compile(r"(youtube|konten|kreator|thumbnail|viral|algoritma|monetisasi|subscriber|views)", re.I),
        "Meja studio kreator dengan mikrofon kondensor dan layar bercahaya lembut",
        "medium wide shot of a sleek studio condenser microphone and a laptop displaying a glowing screen with abstract blurred shapes, no readable text, positioned on the upper-left of a dark minimalist creator desk, moody night studio room with soft cyan and violet ambient rim lighting",
    ),
    (
        re.compile(r"\b(ai|robot|teknologi|coding|koding|otomasi|aplikasi|laptop|komputer)\b", re.I),
        "Laptop menyala abstrak di meja kerja futuristik bernuansa malam",
        "medium wide shot of an open modern laptop casting a glowing screen with abstract blurred shapes, no readable text, on the left side of a clean dark workspace desk, quiet night studio with soft bokeh city window in the background, cool electric blue and deep navy atmospheric lighting",
    ),
    (
        re.compile(r"(produktivitas|waktu|fokus|belajar|menunda|prokrastinasi|kebiasaan|habit|rutinitas|pagi)", re.I),
        "Meja belajar rapi dengan jam pasir dan cangkir kopi hangat diterangi sinar pagi",
        "medium wide shot of a brass hourglass and a steaming ceramic coffee mug on the upper-left of a tidy wooden study desk beside a closed notebook, quiet minimalist room with soft sunlight beams slanting through sheer curtains, crisp golden morning light with calm cool shadows",
    ),
    (
        re.compile(r"(burnout|stres|overthinking|cemas|lelah|psikologi|otak|pikiran|mental|stoik)", re.I),
        "Siluet satu tokoh duduk tenang di tepi jendela kamar memandang hujan malam",
        "wide atmospheric shot of a lone figure seated quietly on the left side by a large rain-streaked window looking out at distant blurred city lights, dim minimalist bedroom interior, moody deep indigo evening light with soft warm rim light",
    ),
    (
        re.compile(r"(hp|ponsel|smartphone|scroll|sosmed|tiktok|instagram|begadang|notifikasi)", re.I),
        "Siluet seseorang di kamar gelap diterangi cahaya layar ponsel abstrak",
        "medium wide shot of a lone silhouette resting on the upper-left of a dimly lit bed illuminated by a small glowing screen with abstract blurred shapes, no readable text, quiet dark midnight bedroom with deep shadows across the lower-right, moody cold blue screen glow",
    ),
    (
        re.compile(r"(bisnis|umkm|jualan|omzet|cuan|toko|warung|marketing|ecommerce|shopee|tokopedia)", re.I),
        "Meja studio UMKM rapi dengan tumpukan paket kraft dan lampu hangat sore",
        "wide shot of neatly stacked blank kraft shipping boxes beside a glowing laptop screen with abstract blurred shapes, no readable text, arranged on the left side of a cozy workshop table, warm golden late-afternoon sunlight filtering across a moody shadowed studio",
    ),
    (
        re.compile(r"(sehat|olahraga|lari|gym|gula|puasa|diet|nutrisi|kopi|makan|jantung)", re.I),
        "Satu pelari pagi di jalur taman rindang bermandikan cahaya matahari terbit",
        "wide scenic shot of a lone morning runner framed on the left moving along a tree-lined park path in misty dawn air, peaceful urban park bathed in crisp golden-hour sunrise rays with cool shadowed foreground on the bottom-right",
    ),
    (
        re.compile(r"(sejarah|kerajaan|nusantara|kolonial|perang|kemerdekaan|biografi|tokoh)", re.I),
        "Kapal kayu tradisional berlayar menembus kabut senja kepulauan Nusantara",
        "wide cinematic shot of a lone traditional Nusantara wooden phinisi vessel sailing on the upper-left across calm misty waters, dramatic sunset archipelago horizon, rich golden-amber twilight glow with deep shadowed ocean foreground",
    ),
    (
        re.compile(r"(horor|misteri|seram|hantu|malam|lorong|konspirasi|rahasia)", re.I),
        "Lorong gelap sunyi dengan satu berkas cahaya senter menembus kabut tipis",
        "wide atmospheric shot of an empty dimly lit vintage corridor with a single warm light beam cutting across the upper-left doorway, dusty wooden floor and deep shadows filling the bottom-right, tense moody nocturnal suspense lighting",
    ),
    (
        re.compile(r"(guru|sekolah|kuliah|kampus|skripsi|sarjana|ijazah|ujian|pendidikan)", re.I),
        "Ruang kelas sunyi sore hari dengan tumpukan buku terbuka di meja kayu",
        "wide shot of a quiet classroom wooden desk on the left holding a neat stack of closed textbooks and a warm glowing lamp beside an empty clean chalkboard, golden late-afternoon sunbeams cutting through dust motes with calm dark shadows in the bottom-right",
    ),
    (
        re.compile(r"(rumah|properti|kpr|kos|apartemen|mobil|motor|listrik)", re.I),
        "Kunci rumah logam di meja kayu menghadap jendela senja kota modern",
        "medium shot of a single metallic house key resting on the left side of a dark wooden sill overlooking a glowing twilight residential skyline, quiet interior with deep clean shadow on the bottom-right, atmospheric dusk blue and warm amber lighting",
    ),
)

# Pengganti otomatis frasa berbahaya yang sering memicu teks rusak atau anatomi cacat
_RISKY_PHRASE_REPLACEMENTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(
            r"\b(?:glowing\s+)?(?:upward\s+and\s+downward\s+)?(?:financial|stock|trading|sales|analytics|data)\s+(?:chart|graph|dashboard|monitor|screen)(?:\s+monitor)?\b",
            re.I,
        ),
        "glowing screen with abstract blurred shapes, no readable text",
    ),
    (
        re.compile(r"\b(?:video\s+editing\s+timeline\s+monitor|order\s+dashboard\s+on\s+laptop)\b", re.I),
        "glowing screen with abstract blurred shapes, no readable text",
    ),
    (
        re.compile(r"\b(?:smartphone|phone|laptop|computer|tablet|monitor)\s+screen(?:\s+(?:showing|displaying|with)\s+[^,.]+)?", re.I),
        "glowing screen with abstract blurred shapes, no readable text",
    ),
    (
        re.compile(r"(?<!blank paper )\b(?:handwritten\s+notes|ledger\s+notebook|budget\s+planner|budget\s+notebook|shopping\s+receipts?|receipts?|paycheck\s+envelope|overdue\s+bills|expense\s+bills|rupiah\s+bills|banknotes?|rising\s+sales\s+whiteboard)\b", re.I),
        "blank paper sheets with soft shadows, no readable text",
    ),
    (
        re.compile(r"\b(?:with\s+(?:natural\s+)?five[-\s]?finger\s+hands?|close[-\s]?up\s+(?:of\s+)?(?:hands?|fingers?)|detailed\s+(?:hands?|fingers?)|intricate\s+fingers?)\b", re.I),
        "clean natural silhouette",
    ),
    (
        re.compile(r"\b(?:extreme\s+close[-\s]?up|macro\s+close[-\s]?up|dramatic\s+symbolic\s+close[-\s]?up)\b", re.I),
        "focused medium shot",
    ),
    (
        re.compile(r"\b(?:multi[-\s]?panel|comic\s+strip|comic\s+panels?|comic\s+grid|split[-\s]?screen|diptych|triptych|collage|storyboard\s+frames?)\b", re.I),
        "single unified scene",
    ),
    (
        re.compile(r"\b(?:dense\s+crowd|crowded\s+street|large\s+crowd\s+of\s+people|walking\s+crowd\s+figures)\b", re.I),
        "quiet empty atmospheric background",
    ),
)

_QUOTES_RE = re.compile(r"""["'`“”‘’«»]+""")
_EXISTING_STYLE_TAIL_RE = re.compile(
    r",?\s*modern\s+korean\s+manhwa\s+webtoon\s+background\s+art\s+style[\s\S]*$",
    re.I,
)
_INLINE_NEGATIVE_TAIL_RE = re.compile(
    r"\s*Strict\s+(?:single-image\s+)?rules:[\s\S]*$",
    re.I,
)
_GEMINI_DIRECTOR_MODELS: tuple[str, ...] = (
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-flash-latest",
)


def _strip_markdown_fences(raw: str) -> str:
    text = (raw or "").strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.I)
    if fence:
        text = fence.group(1).strip()
    first = text.find("{")
    last = text.rfind("}")
    if first != -1 and last > first:
        return text[first : last + 1].strip()
    return text


def _strip_trailing_commas(raw: str) -> str:
    return re.sub(r",\s*([}\]])", r"\1", raw)


def parse_and_validate_scene_director_json(
    raw_text: str,
    fallback_scene_id: str = "scene-01",
) -> dict[str, str] | None:
    """
    Memvalidasi output LLM Scene Director harus berupa JSON valid dengan struktur:
      {"scene_id": ..., "visual_concept": ..., "image_prompt": ...}
    """
    extracted = _strip_markdown_fences(raw_text)
    parsed: Any = None
    for candidate in (extracted, _strip_trailing_commas(extracted)):
        try:
            parsed = json.loads(candidate)
            break
        except Exception:
            continue
    if not isinstance(parsed, dict):
        return None

    scene_id = str(parsed.get("scene_id") or fallback_scene_id).strip() or fallback_scene_id
    visual_concept = str(parsed.get("visual_concept") or "").strip()
    image_prompt = str(parsed.get("image_prompt") or parsed.get("visual_prompt") or "").strip()
    if len(image_prompt) < 12:
        return None
    if not visual_concept:
        visual_concept = image_prompt[:90]
    return {
        "scene_id": scene_id,
        "visual_concept": visual_concept,
        "image_prompt": image_prompt,
    }


def _trim_body_clean(text: str, max_chars: int) -> str:
    clean = re.sub(r"\s+", " ", (text or "")).strip(" ,;.")
    if len(clean) <= max_chars:
        return clean
    sliced = clean[:max_chars]
    # Potong di batas koma/titik atau spasi terakhir agar tidak memotong tengah kata
    last_sep = max(sliced.rfind(", "), sliced.rfind(". "))
    if last_sep >= int(max_chars * 0.65):
        return sliced[:last_sep].strip(" ,;.")
    return sliced.rsplit(" ", 1)[0].strip(" ,;.")


def sanitize_image_prompt(
    raw_prompt: str,
    *,
    append_style_suffix: bool = True,
    ensure_safe_zone: bool = True,
    max_body_chars: int = SCENE_DIRECTOR_MAX_BODY_CHARS,
    fallback_subject: str = "medium wide shot of a lone minimalist desk with a warm glowing lamp in a quiet evening study room, moody atmospheric lighting",
) -> str:
    """
    Sanitizer wajib sebelum mengirim prompt ke API gambar:
    - Hapus semua tanda kutip (pemicu AI menggambar tulisan di dalam gambar).
    - Ganti frasa berisiko (chart/grafik berangka, tulisan layar, close-up tangan, multi-panel).
    - Pastikan panjang prompt optimal (tidak kependekan dan tidak bertele-tele).
    - Pastikan komposisi safe-zone off-center (ruang gelap bersih kanan-bawah & bawah).
    - Otomatis menempelkan GLOBAL_STYLE_SUFFIX di akhir tanpa duplikasi dan tanpa terpotong.
    """
    text = (raw_prompt or "").strip()
    text = _INLINE_NEGATIVE_TAIL_RE.sub("", text)
    text = _EXISTING_STYLE_TAIL_RE.sub("", text)
    # Hapus tanda kutip agar generator gambar tidak mencoba menulis kata di dalam gambar
    text = _QUOTES_RE.sub("", text)
    # Hapus kurung meta / markdown bold
    text = re.sub(r"[*_#\[\]{}]+", " ", text)

    for pattern, repl in _RISKY_PHRASE_REPLACEMENTS:
        text = pattern.sub(repl, text)

    text = re.sub(r"\s*,\s*,+\s*", ", ", text)
    text = re.sub(r"\s+", " ", text).strip(" ,;.")

    if len(text) < SCENE_DIRECTOR_MIN_PROMPT_CHARS:
        if text:
            text = f"medium wide shot of {text}, quiet atmospheric room, moody cinematic evening lighting"
        else:
            text = fallback_subject

    lower = text.lower()
    if ensure_safe_zone and "off-center" not in lower and "bottom-right" not in lower:
        budget_for_main = max(120, max_body_chars - len(SAFE_ZONE_COMPOSITION_DIRECTIVE) - 4)
        text = f"{_trim_body_clean(text, budget_for_main)}, {SAFE_ZONE_COMPOSITION_DIRECTIVE}"
    else:
        text = _trim_body_clean(text, max_body_chars)

    if append_style_suffix:
        return f"{text}{GLOBAL_STYLE_SUFFIX}"
    return text


def build_scene_director_user_prompt(
    scene_id: str,
    narration: str,
    theme: str,
    aspect_ratio: str = "16:9",
    phase: str = "retention",
    previous_scene: dict[str, Any] | None = None,
) -> str:
    """Menyusun user prompt untuk LLM Scene Director dengan konteks 1 scene sebelumnya."""
    framing_hint = "9:16 vertical portrait" if aspect_ratio == "9:16" else "16:9 widescreen"
    prev_block = "None (this is the opening scene; establish a cohesive moody evening/cinematic color mood)."
    if previous_scene:
        prev_concept = str(previous_scene.get("visual_concept") or "").strip()
        prev_prompt = str(previous_scene.get("image_prompt") or previous_scene.get("visual_prompt") or "").strip()
        prev_narr = str(previous_scene.get("narration") or "").strip()
        prev_block = (
            f"Previous Scene ID: {previous_scene.get('scene_id', 'prev')}\n"
            f"Previous Narration: {prev_narr[:180]}\n"
            f"Previous Visual Concept: {prev_concept[:180]}\n"
            f"Previous Image Prompt: {prev_prompt[:260]}\n"
            "Keep lighting temperature, time-of-day progression, and color atmosphere smoothly connected to this previous scene."
        )

    return (
        f"Scene ID: {scene_id}\n"
        f"Video Topic: {theme.strip()}\n"
        f"Story Phase: {phase}\n"
        f"Target Aspect Ratio: {framing_hint}\n"
        f"Current Indonesian Narration: {narration.strip()}\n\n"
        f"Previous Scene Context:\n{prev_block}\n\n"
        "Return ONLY one valid JSON object: "
        '{"scene_id": "...", "visual_concept": "...", "image_prompt": "..."}'
    )


def build_deterministic_scene_direction(
    scene_id: str,
    narration: str,
    theme: str,
    aspect_ratio: str = "16:9",
    phase: str = "retention",
    previous_scene: dict[str, Any] | None = None,
    existing_visual_prompt: str = "",
) -> dict[str, str]:
    """
    Fallback deterministik berbasis metafora visual konkret (zero abstract translation)
    dengan kontinuitas suasana dari 1 scene sebelumnya + struktur 4 bagian + safe-zone.
    """
    combined = f"{narration} {theme}".lower()
    visual_concept = ""
    base_prompt = ""

    clean_existing = (existing_visual_prompt or "").strip()
    if len(clean_existing) >= 24 and not re.search(
        r"\b(yang|dan|dengan|untuk|pada|dari|dalam|gaji|uang|masalah|langkah|solusi|kartu)\b",
        clean_existing,
        re.I,
    ):
        base_prompt = clean_existing
        visual_concept = f"Adegan konkret sinkron narasi ({phase})"
    else:
        for pattern, concept_id, concrete_en in CONCRETE_METAPHOR_RULES:
            if pattern.search(combined):
                visual_concept = concept_id
                base_prompt = concrete_en
                break

    if not base_prompt:
        visual_concept = f"Ilustrasi atmosferik simbolis untuk {theme[:60]}"
        base_prompt = (
            "medium wide shot of a lone thoughtful figure seated on the left side of a tidy wooden desk "
            "beside a warm glowing desk lamp and a closed leather notebook, quiet evening study room overlooking soft rain"
        )

    phase_lighting = {
        "hook": "dramatic moody cobalt shadows with sharp warm amber rim highlight",
        "retention": "cohesive moody slate-blue ambient lighting with soft warm key light",
        "data_proof": "high-contrast atmospheric dusk lighting spotlighting the single focal object",
        "payoff": "warm golden dawn breakthrough light cutting softly through cool evening shadows",
        "cta": "calm uplifting twilight glow with serene hopeful atmosphere",
    }.get(phase, "cohesive moody evening atmospheric lighting")

    continuity_clause = ""
    if previous_scene:
        prev_prompt = str(
            previous_scene.get("image_prompt") or previous_scene.get("visual_prompt") or ""
        ).lower()
        if "morning" in prev_prompt or "dawn" in prev_prompt or "sunrise" in prev_prompt:
            continuity_clause = "continuing the crisp golden morning color palette and calm atmosphere"
        elif "sunset" in prev_prompt or "twilight" in prev_prompt or "afternoon" in prev_prompt:
            continuity_clause = "continuing the warm dusk amber-and-indigo color continuity"
        else:
            continuity_clause = "continuing the cohesive moody indigo-and-warm-amber night lighting"

    framing_tag = "9:16 vertical framing" if aspect_ratio == "9:16" else "16:9 widescreen framing"
    parts = [framing_tag, base_prompt]
    if "lighting" not in base_prompt.lower():
        parts.append(phase_lighting)
    if continuity_clause:
        parts.append(continuity_clause)

    sanitized_prompt = sanitize_image_prompt(
        ", ".join(parts),
        append_style_suffix=True,
        ensure_safe_zone=True,
    )
    return {
        "scene_id": scene_id,
        "visual_concept": visual_concept,
        "image_prompt": sanitized_prompt,
    }


def direct_scene_visual_prompt_with_llm(
    scene_id: str,
    narration: str,
    theme: str,
    aspect_ratio: str = "16:9",
    phase: str = "retention",
    previous_scene: dict[str, Any] | None = None,
    existing_visual_prompt: str = "",
) -> dict[str, str]:
    """
    Memanggil LLM Scene Director (Gemini REST API) untuk mengubah 1 potongan narasi
    menjadi {"scene_id", "visual_concept", "image_prompt"} dengan konteks 1 scene sebelumnya,
    lalu memvalidasi JSON & mensanitasi prompt + menempelkan GLOBAL_STYLE_SUFFIX.
    Otomatis fallback ke `build_deterministic_scene_direction` saat offline atau LLM tidak tersedia.
    """
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return build_deterministic_scene_direction(
            scene_id,
            narration,
            theme,
            aspect_ratio=aspect_ratio,
            phase=phase,
            previous_scene=previous_scene,
            existing_visual_prompt=existing_visual_prompt,
        )

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return build_deterministic_scene_direction(
            scene_id,
            narration,
            theme,
            aspect_ratio=aspect_ratio,
            phase=phase,
            previous_scene=previous_scene,
            existing_visual_prompt=existing_visual_prompt,
        )

    user_prompt = build_scene_director_user_prompt(
        scene_id=scene_id,
        narration=narration,
        theme=theme,
        aspect_ratio=aspect_ratio,
        phase=phase,
        previous_scene=previous_scene,
    )
    body = json.dumps(
        {
            "systemInstruction": {"parts": [{"text": SCENE_DIRECTOR_SYSTEM_PROMPT}]},
            "contents": [{"parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.6,
            },
        }
    ).encode("utf-8")

    for model_id in _GEMINI_DIRECTOR_MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=22) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            raw_text = payload["candidates"][0]["content"]["parts"][0]["text"]
            validated = parse_and_validate_scene_director_json(raw_text, fallback_scene_id=scene_id)
            if validated:
                validated["image_prompt"] = sanitize_image_prompt(
                    validated["image_prompt"],
                    append_style_suffix=True,
                    ensure_safe_zone=True,
                )
                return validated
        except Exception:
            continue

    return build_deterministic_scene_direction(
        scene_id,
        narration,
        theme,
        aspect_ratio=aspect_ratio,
        phase=phase,
        previous_scene=previous_scene,
        existing_visual_prompt=existing_visual_prompt,
    )


def direct_all_scenes_sequentially(
    scenes: list[dict[str, Any]],
    theme: str,
    aspect_ratio: str = "16:9",
) -> list[dict[str, str]]:
    """
    Menjalankan Scene Director secara berurutan dari Scene 1..N dengan menyertakan
    konteks 1 scene sebelumnya agar warna, pencahayaan, dan suasana tetap nyambung.
    """
    results: list[dict[str, str]] = []
    previous_ctx: dict[str, Any] | None = None
    for idx, scene in enumerate(scenes, start=1):
        scene_id = str(scene.get("scene_id") or f"scene-{idx:02d}")
        narration = str(scene.get("narration") or scene.get("on_screen_text") or theme)
        phase = str(scene.get("phase") or scene.get("scene_type") or "retention")
        existing = str(scene.get("image_prompt") or scene.get("visual_prompt") or "").strip()

        directed = direct_scene_visual_prompt_with_llm(
            scene_id=scene_id,
            narration=narration,
            theme=theme,
            aspect_ratio=aspect_ratio,
            phase=phase,
            previous_scene=previous_ctx,
            existing_visual_prompt=existing,
        )
        scene["visual_concept"] = directed["visual_concept"]
        scene["image_prompt"] = directed["image_prompt"]
        scene["visual_prompt"] = directed["image_prompt"]
        results.append(directed)
        previous_ctx = {
            "scene_id": scene_id,
            "narration": narration,
            "visual_concept": directed["visual_concept"],
            "image_prompt": directed["image_prompt"],
        }
    return results
