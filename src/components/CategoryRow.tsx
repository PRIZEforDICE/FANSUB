import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { UiLanguage, VideoItem, WatchProgressRecord } from '../types/fansub';
import { VideoCard } from './VideoCard';

interface CategoryRowProps {
  id?: string;
  title: string;
  videos: VideoItem[];
  uiLang: UiLanguage;
  watchProgressMap: Record<string, WatchProgressRecord>;
  onPlay: (video: VideoItem) => void;
  onMoreInfo: (video: VideoItem) => void;
}

export const CategoryRow: React.FC<CategoryRowProps> = ({
  id,
  title,
  videos,
  uiLang,
  watchProgressMap,
  onPlay,
  onMoreInfo,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (videos.length === 0) return null;

  const scrollRow = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(300, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section id={id} className="relative group/row py-4 sm:py-5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
          {title}
        </h2>
        <span className="text-xs font-mono-tabular text-[#B3B3B3]">
          {videos.length}
        </span>
      </div>

      <div className="relative max-w-[1440px] mx-auto">
        {/* Left Arrow */}
        <button
          type="button"
          onClick={() => scrollRow('left')}
          aria-label={`Scroll ${title} left`}
          className="hidden md:flex items-center justify-center absolute left-2 top-0 bottom-8 z-30 w-10 bg-[#080808]/75 hover:bg-[#080808]/95 text-white opacity-0 group-hover/row:opacity-100 focus:opacity-100 transition-opacity duration-150 rounded"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        {/* Horizontal Carousel */}
        <div
          ref={scrollerRef}
          className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 py-2 scroll-smooth snap-x snap-mandatory scroll-pl-4 sm:scroll-pl-8"
        >
          {videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              uiLang={uiLang}
              progress={watchProgressMap[video.id]}
              onPlay={onPlay}
              onMoreInfo={onMoreInfo}
              variant="carousel"
            />
          ))}
        </div>

        {/* Right Arrow */}
        <button
          type="button"
          onClick={() => scrollRow('right')}
          aria-label={`Scroll ${title} right`}
          className="hidden md:flex items-center justify-center absolute right-2 top-0 bottom-8 z-30 w-10 bg-[#080808]/75 hover:bg-[#080808]/95 text-white opacity-0 group-hover/row:opacity-100 focus:opacity-100 transition-opacity duration-150 rounded"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    </section>
  );
};
