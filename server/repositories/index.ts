import type { CategoryItem, SiteSettings, VideoItem } from '../../src/types/fansub.ts';
import type { AdminAuthRecord, IVideoRepository } from './IVideoRepository.ts';
import { LocalJsonVideoRepository } from './LocalJsonVideoRepository.ts';
import { SupabaseVideoRepository } from './SupabaseVideoRepository.ts';

class ResilientRepository implements IVideoRepository {
  private readonly primary: SupabaseVideoRepository;
  private readonly fallback: LocalJsonVideoRepository;
  private useFallback = false;
  private lastFallbackAt = 0;
  public fallbackReason: string | undefined = undefined;

  constructor(primary: SupabaseVideoRepository, fallback: LocalJsonVideoRepository) {
    this.primary = primary;
    this.fallback = fallback;
  }

  get providerName(): 'local-json' | 'supabase' {
    return this.useFallback ? 'local-json' : 'supabase';
  }

  private shouldFallback(err: unknown): boolean {
    if (!(err instanceof Error)) return false;
    const msg = err.message.toLowerCase();
    return (
      msg.includes('permission denied') ||
      msg.includes('permissions missing') ||
      msg.includes('42501') ||
      msg.includes('pgrst301') ||
      msg.includes('invalid jwt') ||
      msg.includes('supabase rest error (401)') ||
      msg.includes('supabase_url must start') ||
      msg.includes('fetch failed')
    );
  }

  private async withFallback<T>(
    runPrimary: () => Promise<T>,
    runFallback: () => Promise<T>
  ): Promise<T> {
    if (this.useFallback && Date.now() - this.lastFallbackAt < 5000) {
      return runFallback();
    }
    try {
      const result = await runPrimary();
      this.useFallback = false;
      this.fallbackReason = undefined;
      return result;
    } catch (err) {
      if (this.shouldFallback(err)) {
        this.useFallback = true;
        this.lastFallbackAt = Date.now();
        this.fallbackReason =
          err instanceof Error
            ? err.message
            : 'Supabase unavailable; using local JSON store.';
        return runFallback();
      }
      throw err;
    }
  }

  listAllVideos(): Promise<VideoItem[]> {
    return this.withFallback(
      () => this.primary.listAllVideos(),
      () => this.fallback.listAllVideos()
    );
  }

  listPublishedVideos(nowIso?: string): Promise<VideoItem[]> {
    return this.withFallback(
      () => this.primary.listPublishedVideos(nowIso),
      () => this.fallback.listPublishedVideos(nowIso)
    );
  }

  getVideoById(id: string): Promise<VideoItem | null> {
    return this.withFallback(
      () => this.primary.getVideoById(id),
      () => this.fallback.getVideoById(id)
    );
  }

  createVideo(video: VideoItem): Promise<VideoItem> {
    return this.withFallback(
      () => this.primary.createVideo(video),
      () => this.fallback.createVideo(video)
    );
  }

  updateVideo(id: string, patch: Partial<VideoItem>): Promise<VideoItem | null> {
    return this.withFallback(
      () => this.primary.updateVideo(id, patch),
      () => this.fallback.updateVideo(id, patch)
    );
  }

  deleteVideo(id: string): Promise<boolean> {
    return this.withFallback(
      () => this.primary.deleteVideo(id),
      () => this.fallback.deleteVideo(id)
    );
  }

  reorderVideos(orderedIds: string[]): Promise<VideoItem[]> {
    return this.withFallback(
      () => this.primary.reorderVideos(orderedIds),
      () => this.fallback.reorderVideos(orderedIds)
    );
  }

  listCategories(): Promise<CategoryItem[]> {
    return this.withFallback(
      () => this.primary.listCategories(),
      () => this.fallback.listCategories()
    );
  }

  saveCategories(categories: CategoryItem[]): Promise<CategoryItem[]> {
    return this.withFallback(
      () => this.primary.saveCategories(categories),
      () => this.fallback.saveCategories(categories)
    );
  }

  getSiteSettings(): Promise<SiteSettings> {
    return this.withFallback(
      () => this.primary.getSiteSettings(),
      () => this.fallback.getSiteSettings()
    );
  }

  saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
    return this.withFallback(
      () => this.primary.saveSiteSettings(settings),
      () => this.fallback.saveSiteSettings(settings)
    );
  }

  getAdminAuthRecord(): Promise<AdminAuthRecord | null> {
    return this.withFallback(
      () => this.primary.getAdminAuthRecord(),
      () => this.fallback.getAdminAuthRecord()
    );
  }

  saveAdminAuthRecord(record: AdminAuthRecord): Promise<void> {
    return this.withFallback(
      () => this.primary.saveAdminAuthRecord(record),
      () => this.fallback.saveAdminAuthRecord(record)
    );
  }
}

let repositoryInstance: IVideoRepository | null = null;
let resilientWrapper: ResilientRepository | null = null;

export function getVideoRepository(): IVideoRepository {
  if (repositoryInstance) {
    return repositoryInstance;
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const localRepo = new LocalJsonVideoRepository();

  if (supabaseUrl && supabaseKey) {
    resilientWrapper = new ResilientRepository(
      new SupabaseVideoRepository(supabaseUrl, supabaseKey),
      localRepo
    );
    repositoryInstance = resilientWrapper;
  } else {
    repositoryInstance = localRepo;
  }

  return repositoryInstance;
}

export function getRepositoryFallbackReason(): string | undefined {
  return resilientWrapper?.fallbackReason;
}
