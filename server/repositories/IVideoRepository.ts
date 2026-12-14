import type { CategoryItem, SiteSettings, VideoItem } from '../../src/types/fansub.ts';

export interface AdminAuthRecord {
  passwordHash: string;
  salt: string;
  updatedAt: string;
}

export interface IVideoRepository {
  readonly providerName: 'local-json' | 'supabase';
  listAllVideos(): Promise<VideoItem[]>;
  listPublishedVideos(nowIso?: string): Promise<VideoItem[]>;
  getVideoById(id: string): Promise<VideoItem | null>;
  createVideo(video: VideoItem): Promise<VideoItem>;
  updateVideo(id: string, patch: Partial<VideoItem>): Promise<VideoItem | null>;
  deleteVideo(id: string): Promise<boolean>;
  reorderVideos(orderedIds: string[]): Promise<VideoItem[]>;
  listCategories(): Promise<CategoryItem[]>;
  saveCategories(categories: CategoryItem[]): Promise<CategoryItem[]>;
  getSiteSettings(): Promise<SiteSettings>;
  saveSiteSettings(settings: SiteSettings): Promise<SiteSettings>;
  getAdminAuthRecord(): Promise<AdminAuthRecord | null>;
  saveAdminAuthRecord(record: AdminAuthRecord): Promise<void>;
}
