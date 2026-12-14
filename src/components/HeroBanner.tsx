import React, { useEffect, useState } from 'react';
import { Info, Play } from 'lucide-react';
import { getCopy } from '../i18n/translations';
import { contentService } from '../services/contentService';
import { UiLanguage, VideoItem, WatchProgressRecord } from '../types/fansub';
import { formatTimecode } from '../utils/subtitleUtils';

interface HeroBannerProps {
  heroVideos: VideoItem[];
  uiLang: UiLanguage;
  watchProgressMap: Record<string, WatchProgressRecord>;
  onPlay: (video: VideoItem) => void;
  onMoreInfo: (video: VideoItem) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  heroVideos,
  uiLang,
  watchProgressMap,
  onPlay,
  onMoreInfo,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [imgError, setImgError] = useState(false);
  const copy = getCopy(uiLang);

  useEffect(() => {
    setActiveIndex(0);
  }, [heroVideos.length]);

  useEffect(() => {
    setImgError(false);
  }, [activeIndex, heroVideos]);

  useEffect(() => {
    if (heroVideos.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % heroVideos.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [heroVideos.length]);

  const video = heroVideos[activeIndex] ?? heroVideos[0];
  if (!video) return null;

  const title = uiLang === 'th' && video.titleTh ? video.titleTh : video.title;
  const description = uiLang === 'th' && video.descriptionTh ? video.descriptionTh : video.description;
  const bannerSrc = video.heroBannerUrl || video.thumbnailUrl;
  const subLabels = video.subtitles.map((s) => s.label).join(' / ') || 'SUB';
  const savedProgress = watchProgressMap[video.id];

  return (
    <section className="relative w-full min-h-[64vh] sm:min-h-[76vh] lg:min-h-[86vh] flex items-end overflow-hidden bg-[#080808]">
      {/* Cinematic Backdrop Cover */}
      <div className="absolute inset-0">
        {!imgError ? (
          <img
            src={bannerSrc}
            alt={title}
            fetchPriority="high"
            decoding="async"
            onError={() => setImgError(true)}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center transition-opacity duration-500"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#1C1C1C] via-[#141414] to-[#080808]" />
        )}

        {/* Left & Bottom Cinematic Scrims */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/45 to-[#080808]/40"
        />
      </div>

      {/* Hero Content */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 pb-12 sm:pb-24 pt-24 sm:pt-28">
        <div className="max-w-2xl space-y-3 sm:space-y-5">
          {video.isFansubOriginal && (
            <div className="flex items-center gap-2 text-[11px] sm:text-xs tracking-[0.18em] font-semibold text-white/90">
              <span className="inline-block w-1.5 h-3.5 bg-[#8B5CF6]" aria-hidden="true" />
              <span>{copy.fansubOriginal}</span>
            </div>
          )}

          <h1
            className="text-2xl sm:text-5xl lg:text-[3.5rem] font-bold text-white leading-[1.1] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            {title}
          </h1>

          {/* Unboxed Metadata Row */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#B3B3B3] font-medium">
            <span className="font-mono-tabular text-white">{video.releaseYear}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{video.durationLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="text-white/90">{subLabels}</span>
            <span aria-hidden="true">·</span>
            <span>{video.category}</span>
          </div>

          <p className="text-sm sm:text-base text-[#B3B3B3] leading-relaxed line-clamp-3 max-w-xl">
            {description}
          </p>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1 sm:pt-2">
            <button
              type="button"
              onMouseEnter={() => contentService.prefetchVideoSubtitles(video, uiLang)}
              onClick={() => onPlay(video)}
              className="inline-flex items-center gap-2 px-4 py-2.5 sm:px-6 sm:py-3 bg-white hover:bg-white/90 text-[#080808] font-semibold text-sm sm:text-base rounded transition-transform duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-[#080808]" />
              <span>
                {savedProgress
                  ? `${copy.resume} (${formatTimecode(savedProgress.currentTime)})`
                  : copy.play}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onMoreInfo(video)}
              className="inline-flex items-center gap-2 px-4 py-2.5 sm:px-6 sm:py-3 bg-[#6D6D6E]/60 hover:bg-[#6D6D6E]/80 text-white backdrop-blur-sm font-semibold text-sm sm:text-base rounded transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              <Info className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>{copy.moreInfo}</span>
            </button>
          </div>
        </div>

        {/* Hero Slide Indicator if multiple hero videos */}
        {heroVideos.length > 1 && (
          <div className="mt-8 flex items-center gap-2" role="tablist" aria-label="Featured Hero Switcher">
            {heroVideos.map((hv, idx) => (
              <button
                key={hv.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Show featured video: ${hv.title}`}
                onClick={() => setActiveIndex(idx)}
                className={`h-1 rounded-sm transition-all duration-200 ${
                  idx === activeIndex ? 'w-8 bg-[#8B5CF6]' : 'w-4 bg-white/30 hover:bg-white/55'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
