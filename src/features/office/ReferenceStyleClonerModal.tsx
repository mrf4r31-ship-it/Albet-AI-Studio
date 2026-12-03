import { useRef, useState, type ChangeEvent } from "react";
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Palette,
  Sparkles,
  Type,
  Upload,
  X,
} from "lucide-react";
import {
  analyzeCustomStyleFromReferenceImage,
  createCustomStyleFromTextDescription,
  saveCustomAiImageStyle,
  type CustomAiImageStyle,
} from "../../agents/custom-image-style-store.ts";

export interface ReferenceStyleClonerModalProps {
  open: boolean;
  onClose: () => void;
  onStyleSaved: (style: CustomAiImageStyle) => void;
}

type ClonerMode = "image" | "text";

export function ReferenceStyleClonerModal({
  open,
  onClose,
  onStyleSaved,
}: ReferenceStyleClonerModalProps) {
  const [mode, setMode] = useState<ClonerMode>("image");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CustomAiImageStyle | null>(null);
  const [extraNote, setExtraNote] = useState("");

  // Form mode deskripsi teks
  const [textName, setTextName] = useState("");
  const [textDesc, setTextDesc] = useState("");
  const [textSwatch0, setTextSwatch0] = useState("#181e2c");
  const [textSwatch1, setTextSwatch1] = useState("#6366f1");
  const [textSwatch2, setTextSwatch2] = useState("#facc15");
  const [textBright, setTextBright] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) {
      setError("Pilih file gambar yang valid (PNG, JPG, atau WebP).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const analyzed = await analyzeCustomStyleFromReferenceImage({
        file,
        styleNote: extraNote.trim() || undefined,
      });
      setDraft(analyzed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menganalisis gambar referensi style.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBuildFromText = async () => {
    if (!textName.trim() || textDesc.trim().length < 4) {
      setError("Isi Nama Style dan deskripsi gaya gambar minimal 4 karakter.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const built = await createCustomStyleFromTextDescription({
        name: textName,
        descriptionPrompt: textDesc,
        swatches: [textSwatch0, textSwatch1, textSwatch2],
        isBrightStyle: textBright,
      });
      setDraft(built);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyusun style kustom.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraft = () => {
    if (!draft) return;
    const finalLabel = draft.label.trim() || "Style Referensi";
    const saved = saveCustomAiImageStyle({
      ...draft,
      label: finalLabel,
      shortLabel: finalLabel.slice(0, 24),
    });
    onStyleSaved(saved);
    setDraft(null);
    setExtraNote("");
    setTextName("");
    setTextDesc("");
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ref-style-cloner-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-fuchsia-400/35 bg-[#0f1426] p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-600 to-violet-600 text-white shadow">
              <Palette size={17} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="ref-style-cloner-title"
                className="text-sm font-bold text-white sm:text-base"
              >
                Kloning &amp; Buat Style Gambar Sesuai Referensi
              </h2>
              <p className="text-[11px] text-slate-400">
                Upload contoh gambar gaya apapun (atau tulis deskripsi) — otomatis terkunci seragam untuk semua scene.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal kloning style"
            className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-400 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#080d18] p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode("image");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition ${
              mode === "image"
                ? "bg-fuchsia-500/25 text-fuchsia-100"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ImageIcon size={13} />
            Dari Gambar Referensi
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("text");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition ${
              mode === "text"
                ? "bg-cyan-500/25 text-cyan-100"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Type size={13} />
            Dari Deskripsi Bebas
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />

        {/* Mode 1: Upload Gambar Referensi */}
        {mode === "image" && (
          <div className="mt-4 space-y-3">
            <label className="block space-y-1 text-[11px] text-slate-300">
              <span>Catatan Tambahan Gaya (opsional — mis. &quot;karakter pakai hoodie&quot;)</span>
              <input
                type="text"
                maxLength={120}
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder="Opsional: tekankan ciri khusus dari gambar referensi..."
                className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-fuchsia-400 focus:outline-none"
              />
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-fuchsia-400/40 bg-fuchsia-500/[0.06] px-4 py-6 text-center transition hover:border-fuchsia-400/75 hover:bg-fuchsia-500/10 disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 size={24} className="animate-spin text-fuchsia-300" />
                  <span className="text-xs font-semibold text-fuchsia-100">
                    Menganalisis gaya gambar, garis, palet warna &amp; karakter referensi...
                  </span>
                </>
              ) : (
                <>
                  <Upload size={22} className="text-fuchsia-300" />
                  <span className="text-xs font-bold text-white">
                    {draft?.referenceThumbDataUrl
                      ? "Klik untuk Ganti Gambar Referensi Lain"
                      : "Klik untuk Upload Gambar Referensi Style (PNG / JPG / WebP)"}
                  </span>
                  <span className="text-[10.5px] text-slate-400">
                    Screenshot video YouTube, komik, anime, 3D, poster, atau lukisan apa saja
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Mode 2: Deskripsi Teks Bebas */}
        {mode === "text" && (
          <div className="mt-4 space-y-3">
            <label className="block space-y-1 text-[11px] text-slate-300">
              <span className="font-semibold text-white">Nama Style Baru</span>
              <input
                type="text"
                maxLength={48}
                value={textName}
                onChange={(e) => setTextName(e.target.value)}
                placeholder="Contoh: Komik Manga Hitam Putih, Retro 80s Pastel, Lukisan Minyak..."
                className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-[11px] text-slate-300">
              <span className="font-semibold text-white">
                Jelaskan Gaya Gambar yang Diinginkan
              </span>
              <textarea
                rows={3}
                maxLength={320}
                value={textDesc}
                onChange={(e) => setTextDesc(e.target.value)}
                placeholder="Contoh: Gaya komik manga hitam putih dengan efek screentone klasik, garis tinta tajam, dan 1 warna sorotan merah menyala..."
                className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#080d18] p-3">
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <span>Palet 3 Warna:</span>
                <input
                  type="color"
                  aria-label="Warna latar"
                  value={textSwatch0}
                  onChange={(e) => setTextSwatch0(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                />
                <input
                  type="color"
                  aria-label="Warna utama"
                  value={textSwatch1}
                  onChange={(e) => setTextSwatch1(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                />
                <input
                  type="color"
                  aria-label="Warna aksen"
                  value={textSwatch2}
                  onChange={(e) => setTextSwatch2(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={textBright}
                  onChange={(e) => setTextBright(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Latar Cerah/Pastel</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBuildFromText()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Sparkles size={14} />
              )}
              <span>Racik DNA Style dari Deskripsi</span>
            </button>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            {error}
          </p>
        )}

        {/* Hasil Analisis / Draft yang Bisa Diedit sebelum Disimpan */}
        {draft && (
          <div className="mt-4 space-y-3 rounded-xl border border-emerald-400/35 bg-emerald-500/[0.06] p-3.5">
            <div className="flex items-start gap-3">
              {draft.referenceThumbDataUrl && (
                <img
                  src={draft.referenceThumbDataUrl}
                  alt={draft.label}
                  className="h-16 w-24 shrink-0 rounded-lg border border-white/20 object-cover"
                />
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-200">
                    <CheckCircle2 size={13} />
                    DNA Style Siap Disimpan
                  </span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[9.5px] text-slate-200">
                    {draft.analysisMode === "gemini_vision"
                      ? "AI Vision"
                      : draft.analysisMode === "manual_prompt"
                        ? "Kustom Teks"
                        : "Analyzer Lokal Rp0"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {draft.swatches.map((hex, idx) => (
                    <span
                      key={`${hex}-${idx}`}
                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#080d18] px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300"
                    >
                      <span
                        className="size-2.5 rounded-full border border-white/30"
                        style={{ backgroundColor: hex }}
                      />
                      {hex}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <label className="block space-y-1 text-[11px] text-slate-200">
              <span className="font-semibold">Nama Style (tampil di daftar pilihan)</span>
              <input
                type="text"
                maxLength={54}
                value={draft.label}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          label: e.target.value,
                          shortLabel: e.target.value.slice(0, 24),
                        }
                      : prev,
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-1.5 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-[11px] text-slate-200">
              <span className="font-semibold">Arahan Gaya Gambar AI (Prompt DNA — bisa diedit)</span>
              <textarea
                rows={3}
                maxLength={460}
                value={draft.promptDirective}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, promptDirective: e.target.value } : prev,
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-1.5 font-mono text-[10.5px] leading-relaxed text-slate-200 focus:border-emerald-400 focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-[11px] text-slate-200">
              <span className="font-semibold">Kunci Desain Karakter / Subjek (Konsisten Scene 1..N)</span>
              <input
                type="text"
                maxLength={300}
                value={draft.protagonistAnchor}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, protagonistAnchor: e.target.value } : prev,
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-[#080d18] px-3 py-1.5 text-[11px] text-slate-200 focus:border-emerald-400 focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={draft.isBrightStyle}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? { ...prev, isBrightStyle: e.target.checked } : prev,
                    )
                  }
                  className="accent-emerald-400"
                />
                <span>Latar Cerah/Pastel (Scrim ringan)</span>
              </label>

              <button
                type="button"
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 shadow transition hover:bg-emerald-400"
              >
                <CheckCircle2 size={14} />
                Simpan &amp; Pakai Style Ini
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ReferenceStyleClonerModal;
