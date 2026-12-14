import React from 'react';
import { Film, SearchX } from 'lucide-react';
import { getCopy } from '../i18n/translations';
import { CategoryItem, UiLanguage, VideoItem, WatchProgressRecord } from '../types/fansub';
import { VideoCard } from './VideoCard';

interface SearchGridViewProps {
  heading: string;
  videos: VideoItem[];
  categories: CategoryItem[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  searchQuery: string;
  onClearSearch: () => void;
  uiLang: UiLanguage;
  watchProgressMap: Record<string, WatchProgressRecord>;
  onPlay: (video: VideoItem) => void;
  onMoreInfo: (video: VideoItem) => void;
}

export const SearchGridView: React.FC<SearchGridViewProps> = ({
  heading,
  videos,
  categories,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onClearSearch,
  uiLang,
  watchProgressMap,
  onPlay,
  onMoreInfo,
}) => {
  const copy = getCopy(uiLang);

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 pt-20 sm:pt-24 pb-10 sm:pb-12 min-h-[70vh] space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 border-b border-white/10 pb-4 sm:pb-5">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-3xl font-bold text-white tracking-tight">
            {heading}
          </h1>
          {searchQuery && (
            <p className="text-xs sm:text-sm text-[#B3B3B3]">
              {uiLang === 'th' ? `คำค้นหา: "${searchQuery}"` : `Showing matches for "${searchQuery}"`} ·{' '}
              <span className="font-mono-tabular text-white">{videos.length}</span>
            </p>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="no-scrollbar flex sm:flex-wrap items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0">
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-[#8B5CF6] text-white'
                : 'bg-[#1C1C1C] text-[#B3B3B3] hover:text-white'
            }`}
          >
            {copy.allCategoriesFilter}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.name)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat.name
                  ? 'bg-[#8B5CF6] text-white'
                  : 'bg-[#1C1C1C] text-[#B3B3B3] hover:text-white'
              }`}
            >
              {uiLang === 'th' ? cat.nameTh : cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Results Grid or Empty State */}
      {videos.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
          {videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              uiLang={uiLang}
              progress={watchProgressMap[video.id]}
              onPlay={onPlay}
              onMoreInfo={onMoreInfo}
              variant="grid"
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#1C1C1C] border border-white/10 flex items-center justify-center text-[#B3B3B3]">
            {searchQuery ? <SearchX className="w-6 h-6" /> : <Film className="w-6 h-6" />}
          </div>
          <div className="space-y-1.5 max-w-md">
            <h2 className="text-lg font-semibold text-white">{copy.noResultsTitle}</h2>
            <p className="text-sm text-[#B3B3B3]">{copy.noResultsBody}</p>
          </div>
          {(searchQuery || selectedCategory !== 'all') && (
            <button
              type="button"
              onClick={onClearSearch}
              className="px-5 py-2.5 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-sm font-medium rounded transition-colors"
            >
              {copy.clearSearch}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
