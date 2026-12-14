export type VideoSourceType = 'mp4' | 'hls' | 'embed';
export type VideoStatus = 'draft' | 'published';
export type UiLanguage = 'en' | 'th';

export interface SubtitleTrack {
  id: string;
  lang: string;
  label: string;
  format: 'vtt' | 'srt';
  url?: string;
  content?: string;
}

export interface CategoryItem {
  id: string;
  slug: string;
  name: string;
  nameTh: string;
  displayOrder: number;
}

export interface VideoItem {
  id: string;
  title: string;
  titleTh?: string;
  description: string;
  descriptionTh?: string;
  thumbnailUrl: string;
  heroBannerUrl?: string;
  videoUrl: string;
  sourceType: VideoSourceType;
  releaseYear: number;
  releaseDate: string;
  durationLabel: string;
  durationSeconds: number;
  category: string;
  categories: string[];
  subtitles: SubtitleTrack[];
  originalCredit: string;
  translatorCredit: string;
  isFansubOriginal: boolean;
  isHero: boolean;
  isFeatured: boolean;
  isNew: boolean;
  status: VideoStatus;
  publishAt: string;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SiteSettings {
  prizeForDiceUrl: string;
  contactEmail: string;
  platformTagline: string;
}

export interface LibraryPayload {
  videos: VideoItem[];
  categories: CategoryItem[];
  settings: SiteSettings;
}

export interface WatchProgressRecord {
  videoId: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface AdminAuthStatus {
  needsSetup: boolean;
  envManaged: boolean;
  authenticated: boolean;
  backendProvider: 'local-json' | 'supabase';
  fallbackReason?: string;
}
