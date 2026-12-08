import {
  requestJsonFromConfiguredLlm,
  type GenerateSocialCopyOptions,
} from "./social-caption-client.ts";
import {
  buildDistinctFallbackHeadlineSet,
  buildIntactFallbackHeadline,
  buildThumbnailHeadlinePrompt,
  parseThumbnailHeadlineJson,
  type ThumbnailHeadlineCopy,
  type ThumbnailHeadlineSource,
} from "../features/office/thumbnail-headline.ts";

export interface GeneratedThumbnailHeadline extends ThumbnailHeadlineCopy {
  source: ThumbnailHeadlineSource;
  /** Jumlah percobaan LLM yang dilakukan (0 bila LLM tidak tersedia). */
  attempts: number;
  /** Alasan jujur bila memakai fallback. */
  fallbackReason?: string;
  modelUsed?: string;
}

export interface GenerateThumbnailHeadlineInput {
  topic: string;
  narration?: string;
  /** Teks tambahan (mis. hook skrip) yang boleh dipakai fallback sebagai judul utuh. */
  fallbackCandidates?: readonly (string | undefined)[];
  angleHint?: string;
}

const MAX_LLM_ATTEMPTS = 3;

/**
 * Meminta LLM menulis SATU headline utuh (top_text + highlight_text) lalu memvalidasinya.
 * Bila ditolak validator, LLM diminta menulis ulang dengan alasan penolakan (maks 3 percobaan).
 * Bila LLM tidak tersedia / tetap gagal → fallback judul pendek UTUH (tanpa potong per kata).
 */
export async function generateThumbnailHeadline(
  input: GenerateThumbnailHeadlineInput,
  options: GenerateSocialCopyOptions = {},
): Promise<GeneratedThumbnailHeadline> {
  const fallback = () =>
    buildIntactFallbackHeadline([input.topic, ...(input.fallbackCandidates ?? [])]);

  let feedback: string[] | undefined;
  let previous: ThumbnailHeadlineCopy | undefined;
  let attempts = 0;
  let lastReason = "";
  let modelUsed: string | undefined;

  for (let i = 0; i < MAX_LLM_ATTEMPTS; i += 1) {
    const prompt = buildThumbnailHeadlinePrompt(input.topic, input.narration ?? "", {
      angleHint: input.angleHint,
      feedback,
      previousAttempt: previous,
    });
    const res = await requestJsonFromConfiguredLlm(prompt, options);
    if (!res) {
      lastReason =
        attempts === 0
          ? "LLM belum aktif / tidak merespons — memakai judul utuh sebagai fallback."
          : lastReason || "LLM tidak mengembalikan JSON valid.";
      break;
    }
    attempts += 1;
    modelUsed = res.modelUsed;
    const parsed = parseThumbnailHeadlineJson(res.data);
    if (!parsed) {
      feedback = ["Output bukan JSON {top_text, highlight_text} yang terisi."];
      previous = undefined;
      lastReason = feedback[0];
      continue;
    }
    if (parsed.validation.ok) {
      return {
        ...parsed.copy,
        source: "llm",
        attempts,
        modelUsed,
      };
    }
    feedback = parsed.validation.reasons;
    previous = parsed.copy;
    lastReason = parsed.validation.reasons.join(" ");
  }

  const fb = fallback();
  return {
    top_text: fb.top_text,
    highlight_text: fb.highlight_text,
    source: "fallback_title",
    attempts,
    fallbackReason: lastReason || "Fallback judul utuh.",
    modelUsed,
  };
}

const ANGLE_HINTS: readonly string[] = [
  "Curiosity gap: bikin penonton bertanya-tanya hasil/akibatnya.",
  "Kontras: sorot perbedaan sebelum vs sesudah atau masalah vs solusi dari topik ini.",
  "Angka kuat: soroti angka/hasil paling mencolok yang benar-benar ada di topik atau skrip.",
];

/** Membuat 3 headline (A/B/C) paralel dengan sudut pandang berbeda; masing-masing divalidasi & punya fallback utuh yang unik. */
export async function generateThumbnailHeadlineSet(
  input: Omit<GenerateThumbnailHeadlineInput, "angleHint">,
  options: GenerateSocialCopyOptions = {},
): Promise<[GeneratedThumbnailHeadline, GeneratedThumbnailHeadline, GeneratedThumbnailHeadline]> {
  const results = await Promise.all(
    ANGLE_HINTS.map((angleHint) => generateThumbnailHeadline({ ...input, angleHint }, options)),
  );
  // Pastikan variasi fallback (saat LLM tidak aktif/gagal) tidak menampilkan 3 teks yang sama persis!
  const distinctFallbacks = buildDistinctFallbackHeadlineSet([
    input.topic,
    ...(input.fallbackCandidates ?? []),
  ]);
  const usedKeys = new Set<string>();
  const finalResults = results.map((item, idx) => {
    if (item.source === "llm") {
      usedKeys.add(`${item.top_text} ${item.highlight_text}`.trim().toUpperCase());
      return item;
    }
    const candidate =
      distinctFallbacks.find(
        (fb) => !usedKeys.has(`${fb.top_text} ${fb.highlight_text}`.trim().toUpperCase()),
      ) ?? distinctFallbacks[idx];
    const nextKey = `${candidate.top_text} ${candidate.highlight_text}`.trim().toUpperCase();
    if (nextKey) usedKeys.add(nextKey);
    return {
      ...item,
      top_text: candidate.top_text,
      highlight_text: candidate.highlight_text,
    };
  });
  return [finalResults[0], finalResults[1], finalResults[2]];
}
