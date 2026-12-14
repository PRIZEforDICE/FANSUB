import type { CategoryItem, SiteSettings, SubtitleTrack, VideoItem, VideoSourceType, VideoStatus } from '../src/types/fansub.ts';
import { isSafeMediaUrl } from '../src/utils/subtitleUtils.ts';

function asCleanString(value: unknown, maxLen = 5000): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function slugifyId(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 7);
  return base ? `${base}-${suffix}` : `video-${suffix}`;
}

export function validateVideoPayload(
  raw: Record<string, unknown>,
  existing?: VideoItem
): { valid: true; value: VideoItem } | { valid: false; error: string } {
  const title = asCleanString(raw.title ?? existing?.title, 200);
  if (!title) return { valid: false, error: 'Title is required.' };

  const thumbnailUrl = asCleanString(raw.thumbnailUrl ?? existing?.thumbnailUrl, 1000);
  if (!isSafeMediaUrl(thumbnailUrl)) {
    return { valid: false, error: 'A valid http(s) or relative cover image URL is required.' };
  }

  const heroBannerRaw = asCleanString(raw.heroBannerUrl ?? existing?.heroBannerUrl ?? '', 1000);
  if (heroBannerRaw && !isSafeMediaUrl(heroBannerRaw)) {
    return { valid: false, error: 'Hero banner URL must use http(s) or a relative path.' };
  }

  const videoUrl = asCleanString(raw.videoUrl ?? existing?.videoUrl, 1200);
  if (!isSafeMediaUrl(videoUrl)) {
    return { valid: false, error: 'A valid http(s) or relative video URL is required.' };
  }

  const sourceTypeRaw = asCleanString(raw.sourceType ?? existing?.sourceType ?? 'mp4', 16);
  const sourceType: VideoSourceType =
    sourceTypeRaw === 'hls' || sourceTypeRaw === 'embed' ? sourceTypeRaw : 'mp4';

  const statusRaw = asCleanString(raw.status ?? existing?.status ?? 'draft', 16);
  const status: VideoStatus = statusRaw === 'published' ? 'published' : 'draft';

  const category = asCleanString(raw.category ?? existing?.category ?? 'DICE Content', 80) || 'DICE Content';
  const rawCats = Array.isArray(raw.categories)
    ? raw.categories.map((c) => asCleanString(c, 80)).filter(Boolean)
    : existing?.categories ?? [category];
  const categories = Array.from(new Set([category, ...rawCats]));

  const releaseDate =
    asCleanString(raw.releaseDate ?? existing?.releaseDate, 32) ||
    new Date().toISOString().slice(0, 10);
  const parsedYear = Number(raw.releaseYear ?? existing?.releaseYear ?? releaseDate.slice(0, 4));
  const releaseYear = Number.isFinite(parsedYear) && parsedYear >= 2000 ? Math.floor(parsedYear) : new Date().getFullYear();

  const durationLabel = asCleanString(raw.durationLabel ?? existing?.durationLabel ?? '05:00', 20) || '05:00';
  const durationSecondsRaw = Number(raw.durationSeconds ?? existing?.durationSeconds ?? 300);
  const durationSeconds = Number.isFinite(durationSecondsRaw) && durationSecondsRaw >= 0 ? Math.floor(durationSecondsRaw) : 300;

  const rawSubs = Array.isArray(raw.subtitles) ? raw.subtitles : existing?.subtitles ?? [];
  const subtitles: SubtitleTrack[] = [];
  for (let i = 0; i < rawSubs.length; i++) {
    const item = rawSubs[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const lang = asCleanString(item.lang, 16) || 'en';
    const label = asCleanString(item.label, 40) || `${lang.toUpperCase()} SUB`;
    const format = item.format === 'srt' ? 'srt' : 'vtt';
    const url = asCleanString(item.url, 1000);
    const content = typeof item.content === 'string' ? item.content.slice(0, 200000) : '';
    if (url && !isSafeMediaUrl(url)) {
      return { valid: false, error: `Subtitle URL for ${label} must use http(s) or a relative path.` };
    }
    if (!url && !content.trim()) continue;
    subtitles.push({
      id: asCleanString(item.id, 60) || `sub-${lang}-${i + 1}`,
      lang,
      label,
      format,
      ...(url ? { url } : {}),
      ...(content ? { content } : {}),
    });
  }

  const publishAtRaw = asCleanString(raw.publishAt ?? existing?.publishAt, 64);
  const publishAt = publishAtRaw && !Number.isNaN(Date.parse(publishAtRaw))
    ? new Date(publishAtRaw).toISOString()
    : new Date().toISOString();

  const displayOrderRaw = Number(raw.displayOrder ?? existing?.displayOrder ?? 99);
  const displayOrder = Number.isFinite(displayOrderRaw) ? Math.floor(displayOrderRaw) : 99;

  const now = new Date().toISOString();
  const id = existing?.id ?? slugifyId(title);

  return {
    valid: true,
    value: {
      id,
      title,
      titleTh: asCleanString(raw.titleTh ?? existing?.titleTh ?? '', 200) || undefined,
      description: asCleanString(raw.description ?? existing?.description ?? '', 3000),
      descriptionTh: asCleanString(raw.descriptionTh ?? existing?.descriptionTh ?? '', 3000) || undefined,
      thumbnailUrl,
      heroBannerUrl: heroBannerRaw || undefined,
      videoUrl,
      sourceType,
      releaseYear,
      releaseDate,
      durationLabel,
      durationSeconds,
      category,
      categories,
      subtitles,
      originalCredit: asCleanString(raw.originalCredit ?? existing?.originalCredit ?? 'DICE Official', 200),
      translatorCredit:
        asCleanString(raw.translatorCredit ?? existing?.translatorCredit ?? '', 200) ||
        'Translated & Subtitled by PRIZE FOR DICE',
      isFansubOriginal: asBoolean(raw.isFansubOriginal, existing?.isFansubOriginal ?? true),
      isHero: asBoolean(raw.isHero, existing?.isHero ?? false),
      isFeatured: asBoolean(raw.isFeatured, existing?.isFeatured ?? false),
      isNew: asBoolean(raw.isNew, existing?.isNew ?? true),
      status,
      publishAt,
      displayOrder,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    },
  };
}

export function validateCategoriesPayload(raw: unknown): CategoryItem[] | null {
  if (!Array.isArray(raw)) return null;
  const result: CategoryItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const name = asCleanString(item.name, 80);
    if (!name) continue;
    const nameTh = asCleanString(item.nameTh, 80) || name;
    const slug =
      asCleanString(item.slug, 80) ||
      name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const id = asCleanString(item.id, 80) || `cat-${slug}`;
    result.push({
      id,
      slug,
      name,
      nameTh,
      displayOrder: Number.isFinite(Number(item.displayOrder)) ? Number(item.displayOrder) : i + 1,
    });
  }
  return result;
}

export function validateSettingsPayload(raw: unknown, current: SiteSettings): SiteSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const prizeForDiceUrl = asCleanString(obj.prizeForDiceUrl ?? current.prizeForDiceUrl, 500);
  if (!isSafeMediaUrl(prizeForDiceUrl)) return null;
  return {
    prizeForDiceUrl,
    contactEmail: asCleanString(obj.contactEmail ?? current.contactEmail, 160) || current.contactEmail,
    platformTagline: asCleanString(obj.platformTagline ?? current.platformTagline, 240) || current.platformTagline,
  };
}
