import fs from 'fs';
import path from 'path';
import type { CategoryItem, SiteSettings, VideoItem } from '../../src/types/fansub.ts';
import type { AdminAuthRecord, IVideoRepository } from './IVideoRepository.ts';
import { DEFAULT_CATEGORIES, DEFAULT_SITE_SETTINGS, INITIAL_SEED_VIDEOS } from './seedData.ts';

interface DatabaseSchema {
  videos: VideoItem[];
  categories: CategoryItem[];
  settings: SiteSettings;
  adminAuth: AdminAuthRecord | null;
}

export class LocalJsonVideoRepository implements IVideoRepository {
  readonly providerName = 'local-json' as const;
  private readonly filePath: string;
  private writeLock: Promise<void> = Promise.resolve();

  constructor(filePath = path.resolve(process.cwd(), 'data', 'fansub-db.json')) {
    this.filePath = filePath;
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      const initial: DatabaseSchema = {
        videos: INITIAL_SEED_VIDEOS,
        categories: DEFAULT_CATEGORIES,
        settings: DEFAULT_SITE_SETTINGS,
        adminAuth: null,
      };
      fs.writeFileSync(this.filePath, JSON.stringify(initial, null, 2), 'utf8');
    }
  }

  private readDb(): DatabaseSchema {
    this.ensureInitialized();
    const raw = fs.readFileSync(this.filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    return {
      videos: Array.isArray(parsed.videos) ? parsed.videos : INITIAL_SEED_VIDEOS,
      categories: Array.isArray(parsed.categories) ? parsed.categories : DEFAULT_CATEGORIES,
      settings: parsed.settings ?? DEFAULT_SITE_SETTINGS,
      adminAuth: parsed.adminAuth ?? null,
    };
  }

  private async writeDb(mutator: (db: DatabaseSchema) => DatabaseSchema): Promise<DatabaseSchema> {
    let result!: DatabaseSchema;
    this.writeLock = this.writeLock.then(() => {
      const current = this.readDb();
      const next = mutator(current);
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
      result = next;
    });
    await this.writeLock;
    return result;
  }

  async listAllVideos(): Promise<VideoItem[]> {
    const db = this.readDb();
    return [...db.videos].sort((a, b) => a.displayOrder - b.displayOrder);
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
    const db = this.readDb();
    return db.videos.find((v) => v.id === id) ?? null;
  }

  async createVideo(video: VideoItem): Promise<VideoItem> {
    await this.writeDb((db) => ({
      ...db,
      videos: [...db.videos, video],
    }));
    return video;
  }

  async updateVideo(id: string, patch: Partial<VideoItem>): Promise<VideoItem | null> {
    let updated: VideoItem | null = null;
    await this.writeDb((db) => {
      const videos = db.videos.map((v) => {
        if (v.id !== id) return v;
        updated = {
          ...v,
          ...patch,
          id: v.id,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      });
      return { ...db, videos };
    });
    return updated;
  }

  async deleteVideo(id: string): Promise<boolean> {
    let deleted = false;
    await this.writeDb((db) => {
      const filtered = db.videos.filter((v) => v.id !== id);
      deleted = filtered.length !== db.videos.length;
      return { ...db, videos: filtered };
    });
    return deleted;
  }

  async reorderVideos(orderedIds: string[]): Promise<VideoItem[]> {
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
    const db = await this.writeDb((current) => {
      let nextFallback = orderedIds.length + 1;
      const videos = current.videos.map((v) => ({
        ...v,
        displayOrder: orderMap.get(v.id) ?? nextFallback++,
      }));
      return { ...current, videos };
    });
    return [...db.videos].sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async listCategories(): Promise<CategoryItem[]> {
    const db = this.readDb();
    return [...db.categories].sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async saveCategories(categories: CategoryItem[]): Promise<CategoryItem[]> {
    const sorted = [...categories].sort((a, b) => a.displayOrder - b.displayOrder);
    await this.writeDb((db) => ({ ...db, categories: sorted }));
    return sorted;
  }

  async getSiteSettings(): Promise<SiteSettings> {
    return this.readDb().settings;
  }

  async saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
    await this.writeDb((db) => ({ ...db, settings }));
    return settings;
  }

  async getAdminAuthRecord(): Promise<AdminAuthRecord | null> {
    return this.readDb().adminAuth;
  }

  async saveAdminAuthRecord(record: AdminAuthRecord): Promise<void> {
    await this.writeDb((db) => ({ ...db, adminAuth: record }));
  }
}
