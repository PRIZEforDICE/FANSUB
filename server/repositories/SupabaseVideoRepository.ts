import type { CategoryItem, SiteSettings, VideoItem } from '../../src/types/fansub.ts';
import type { AdminAuthRecord, IVideoRepository } from './IVideoRepository.ts';
import { DEFAULT_CATEGORIES, DEFAULT_SITE_SETTINGS } from './seedData.ts';

/**
 * Drop-in Supabase PostgREST repository adapter.
 * Switch backends by setting SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables
 * and applying /supabase/schema.sql to your Supabase project.
 */
export class SupabaseVideoRepository implements IVideoRepository {
  readonly providerName = 'supabase' as const;
  private readonly baseUrl: string;
  private readonly serviceKey: string;

  constructor(baseUrl: string, serviceKey: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.serviceKey = serviceKey;
  }

  private isMissingTableError(err: unknown): boolean {
    if (!(err instanceof Error)) return false;
    const msg = err.message.toLowerCase();
    return (
      msg.includes('pgrst205') ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table') ||
      msg.includes('supabase rest error (404)')
    );
  }

  private normalizeVideo(raw: Record<string, unknown>): VideoItem {
    const pick = <T>(camel: string, fallback: T): T => {
      const lower = camel.toLowerCase();
      const snake = camel.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
      const val = raw[camel] ?? raw[lower] ?? raw[snake];
      return (val !== undefined && val !== null ? val : fallback) as T;
    };

    const category = pick<string>('category', 'DICE Content');
    const categoriesRaw = pick<unknown>('categories', [category]);
    const categories = Array.isArray(categoriesRaw)
      ? categoriesRaw.map(String)
      : [category];

    const subtitlesRaw = pick<unknown>('subtitles', []);
    const subtitles = Array.isArray(subtitlesRaw) ? subtitlesRaw : [];

    return {
      id: String(raw.id ?? ''),
      title: String(raw.title ?? ''),
      titleTh: pick<string | undefined>('titleTh', undefined),
      description: String(raw.description ?? ''),
      descriptionTh: pick<string | undefined>('descriptionTh', undefined),
      thumbnailUrl: pick<string>('thumbnailUrl', ''),
      heroBannerUrl: pick<string | undefined>('heroBannerUrl', undefined),
      videoUrl: pick<string>('videoUrl', ''),
      sourceType: pick<VideoItem['sourceType']>('sourceType', 'mp4'),
      releaseYear: Number(pick<number>('releaseYear', new Date().getFullYear())),
      releaseDate: pick<string>('releaseDate', new Date().toISOString().slice(0, 10)),
      durationLabel: pick<string>('durationLabel', '00:00'),
      durationSeconds: Number(pick<number>('durationSeconds', 0)),
      category,
      categories,
      subtitles: subtitles as VideoItem['subtitles'],
      originalCredit: pick<string>('originalCredit', ''),
      translatorCredit: pick<string>(
        'translatorCredit',
        'Translated & Subtitled by PRIZE FOR DICE'
      ),
      isFansubOriginal: Boolean(pick<boolean>('isFansubOriginal', true)),
      isHero: Boolean(pick<boolean>('isHero', false)),
      isFeatured: Boolean(pick<boolean>('isFeatured', false)),
      isNew: Boolean(pick<boolean>('isNew', false)),
      status: pick<VideoItem['status']>('status', 'draft'),
      publishAt: pick<string>('publishAt', new Date().toISOString()),
      displayOrder: Number(pick<number>('displayOrder', 0)),
      createdAt: pick<string>('createdAt', new Date().toISOString()),
      updatedAt: pick<string>('updatedAt', new Date().toISOString()),
    };
  }

  private normalizeCategory(raw: Record<string, unknown>, idx: number): CategoryItem {
    const name = String(raw.name ?? '');
    return {
      id: String(raw.id ?? `cat-${idx}`),
      slug: String(raw.slug ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
      name,
      nameTh: String(raw.nameTh ?? raw.nameth ?? raw.name_th ?? name),
      displayOrder: Number(raw.displayOrder ?? raw.displayorder ?? raw.display_order ?? idx + 1),
    };
  }

  private isJwtKey(key: string): boolean {
    return key.split('.').length === 3;
  }

  private async request<T>(
    tablePath: string,
    options: RequestInit = {}
  ): Promise<T> {
    if (!this.baseUrl.startsWith('http://') && !this.baseUrl.startsWith('https://')) {
      throw new Error('SUPABASE_URL must start with https:// (e.g. https://your-project.supabase.co)');
    }

    const authHeaders: Record<string, string> = {
      apikey: this.serviceKey,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    };
    if (this.isJwtKey(this.serviceKey)) {
      authHeaders.Authorization = `Bearer ${this.serviceKey}`;
    }

    const res = await fetch(`${this.baseUrl}/rest/v1/${tablePath}`, {
      ...options,
      signal: options.signal ?? AbortSignal.timeout(8000),
      headers: {
        ...authHeaders,
        ...(options.headers ?? {}),
      },
    });

    if (!res.ok) {
      const body = await res.text();
      if (res.status === 401 || body.includes('42501') || body.toLowerCase().includes('permission denied')) {
        if (body.toLowerCase().includes('to service_role')) {
          throw new Error(
            'Supabase table permissions missing for service_role. Run in Supabase SQL Editor: GRANT USAGE ON SCHEMA public TO service_role; GRANT ALL ON public.fansub_videos, public.fansub_categories, public.fansub_config TO service_role;'
          );
        }
        throw new Error(
          `Supabase permission denied (${res.status}): ${body} — verify SUPABASE_SERVICE_ROLE_KEY is your Supabase Secret / service_role key.`
        );
      }
      throw new Error(`Supabase REST error (${res.status}): ${body}`);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  async listAllVideos(): Promise<VideoItem[]> {
    try {
      const rows = await this.request<Array<Record<string, unknown>>>('fansub_videos?select=*');
      return rows
        .map((r) => this.normalizeVideo(r))
        .sort((a, b) => a.displayOrder - b.displayOrder);
    } catch (err) {
      if (this.isMissingTableError(err)) return [];
      throw err;
    }
  }

  async listPublishedVideos(nowIso = new Date().toISOString()): Promise<VideoItem[]> {
    const nowMs = Date.parse(nowIso);
    const videos = await this.listAllVideos();
    return videos.filter((v) => {
      if (v.status !== 'published') return false;
      const publishMs = Date.parse(v.publishAt);
      return Number.isNaN(publishMs) || publishMs <= nowMs;
    });
  }

  async getVideoById(id: string): Promise<VideoItem | null> {
    try {
      const rows = await this.request<Array<Record<string, unknown>>>(
        `fansub_videos?select=*&id=eq.${encodeURIComponent(id)}&limit=1`
      );
      return rows[0] ? this.normalizeVideo(rows[0]) : null;
    } catch (err) {
      if (this.isMissingTableError(err)) return null;
      throw err;
    }
  }

  async createVideo(video: VideoItem): Promise<VideoItem> {
    const rows = await this.request<Array<Record<string, unknown>>>('fansub_videos', {
      method: 'POST',
      body: JSON.stringify(video),
    });
    return rows[0] ? this.normalizeVideo(rows[0]) : video;
  }

  async updateVideo(id: string, patch: Partial<VideoItem>): Promise<VideoItem | null> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `fansub_videos?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ ...patch, updatedAt: new Date().toISOString() }),
      }
    );
    return rows[0] ? this.normalizeVideo(rows[0]) : null;
  }

  async deleteVideo(id: string): Promise<boolean> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `fansub_videos?id=eq.${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    return Array.isArray(rows) && rows.length > 0;
  }

  async reorderVideos(orderedIds: string[]): Promise<VideoItem[]> {
    await Promise.all(
      orderedIds.map((id, idx) =>
        this.updateVideo(id, { displayOrder: idx + 1 })
      )
    );
    return this.listAllVideos();
  }

  async listCategories(): Promise<CategoryItem[]> {
    try {
      const rows = await this.request<Array<Record<string, unknown>>>('fansub_categories?select=*');
      const normalized = rows
        .map((r, idx) => this.normalizeCategory(r, idx))
        .sort((a, b) => a.displayOrder - b.displayOrder);
      return normalized.length > 0 ? normalized : DEFAULT_CATEGORIES;
    } catch (err) {
      if (this.isMissingTableError(err)) return DEFAULT_CATEGORIES;
      throw err;
    }
  }

  async saveCategories(categories: CategoryItem[]): Promise<CategoryItem[]> {
    await this.request('fansub_categories?id=neq.__none__', { method: 'DELETE' });
    if (categories.length === 0) return [];
    const rows = await this.request<Array<Record<string, unknown>>>('fansub_categories', {
      method: 'POST',
      body: JSON.stringify(categories),
    });
    return rows.map((r, idx) => this.normalizeCategory(r, idx));
  }

  async getSiteSettings(): Promise<SiteSettings> {
    try {
      const rows = await this.request<Array<{ key: string; value: SiteSettings }>>(
        'fansub_config?select=*&key=eq.site_settings&limit=1'
      );
      return rows[0]?.value ?? DEFAULT_SITE_SETTINGS;
    } catch (err) {
      if (this.isMissingTableError(err)) return DEFAULT_SITE_SETTINGS;
      throw err;
    }
  }

  async saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
    await this.request('fansub_config?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ key: 'site_settings', value: settings }),
    });
    return settings;
  }

  async getAdminAuthRecord(): Promise<AdminAuthRecord | null> {
    try {
      const rows = await this.request<Array<{ key: string; value: AdminAuthRecord }>>(
        'fansub_config?select=*&key=eq.admin_auth&limit=1'
      );
      return rows[0]?.value ?? null;
    } catch (err) {
      if (this.isMissingTableError(err)) return null;
      throw err;
    }
  }

  async saveAdminAuthRecord(record: AdminAuthRecord): Promise<void> {
    await this.request('fansub_config?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ key: 'admin_auth', value: record }),
    });
  }
}
