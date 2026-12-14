/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CategoryRow } from './components/CategoryRow';
import { Footer, FooterTopic } from './components/Footer';
import { HeroBanner } from './components/HeroBanner';
import { InfoDialog } from './components/InfoDialog';
import { LibrarySkeleton } from './components/LibrarySkeleton';
import { Navbar, NavSection } from './components/Navbar';
import { SearchGridView } from './components/SearchGridView';
import { VideoDetailsModal } from './components/VideoDetailsModal';
import { VideoPlayer } from './components/VideoPlayer';
import { getCopy } from './i18n/translations';
import { contentService } from './services/contentService';
import {
  CategoryItem,
  SiteSettings,
  UiLanguage,
  VideoItem,
  WatchProgressRecord,
} from './types/fansub';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

export default function App() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [settings, setSettings] = useState<SiteSettings>({
    prizeForDiceUrl: 'https://prizefordice.com',
    contactEmail: 'fansub@prizefordice.com',
    platformTagline: 'A fan-made subtitle platform by PRIZE FOR DICE.',
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Always default to English on every initial load
  const [uiLang, setUiLang] = useState<UiLanguage>('en');
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');

  const [detailVideo, setDetailVideo] = useState<VideoItem | null>(null);
  const [playingVideo, setPlayingVideo] = useState<VideoItem | null>(null);
  const [footerTopic, setFooterTopic] = useState<FooterTopic | null>(null);
  const [adminOpen, setAdminOpen] = useState<boolean>(
    () => window.location.hash === '#admin' || window.location.pathname === '/admin'
  );
  const [watchProgressMap, setWatchProgressMap] = useState<Record<string, WatchProgressRecord>>(
    () => contentService.getAllWatchProgress()
  );

  const copy = getCopy(uiLang);

  const refreshWatchProgress = useCallback(() => {
    setWatchProgressMap(contentService.getAllWatchProgress());
  }, []);

  const loadLibrary = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await contentService.fetchLibrary();
      setVideos(data.videos);
      setCategories(data.categories);
      setSettings(data.settings);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load FANSUB library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    const onHashChange = () => {
      setAdminOpen(window.location.hash === '#admin' || window.location.pathname === '/admin');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleToggleUiLang = (lang: UiLanguage) => {
    setUiLang(lang);
  };

  const handleSelectSection = (section: NavSection) => {
    setSearchQuery('');
    setActiveSection(section);
    setSelectedCategoryFilter('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitAdmin = () => {
    if (window.location.hash === '#admin') {
      window.history.replaceState(null, '', '/');
    } else if (window.location.pathname === '/admin') {
      window.history.replaceState(null, '', '/');
    }
    setAdminOpen(false);
  };

  const handlePlayVideo = (video: VideoItem) => {
    setDetailVideo(null);
    setPlayingVideo(video);
  };

  const heroVideos = useMemo(() => {
    const heroes = videos.filter((v) => v.isHero);
    if (heroes.length > 0) return heroes;
    return videos.slice(0, 1);
  }, [videos]);

  const featuredVideos = useMemo(
    () => videos.filter((v) => v.isFeatured),
    [videos]
  );

  const recentlyAddedVideos = useMemo(
    () =>
      [...videos].sort(
        (a, b) => Date.parse(b.releaseDate || b.createdAt) - Date.parse(a.releaseDate || a.createdAt)
      ),
    [videos]
  );

  const continueWatchingVideos = useMemo(
    () => videos.filter((v) => Boolean(watchProgressMap[v.id])),
    [videos, watchProgressMap]
  );

  const filteredGridVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return videos.filter((v) => {
      if (
        selectedCategoryFilter !== 'all' &&
        v.category !== selectedCategoryFilter &&
        !v.categories.includes(selectedCategoryFilter)
      ) {
        return false;
      }

      if (!q) return true;

      const haystack = [
        v.title,
        v.titleTh ?? '',
        v.description,
        v.descriptionTh ?? '',
        v.category,
        ...v.categories,
        ...v.subtitles.map((s) => `${s.label} ${s.lang}`),
        v.originalCredit,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [videos, selectedCategoryFilter, searchQuery]);

  if (adminOpen) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#141414]" />}>
        <AdminDashboard
          onExit={handleExitAdmin}
          onLibraryChanged={() => {
            contentService.clearSubtitleCache();
            void loadLibrary();
          }}
        />
      </Suspense>
    );
  }

  const showSearchOrGrid = Boolean(searchQuery.trim()) || activeSection !== 'home';
  const gridHeading = searchQuery.trim() ? copy.searchResultsTitle : copy.navAllVideos;

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col">
      <Navbar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        uiLang={uiLang}
        onToggleUiLang={handleToggleUiLang}
        prizeForDiceUrl={settings.prizeForDiceUrl}
      />

      <main className="flex-1">
        {loading ? (
          <LibrarySkeleton />
        ) : loadError ? (
          <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center space-y-4">
            <p className="text-base text-white font-medium">{loadError}</p>
            <button
              type="button"
              onClick={loadLibrary}
              className="px-5 py-2.5 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-sm font-semibold rounded transition-colors"
            >
              Retry
            </button>
          </div>
        ) : showSearchOrGrid ? (
          <SearchGridView
            heading={gridHeading}
            videos={filteredGridVideos}
            categories={categories}
            selectedCategory={selectedCategoryFilter}
            onSelectCategory={setSelectedCategoryFilter}
            searchQuery={searchQuery}
            onClearSearch={() => {
              setSearchQuery('');
              setSelectedCategoryFilter('all');
            }}
            uiLang={uiLang}
            watchProgressMap={watchProgressMap}
            onPlay={handlePlayVideo}
            onMoreInfo={setDetailVideo}
          />
        ) : videos.length === 0 ? (
          <section className="relative w-full min-h-[78vh] lg:min-h-[84vh] flex items-end overflow-hidden bg-[#080808]">
            <div className="absolute inset-0">
              <img
                src="/src/assets/images/hero_dice_concert_showcase_1797256121049.jpg"
                alt="PRIZE FOR DICE | FANSUB"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center opacity-50"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/75 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/40 to-[#080808]/50"
              />
            </div>

            <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 pb-20 pt-28">
              <div className="max-w-2xl space-y-4">
                <div className="flex items-center gap-2.5 text-xs tracking-[0.18em] font-semibold text-white/90">
                  <span className="inline-block w-1.5 h-3.5 bg-[#8B5CF6]" aria-hidden="true" />
                  <span>{copy.fansubOriginal}</span>
                </div>
                <h1 className="text-3xl sm:text-5xl font-bold text-white leading-[1.1] tracking-tight">
                  PRIZE FOR DICE | FANSUB
                </h1>
                <p className="text-sm sm:text-base text-[#B3B3B3] leading-relaxed max-w-xl">
                  {uiLang === 'th'
                    ? 'ยังไม่มีวิดีโอเผยแพร่ในขณะนี้ ผลงานแปลและคำบรรยายใหม่จะแสดงที่นี่เร็วๆ นี้'
                    : 'No videos published yet. Curated DICE subtitled releases will appear here soon.'}
                </p>
              </div>
            </div>
          </section>
        ) : (
          <>
            <HeroBanner
              heroVideos={heroVideos}
              uiLang={uiLang}
              watchProgressMap={watchProgressMap}
              onPlay={handlePlayVideo}
              onMoreInfo={setDetailVideo}
            />

            <div className="-mt-8 relative z-20 space-y-2 pb-4">
              {continueWatchingVideos.length > 0 && (
                <CategoryRow
                  title={copy.continueWatchingRow}
                  videos={continueWatchingVideos}
                  uiLang={uiLang}
                  watchProgressMap={watchProgressMap}
                  onPlay={handlePlayVideo}
                  onMoreInfo={setDetailVideo}
                />
              )}

              <CategoryRow
                title={copy.featuredRow}
                videos={featuredVideos}
                uiLang={uiLang}
                watchProgressMap={watchProgressMap}
                onPlay={handlePlayVideo}
                onMoreInfo={setDetailVideo}
              />

              <CategoryRow
                title={copy.recentlyAddedRow}
                videos={recentlyAddedVideos}
                uiLang={uiLang}
                watchProgressMap={watchProgressMap}
                onPlay={handlePlayVideo}
                onMoreInfo={setDetailVideo}
              />

              {categories.map((cat) => {
                const catVideos = videos.filter(
                  (v) => v.category === cat.name || v.categories.includes(cat.name)
                );
                return (
                  <CategoryRow
                    key={cat.id}
                    id={`cat-${cat.slug}`}
                    title={uiLang === 'th' ? cat.nameTh : cat.name}
                    videos={catVideos}
                    uiLang={uiLang}
                    watchProgressMap={watchProgressMap}
                    onPlay={handlePlayVideo}
                    onMoreInfo={setDetailVideo}
                  />
                );
              })}

              <CategoryRow
                title={copy.allVideosRow}
                videos={videos}
                uiLang={uiLang}
                watchProgressMap={watchProgressMap}
                onPlay={handlePlayVideo}
                onMoreInfo={setDetailVideo}
              />
            </div>
          </>
        )}
      </main>

      <Footer
        uiLang={uiLang}
        settings={settings}
        onOpenTopic={setFooterTopic}
      />

      {/* Video Details Cinematic Modal */}
      <VideoDetailsModal
        video={detailVideo}
        allVideos={videos}
        uiLang={uiLang}
        watchProgressMap={watchProgressMap}
        onClose={() => setDetailVideo(null)}
        onPlay={handlePlayVideo}
        onSelectRelated={setDetailVideo}
      />

      {/* Footer Info Modal */}
      <InfoDialog
        topic={footerTopic}
        uiLang={uiLang}
        settings={settings}
        onClose={() => setFooterTopic(null)}
      />

      {/* Fullscreen Cinematic Video Player */}
      {playingVideo && (
        <VideoPlayer
          video={playingVideo}
          uiLang={uiLang}
          onBack={() => {
            setPlayingVideo(null);
            refreshWatchProgress();
          }}
          onProgressUpdated={refreshWatchProgress}
        />
      )}
    </div>
  );
}
