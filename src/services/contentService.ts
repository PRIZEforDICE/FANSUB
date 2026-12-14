import {
  AdminAuthStatus,
  CategoryItem,
  LibraryPayload,
  SiteSettings,
  UiLanguage,
  VideoItem,
  WatchProgressRecord,
} from '../types/fansub';
import { parseSubtitleCues, SubtitleCue } from '../utils/subtitleUtils';

const PROGRESS_STORAGE_KEY = 'fansub_watch_progress_v1';
const UI_LANG_STORAGE_KEY = 'fansub_ui_lang_v1';

// In-memory Admin Bearer token (never persisted in localStorage/sessionStorage)
let adminBearerToken: string | null = null;
let inflightLibraryPromise: Promise<LibraryPayload> | null = null;
const subtitleCueCache = new Map<string, SubtitleCue[]>();
const inflightSubtitleMap = new Map<string, Promise<SubtitleCue[]>>();

export function setAdminToken(token: string | null): void {
  adminBearerToken = token;
}

export function getAdminToken(): string | null {
  return adminBearerToken;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) ?? {}),
  };

  if (adminBearerToken && url.startsWith('/api/admin')) {
    headers.Authorization = `Bearer ${adminBearerToken}`;
  }

  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export const contentService = {
  async fetchLibrary(): Promise<LibraryPayload> {
    if (inflightLibraryPromise) {
      return inflightLibraryPromise;
    }
    inflightLibraryPromise = apiJson<LibraryPayload>('/api/library').finally(() => {
      inflightLibraryPromise = null;
    });
    return inflightLibraryPromise;
  },

  async fetchSubtitleCues(url: string): Promise<SubtitleCue[]> {
    const cached = subtitleCueCache.get(url);
    if (cached) {
      return cached;
    }

    const inflight = inflightSubtitleMap.get(url);
    if (inflight) {
      return inflight;
    }

    const promise = (async () => {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Subtitle fetch failed (${res.status})`);
      }
      const text = await res.text();
      const cues = parseSubtitleCues(text);
      if (subtitleCueCache.size >= 50) {
        const oldest = subtitleCueCache.keys().next().value;
        if (oldest) subtitleCueCache.delete(oldest);
      }
      subtitleCueCache.set(url, cues);
      return cues;
    })().finally(() => {
      inflightSubtitleMap.delete(url);
    });

    inflightSubtitleMap.set(url, promise);
    return promise;
  },

  prefetchVideoSubtitles(video: VideoItem, uiLang: UiLanguage): void {
    if (!video.subtitles || video.subtitles.length === 0) return;
    const preferred =
      video.subtitles.find((s) => s.lang === uiLang) ?? video.subtitles[0];
    if (preferred?.url) {
      void this.fetchSubtitleCues(preferred.url).catch(() => undefined);
    }
  },

  clearSubtitleCache(): void {
    subtitleCueCache.clear();
  },

  async getAdminAuthStatus(): Promise<AdminAuthStatus> {
    return apiJson<AdminAuthStatus>('/api/admin/auth-status');
  },

  async setupAdmin(password: string): Promise<string> {
    const res = await apiJson<{ token: string }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAdminToken(res.token);
    return res.token;
  },

  async loginAdmin(password: string): Promise<string> {
    const res = await apiJson<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAdminToken(res.token);
    return res.token;
  },

  async logoutAdmin(): Promise<void> {
    await apiJson('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
    setAdminToken(null);
  },

  async fetchAdminData(): Promise<LibraryPayload> {
    return apiJson<LibraryPayload>('/api/admin/data');
  },

  async createVideo(payload: Partial<VideoItem>): Promise<VideoItem> {
    const res = await apiJson<{ video: VideoItem }>('/api/admin/videos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.video;
  },

  async updateVideo(id: string, payload: Partial<VideoItem>): Promise<VideoItem> {
    const res = await apiJson<{ video: VideoItem }>(`/api/admin/videos/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.video;
  },

  async deleteVideo(id: string): Promise<void> {
    await apiJson(`/api/admin/videos/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async reorderVideos(orderedIds: string[]): Promise<VideoItem[]> {
    const res = await apiJson<{ videos: VideoItem[] }>('/api/admin/videos/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    });
    return res.videos;
  },

  async saveCategories(categories: CategoryItem[]): Promise<CategoryItem[]> {
    const res = await apiJson<{ categories: CategoryItem[] }>('/api/admin/categories', {
      method: 'PUT',
      body: JSON.stringify({ categories }),
    });
    return res.categories;
  },

  async saveSettings(settings: SiteSettings): Promise<SiteSettings> {
    const res = await apiJson<{ settings: SiteSettings }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    });
    return res.settings;
  },

  // LocalStorage playback progress (no login required)
  getAllWatchProgress(): Record<string, WatchProgressRecord> {
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, WatchProgressRecord>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  },

  getWatchProgress(videoId: string): WatchProgressRecord | null {
    const all = this.getAllWatchProgress();
    return all[videoId] ?? null;
  },

  saveWatchProgress(videoId: string, currentTime: number, duration: number): void {
    if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return;
    try {
      const all = this.getAllWatchProgress();
      // If finished (> 96%), clear resume marker or keep completed state cleanly
      if (currentTime / duration > 0.96) {
        delete all[videoId];
      } else if (currentTime >= 2) {
        all[videoId] = {
          videoId,
          currentTime,
          duration,
          updatedAt: Date.now(),
        };
      }
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore storage quota errors cleanly
    }
  },

  clearWatchProgress(videoId: string): void {
    try {
      const all = this.getAllWatchProgress();
      delete all[videoId];
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore
    }
  },

  getSavedUiLanguage(): UiLanguage {
    try {
      const val = localStorage.getItem(UI_LANG_STORAGE_KEY);
      return val === 'th' ? 'th' : 'en';
    } catch {
      return 'en';
    }
  },

  saveUiLanguage(lang: UiLanguage): void {
    try {
      localStorage.setItem(UI_LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore
    }
  },
};
