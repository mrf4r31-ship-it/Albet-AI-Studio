import type { VideoAspectRatio } from "../../agents/workers/scriptwriter.worker.ts";

export interface SessionVideoAsset {
  id: string;
  projectId: string;
  topic: string;
  fileName: string;
  mimeType: string;
  aspectRatio: VideoAspectRatio;
  durationSeconds: number;
  sceneCount: number;
  sizeBytes: number;
  hasAudioTrack: boolean;
  createdAt: string;
  objectUrl: string;
  blob?: Blob;
}

export type SessionVideoListener = () => void;

function generateVideoAssetId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `vid_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `vid_${Date.now().toString(36)}`;
}

export function triggerUrlDownload(url: string, fileName: string): void {
  if (typeof document === "undefined") {
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

export class SessionVideoStore {
  private videos: SessionVideoAsset[] = [];
  private snapshot: readonly SessionVideoAsset[] = [];
  private listeners = new Set<SessionVideoListener>();

  addVideo(input: {
    projectId: string;
    topic: string;
    fileName: string;
    blob: Blob;
    mimeType: string;
    aspectRatio: VideoAspectRatio;
    durationSeconds: number;
    sceneCount: number;
    hasAudioTrack?: boolean;
  }): SessionVideoAsset {
    const objectUrl =
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(input.blob)
        : "";

    const asset: SessionVideoAsset = {
      id: generateVideoAssetId(),
      projectId: input.projectId,
      topic: input.topic,
      fileName: input.fileName,
      mimeType: input.mimeType || input.blob.type || "video/webm",
      aspectRatio: input.aspectRatio,
      durationSeconds: input.durationSeconds,
      sceneCount: input.sceneCount,
      sizeBytes: input.blob.size,
      hasAudioTrack: Boolean(input.hasAudioTrack),
      createdAt: new Date().toISOString(),
      objectUrl,
      blob: input.blob,
    };

    this.videos = [asset, ...this.videos];
    this.snapshot = [...this.videos];
    this.emit();
    return asset;
  }

  removeVideo(videoId: string): void {
    const target = this.videos.find((item) => item.id === videoId);
    if (!target) {
      return;
    }
    if (
      target.objectUrl &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(target.objectUrl);
    }
    this.videos = this.videos.filter((item) => item.id !== videoId);
    this.snapshot = [...this.videos];
    this.emit();
  }

  clearAll(): void {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      for (const item of this.videos) {
        if (item.objectUrl) {
          URL.revokeObjectURL(item.objectUrl);
        }
      }
    }
    this.videos = [];
    this.snapshot = [];
    this.emit();
  }

  getSnapshot(): readonly SessionVideoAsset[] {
    return this.snapshot;
  }

  getVideosByProject(projectId: string): readonly SessionVideoAsset[] {
    return this.snapshot.filter((item) => item.projectId === projectId);
  }

  subscribe(listener: SessionVideoListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const sessionVideoStore = new SessionVideoStore();
