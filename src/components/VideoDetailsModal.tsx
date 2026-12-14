import React, { useEffect, useState } from 'react';
import { Play, X } from 'lucide-react';
import { getCopy } from '../i18n/translations';
import { contentService } from '../services/contentService';
import { UiLanguage, VideoItem, WatchProgressRecord } from '../types/fansub';
import { formatTimecode } from '../utils/subtitleUtils';

interface VideoDetailsModalProps {
  video: VideoItem | null;
  allVideos: VideoItem[];
  uiLang: UiLanguage;
  watchProgressMap: Record<string, WatchProgressRecord>;
  onClose: () => void;
  onPlay: (video: VideoItem) => void;
  onSelectRelated: (video: VideoItem) => void;
}

export const VideoDetailsModal: React.FC<VideoDetailsModalProps> = ({
  video,
  allVideos,
  uiLang,
  watchProgressMap,
  onClose,
  onPlay,
  onSelectRelated,
}) => {
  const [imgError, setImgError] = useState(false);
  const copy = getCopy(uiLang);

  useEffect(() => {
    setImgError(false);
    if (video) {
      contentService.prefetchVideoSubtitles(video, uiLang);
    }
  }, [video, uiLang]);

  useEffect(() => {
    if (!video) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [video, onClose]);

  if (!video) return null;

  const title = uiLang === 'th' && video.titleTh ? video.titleTh : video.title;
  const description = uiLang === 'th' && video.descriptionTh ? video.descriptionTh : video.description;
  const subtitleText = video.subtitles.map((s) => s.label).join(' · ') || 'ENG SUB';
  const progress = watchProgressMap[video.id];

  const related = allVideos
    .filter((v) => v.id !== video.id)
    .sort((a, b) => {
      const aMatch = a.category === video.category ? 1 : 0;
      const bMatch = b.category === video.category ? 1 : 0;
      return bMatch - aMatch;
    })
    .slice(0, 4);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-none bg-[#080808]/85 backdrop-blur-sm p-3 sm:p-6 md:p-8"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-modal-title"
    >
      <div
        className="relative w-full max-w-4xl max-h-[92vh] bg-[#181818] border border-white/10 rounded-md overflow-y-auto overscroll-contain no-scrollbar shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 w-9 h-9 rounded-full bg-[#080808]/80 hover:bg-[#8B5CF6] text-white flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Cinematic Cover Preview */}
        <div className="relative min-h-[260px] sm:min-h-0 sm:aspect-video w-full bg-[#080808] overflow-hidden flex items-end">
          {!imgError ? (
            <img
              src={video.heroBannerUrl || video.thumbnailUrl}
              alt={title}
              onError={() => setImgError(true)}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#232328] to-[#080808]" />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#181818] via-[#181818]/45 to-transparent"
          />

          <div className="relative z-10 w-full px-4 sm:px-8 pt-14 pb-4 sm:pb-7 flex flex-col gap-2.5 sm:gap-3">
            {video.isFansubOriginal && (
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] tracking-[0.16em] font-semibold text-white/90">
                <span className="inline-block w-1.5 h-3 bg-[#8B5CF6]" aria-hidden="true" />
                <span>{copy.fansubOriginal}</span>
              </div>
            )}

            <h2
              id="video-modal-title"
              className="text-lg sm:text-3xl font-bold text-white leading-tight max-w-2xl"
            >
              {title}
            </h2>

            <div className="flex flex-wrap items-center gap-3 pt-0.5 sm:pt-1">
              <button
                type="button"
                onClick={() => onPlay(video)}
                className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 bg-white hover:bg-white/90 text-[#080808] font-semibold text-xs sm:text-sm rounded transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-[#080808]" />
                <span>
                  {progress
                    ? `${copy.resume} (${formatTimecode(progress.currentTime)})`
                    : copy.watchNow}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Details & Credits */}
        <div className="p-4 sm:p-8 space-y-6 sm:space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-8">
            <div className="md:col-span-2 space-y-3 sm:space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#B3B3B3]">
                {video.isNew && (
                  <>
                    <span className="text-[#8B5CF6] font-semibold">{copy.newLabel}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="font-mono-tabular text-white">{video.releaseDate}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{video.durationLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{subtitleText}</span>
              </div>

              <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                {description}
              </p>

              {/* Prominent Translation Credit Banner */}
              <div className="pt-2 border-t border-white/10">
                <p className="text-xs sm:text-sm font-semibold text-white">
                  {copy.translatedByBanner}
                </p>
              </div>
            </div>

            {/* Metadata Column */}
            <div className="space-y-2.5 sm:space-y-3 text-xs sm:text-sm">
              <div>
                <span className="text-[#B3B3B3]">{copy.category}: </span>
                <span className="text-white">{video.categories.join(', ') || video.category}</span>
              </div>
              <div>
                <span className="text-[#B3B3B3]">{copy.subtitles}: </span>
                <span className="text-white">{subtitleText}</span>
              </div>
              <div>
                <span className="text-[#B3B3B3]">{copy.originalCredit}: </span>
                <span className="text-white">{video.originalCredit}</span>
              </div>
              <div>
                <span className="text-[#B3B3B3]">{copy.translatorCreditLabel}: </span>
                <span className="text-white">{video.translatorCredit}</span>
              </div>
            </div>
          </div>

          {/* Related Videos */}
          {related.length > 0 && (
            <div className="pt-5 sm:pt-6 border-t border-white/10 space-y-3 sm:space-y-4">
              <h3 className="text-base sm:text-lg font-semibold text-white">
                {copy.relatedVideos}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {related.map((item) => {
                  const relTitle = uiLang === 'th' && item.titleTh ? item.titleTh : item.title;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectRelated(item)}
                      className="group flex items-start gap-3 sm:gap-3.5 bg-[#1C1C1C] hover:bg-[#242428] rounded p-2.5 text-left transition-colors"
                    >
                      <div className="relative w-28 sm:w-32 aspect-video shrink-0 rounded-xs overflow-hidden bg-[#080808]">
                        <img
                          src={item.thumbnailUrl}
                          alt={relTitle}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[10px] font-mono-tabular bg-[#080808]/80 text-white rounded-xs">
                          {item.durationLabel}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium text-white group-hover:text-[#8B5CF6] transition-colors line-clamp-2">
                          {relTitle}
                        </p>
                        <p className="text-xs text-[#B3B3B3] truncate">
                          {item.subtitles.map((s) => s.label).join(' · ')}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
