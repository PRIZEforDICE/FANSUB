import Hls from 'hls.js';
import {
  ArrowLeft,
  Captions,
  Gauge,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Scan,
  Settings,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCopy } from '../i18n/translations';
import { contentService } from '../services/contentService';
import { SubtitleTrack, UiLanguage, VideoItem } from '../types/fansub';
import {
  extractYouTubeVideoId,
  formatTimecode,
  parseSubtitleCues,
  resolveEmbedUrl,
  SubtitleCue,
} from '../utils/subtitleUtils';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getPlayerState: () => number;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setPlaybackRate: (rate: number) => void;
  setSize?: (width: number, height: number) => YTPlayerInstance;
  getAvailableQualityLevels?: () => string[];
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  unloadModule?: (moduleName: string) => void;
  setOption?: (module: string, option: string, value: unknown) => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onApiChange?: (event: { target: YTPlayerInstance }) => void;
        onPlaybackQualityChange?: (event: { data: string; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
    __fansubYtApiPromise?: Promise<YTNamespace>;
  }
}

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (window.__fansubYtApiPromise) {
    return window.__fansubYtApiPromise;
  }

  window.__fansubYtApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingCb = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      window.__fansubYtApiPromise = undefined;
      reject(new Error('YouTube IFrame API load timeout'));
    }, 8000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof existingCb === 'function') {
        try {
          existingCb();
        } catch {
          // Ignore callback error
        }
      }
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        window.__fansubYtApiPromise = undefined;
        reject(new Error('YouTube IFrame API unavailable'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        window.__fansubYtApiPromise = undefined;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });

  return window.__fansubYtApiPromise;
}

interface VideoPlayerProps {
  video: VideoItem;
  uiLang: UiLanguage;
  onBack: () => void;
  onProgressUpdated: () => void;
}

type SubtitleSizeKey = 'sm' | 'md' | 'lg' | 'xl';
type SubtitleBgPreset = 'none' | 'dark' | 'solid' | 'purple';

interface SubtitleStyleConfig {
  fontSize: SubtitleSizeKey;
  textOpacity: number;
  bgPreset: SubtitleBgPreset;
  bgOpacity: number;
}

const SUBTITLE_STYLE_STORAGE_KEY = 'fansub_subtitle_style_v1';

const DEFAULT_SUBTITLE_STYLE: SubtitleStyleConfig = {
  fontSize: 'md',
  textOpacity: 1,
  bgPreset: 'dark',
  bgOpacity: 0.78,
};

function loadSavedSubtitleStyle(): SubtitleStyleConfig {
  try {
    const raw = localStorage.getItem(SUBTITLE_STYLE_STORAGE_KEY);
    if (!raw) return DEFAULT_SUBTITLE_STYLE;
    const parsed = JSON.parse(raw) as Partial<SubtitleStyleConfig>;
    return {
      fontSize:
        parsed.fontSize === 'sm' ||
        parsed.fontSize === 'md' ||
        parsed.fontSize === 'lg' ||
        parsed.fontSize === 'xl'
          ? parsed.fontSize
          : DEFAULT_SUBTITLE_STYLE.fontSize,
      textOpacity:
        typeof parsed.textOpacity === 'number'
          ? Math.min(1, Math.max(0.4, parsed.textOpacity))
          : DEFAULT_SUBTITLE_STYLE.textOpacity,
      bgPreset:
        parsed.bgPreset === 'none' ||
        parsed.bgPreset === 'dark' ||
        parsed.bgPreset === 'solid' ||
        parsed.bgPreset === 'purple'
          ? parsed.bgPreset
          : DEFAULT_SUBTITLE_STYLE.bgPreset,
      bgOpacity:
        typeof parsed.bgOpacity === 'number'
          ? Math.min(1, Math.max(0, parsed.bgOpacity))
          : DEFAULT_SUBTITLE_STYLE.bgOpacity,
    };
  } catch {
    return DEFAULT_SUBTITLE_STYLE;
  }
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface QualityOption {
  id: string;
  label: string;
  shortLabel: string;
  hlsLevel?: number;
  ytQuality?: string;
}

const YT_QUALITY_META: Record<
  string,
  { label: string; shortLabel: string; order: number; width: number; height: number }
> = {
  highres: { label: '2160p+ (4K+)', shortLabel: '4K+', order: 90, width: 3840, height: 2160 },
  hd2160: { label: '2160p (4K)', shortLabel: '4K', order: 80, width: 3840, height: 2160 },
  hd1440: { label: '1440p (2K)', shortLabel: '1440p', order: 70, width: 2560, height: 1440 },
  hd1080: { label: '1080p (HD)', shortLabel: '1080p', order: 60, width: 1920, height: 1080 },
  hd720: { label: '720p (HD)', shortLabel: '720p', order: 50, width: 1280, height: 720 },
  large: { label: '480p', shortLabel: '480p', order: 40, width: 854, height: 480 },
  medium: { label: '360p', shortLabel: '360p', order: 30, width: 640, height: 360 },
  small: { label: '240p', shortLabel: '240p', order: 20, width: 426, height: 240 },
  tiny: { label: '144p', shortLabel: '144p', order: 10, width: 256, height: 144 },
};

function formatResolutionMeta(height: number, bitrate = 0): { label: string; shortLabel: string } {
  if (height >= 2160) {
    return { label: `${height}p (4K)`, shortLabel: '4K' };
  }
  if (height >= 1440) {
    return { label: `${height}p (2K)`, shortLabel: `${height}p` };
  }
  if (height > 0) {
    return { label: `${height}p`, shortLabel: `${height}p` };
  }
  const kbps = `${Math.round(bitrate / 1000)}kbps`;
  return { label: kbps, shortLabel: kbps };
}

interface WebKitVideoElement extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
  webkitSupportsFullscreen?: boolean;
}

function detectIsIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

const FONT_SIZE_CLASSES: Record<SubtitleSizeKey, string> = {
  sm: 'subtitle-size-sm',
  md: 'subtitle-size-md',
  lg: 'subtitle-size-lg',
  xl: 'subtitle-size-xl',
};

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  video,
  uiLang,
  onBack,
  onProgressUpdated,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytMountRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const isSeekingRef = useRef(false);
  const lastPointerTypeRef = useRef<string>('mouse');

  const copy = getCopy(uiLang);
  const title = uiLang === 'th' && video.titleTh ? video.titleTh : video.title;

  const isEmbed = video.sourceType === 'embed';
  const ytVideoId = useMemo(
    () => (isEmbed ? extractYouTubeVideoId(video.videoUrl) : null),
    [isEmbed, video.videoUrl]
  );
  const isYouTube = isEmbed && Boolean(ytVideoId);
  const isGenericEmbed = isEmbed && !ytVideoId;

  const isIos = useMemo(() => detectIsIos(), []);
  const [iosNativeYtMode, setIosNativeYtMode] = useState(false);
  const [isNativeIosVideoFs, setIsNativeIosVideoFs] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [ytApiFallback, setYtApiFallback] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSeconds || 0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRotatedFullscreen, setIsRotatedFullscreen] = useState(false);
  const [fillScreen, setFillScreen] = useState(false);
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
    offsetLeft: number;
    offsetTop: number;
  }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
    offsetLeft: 0,
    offsetTop: 0,
  }));
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [controlsVisible, setControlsVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<
    'subtitles' | 'subtitleStyle' | 'speed' | 'quality' | null
  >(null);
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([]);
  const [activeQualityId, setActiveQualityId] = useState<string>('auto');
  const activeQualityIdRef = useRef<string>('auto');
  const durationRef = useRef(video.durationSeconds || 0);
  const currentTimeRef = useRef(0);
  const volumeRef = useRef(0.9);
  const isMutedRef = useRef(false);
  const playbackRateRef = useRef(1);
  const onProgressUpdatedRef = useRef(onProgressUpdated);
  const activeTrackIdRef = useRef<string>('off');
  const [actualQualityLabel, setActualQualityLabel] = useState<string>('');
  const [resumedBanner, setResumedBanner] = useState<number | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Generic embed fallback timer + fine subtitle sync offset
  const [embedTimerRunning, setEmbedTimerRunning] = useState(false);
  const [subTimeOffset, setSubTimeOffset] = useState(0);

  // Customizable subtitle appearance state (persisted in LocalStorage)
  const [subStyle, setSubStyle] = useState<SubtitleStyleConfig>(() =>
    loadSavedSubtitleStyle()
  );

  useEffect(() => {
    try {
      localStorage.setItem(SUBTITLE_STYLE_STORAGE_KEY, JSON.stringify(subStyle));
    } catch {
      // Ignore storage errors
    }
  }, [subStyle]);

  // Pick initial subtitle matching current UI language, or first available track
  const initialTrackId = useMemo(() => {
    if (video.subtitles.length === 0) return 'off';
    const matching = video.subtitles.find((s) => s.lang === uiLang);
    return matching?.id ?? video.subtitles[0].id;
  }, [video.subtitles, uiLang]);

  const [activeTrackId, setActiveTrackId] = useState<string>(initialTrackId);
  const [parsedCues, setParsedCues] = useState<SubtitleCue[]>([]);

  useEffect(() => {
    setActiveTrackId(initialTrackId);
  }, [video.id, initialTrackId]);

  const pipSupported =
    !isEmbed &&
    typeof document !== 'undefined' &&
    'pictureInPictureEnabled' in document &&
    Boolean(document.pictureInPictureEnabled);

  const embedSrc = useMemo(
    () => (isEmbed ? resolveEmbedUrl(video.videoUrl) : ''),
    [isEmbed, video.videoUrl]
  );

  // Lock background page vertical/horizontal scroll while VideoPlayer is open
  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  const disableYouTubeCaptions = useCallback((player: YTPlayerInstance) => {
    try {
      player.setOption?.('captions', 'track', {});
      player.unloadModule?.('captions');
      player.unloadModule?.('cc');
    } catch {
      // Ignore if module has not initialized yet
    }
  }, []);

  const syncYouTubeQualities = useCallback(
    (player: YTPlayerInstance) => {
      try {
        const rawLevels = player.getAvailableQualityLevels?.() ?? [];
        const knownCodes = rawLevels.filter((q) => q !== 'auto' && Boolean(YT_QUALITY_META[q]));
        const fallbackCodes = ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small'];
        const codesToUse = Array.from(new Set([...knownCodes, ...fallbackCodes]));

        const sortedCodes = codesToUse.sort(
          (a, b) => (YT_QUALITY_META[b]?.order ?? 0) - (YT_QUALITY_META[a]?.order ?? 0)
        );

        const options: QualityOption[] = [
          {
            id: 'auto',
            label: copy.qualityAuto,
            shortLabel: copy.qualityAuto,
            ytQuality: 'default',
          },
          ...sortedCodes.map((code) => ({
            id: code,
            label: YT_QUALITY_META[code]?.label ?? code,
            shortLabel: YT_QUALITY_META[code]?.shortLabel ?? code,
            ytQuality: code,
          })),
        ];

        setQualityOptions(options);

        const currentQ = player.getPlaybackQuality?.();
        if (currentQ && YT_QUALITY_META[currentQ]) {
          setActualQualityLabel(YT_QUALITY_META[currentQ].shortLabel);
        }
      } catch {
        // Ignore bridge errors
      }
    },
    [copy.qualityAuto]
  );

  useEffect(() => {
    setActiveQualityId('auto');
    setActualQualityLabel('');
    setQualityOptions([]);
    setIosNativeYtMode(false);
  }, [video.id]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    onProgressUpdatedRef.current = onProgressUpdated;
  }, [onProgressUpdated]);

  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);

  // Keep exact visible viewport dimensions & offsets synced (handles iOS Safari / Chrome mobile bar transitions)
  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      const width = Math.round(vv?.width ?? window.innerWidth);
      const height = Math.round(vv?.height ?? window.innerHeight);
      const offsetLeft = Math.round(vv?.offsetLeft ?? 0);
      const offsetTop = Math.round(vv?.offsetTop ?? 0);
      if (width > 0 && height > 0) {
        setViewportSize({ width, height, offsetLeft, offsetTop });
      }
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
    };
  }, []);

  // Measure video stage local box (clientWidth/clientHeight remain pre-transform even when CSS-rotated 90deg)
  useEffect(() => {
    const updateStageSize = () => {
      const el = stageRef.current;
      if (!el) return;
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setStageSize({ width: el.clientWidth, height: el.clientHeight });
      }
    };

    updateStageSize();
    const rafId = window.requestAnimationFrame(updateStageSize);
    const el = stageRef.current;
    const observer =
      typeof ResizeObserver !== 'undefined' && el
        ? new ResizeObserver(() => updateStageSize())
        : null;
    if (observer && el) {
      observer.observe(el);
    }
    window.addEventListener('resize', updateStageSize);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', updateStageSize);
    };
  }, [isRotatedFullscreen, isFullscreen, isYouTube, viewportSize]);

  const ytScaleLayout = useMemo(() => {
    if (!isYouTube) return null;
    if (activeQualityId === 'auto' && !fillScreen) return null;
    if (stageSize.width <= 0 || stageSize.height <= 0) return null;

    let iframeWidth: number;
    let iframeHeight: number;
    if (activeQualityId === 'auto') {
      iframeWidth = Math.max(1280, Math.round(stageSize.width));
      iframeHeight = Math.round((iframeWidth * 9) / 16);
    } else {
      const meta = YT_QUALITY_META[activeQualityId];
      if (!meta) return null;
      const dpr =
        meta.height < 1080 && typeof window !== 'undefined'
          ? Math.min(2, window.devicePixelRatio || 1)
          : 1;
      iframeWidth = Math.max(256, Math.round(meta.width / dpr));
      iframeHeight = Math.max(144, Math.round(meta.height / dpr));
    }

    const targetRatio = iframeWidth / iframeHeight;
    const stageRatio = stageSize.width / stageSize.height;

    if (fillScreen) {
      const scale = Math.max(stageSize.width / iframeWidth, stageSize.height / iframeHeight);
      return {
        displayWidth: stageSize.width,
        displayHeight: stageSize.height,
        iframeWidth,
        iframeHeight,
        scale,
      };
    }

    const displayWidth =
      stageRatio > targetRatio ? stageSize.height * targetRatio : stageSize.width;
    const displayHeight =
      stageRatio > targetRatio ? stageSize.height : stageSize.width / targetRatio;
    const scale = displayWidth / iframeWidth;

    return { displayWidth, displayHeight, iframeWidth, iframeHeight, scale };
  }, [isYouTube, activeQualityId, fillScreen, stageSize]);

  useEffect(() => {
    activeQualityIdRef.current = activeQualityId;
  }, [activeQualityId]);

  useEffect(() => {
    if (!isYouTube || !ytReady || !ytPlayerRef.current) return;
    const iframe = ytMountRef.current?.querySelector('iframe');
    if (ytScaleLayout) {
      try {
        if (iframe) {
          iframe.style.width = `${ytScaleLayout.iframeWidth}px`;
          iframe.style.height = `${ytScaleLayout.iframeHeight}px`;
        }
        ytPlayerRef.current.setSize?.(ytScaleLayout.iframeWidth, ytScaleLayout.iframeHeight);
      } catch {
        // Ignore
      }
    } else if (iframe) {
      iframe.style.width = '100%';
      iframe.style.height = '100%';
      iframe.removeAttribute('width');
      iframe.removeAttribute('height');
    }
  }, [isYouTube, ytReady, ytScaleLayout]);

  // Initialize official YouTube IFrame Player API for seamless auto-synced subtitles
  // (On iOS native fullscreen mode, mounts with playsinline=0 & controls=1 so tapping opens iOS AVPlayer directly)
  useEffect(() => {
    if (!isYouTube || !ytVideoId) return;

    let cancelled = false;
    setYtReady(false);
    setYtApiFallback(false);
    setMediaError(null);
    setIsPlaying(false);
    setIsBuffering(false);

    const startAt = Math.max(0, Math.floor(currentTimeRef.current));

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytMountRef.current) return;

        ytMountRef.current.innerHTML = '';
        const playerNode = document.createElement('div');
        playerNode.className = 'w-full h-full';
        ytMountRef.current.appendChild(playerNode);

        const player = new YT.Player(playerNode, {
          videoId: ytVideoId,
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: iosNativeYtMode ? 0 : 1,
            controls: iosNativeYtMode ? 1 : 0,
            disablekb: iosNativeYtMode ? 0 : 1,
            fs: iosNativeYtMode ? 1 : 0,
            iv_load_policy: 3,
            cc_load_policy: 0,
            enablejsapi: 1,
            origin: window.location.origin,
            ...(startAt > 2 ? { start: startAt } : {}),
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const target = event.target;
              ytPlayerRef.current = target;
              setYtReady(true);
              disableYouTubeCaptions(target);
              syncYouTubeQualities(target);

              const iframe = ytMountRef.current?.querySelector('iframe');
              if (iframe) {
                iframe.setAttribute('allowfullscreen', 'true');
                iframe.setAttribute('playsinline', iosNativeYtMode ? '0' : '1');
                iframe.setAttribute('webkit-playsinline', iosNativeYtMode ? '0' : '1');
                iframe.setAttribute(
                  'allow',
                  'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen'
                );
              }

              const ytDuration = target.getDuration?.();
              if (typeof ytDuration === 'number' && Number.isFinite(ytDuration) && ytDuration > 0) {
                setDuration(ytDuration);
              }

              try {
                target.setVolume?.(Math.round(volumeRef.current * 100));
                if (isMutedRef.current) {
                  target.mute?.();
                }
                target.setPlaybackRate?.(playbackRateRef.current);
              } catch {
                // Ignore bridge timing errors on older mobile WebViews
              }

              if (!iosNativeYtMode && startAt <= 2) {
                const saved = contentService.getWatchProgress(video.id);
                const effectiveDur =
                  typeof ytDuration === 'number' && Number.isFinite(ytDuration) && ytDuration > 0
                    ? ytDuration
                    : video.durationSeconds;
                if (
                  saved &&
                  saved.currentTime > 2 &&
                  (!effectiveDur || saved.currentTime < effectiveDur - 2)
                ) {
                  try {
                    target.seekTo(saved.currentTime, true);
                  } catch {
                    // Ignore
                  }
                  setCurrentTime(saved.currentTime);
                  setResumedBanner(saved.currentTime);
                  window.setTimeout(() => setResumedBanner(null), 6000);
                }
              } else if (startAt > 2) {
                try {
                  target.seekTo(startAt, true);
                } catch {
                  // Ignore
                }
              }

              try {
                target.playVideo();
              } catch {
                // Browser requires explicit click if autoplay blocked
              }
            },
            onApiChange: (event) => {
              if (!cancelled) {
                disableYouTubeCaptions(event.target);
                syncYouTubeQualities(event.target);
              }
            },
            onPlaybackQualityChange: (event) => {
              if (cancelled) return;
              const q = event.data;
              if (q && YT_QUALITY_META[q]) {
                setActualQualityLabel(YT_QUALITY_META[q].shortLabel);
              }
              syncYouTubeQualities(event.target);
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              const target = event.target;
              if (state === 1 || state === 3 || state === 5) {
                disableYouTubeCaptions(target);
                if (activeQualityIdRef.current !== 'auto') {
                  try {
                    target.setPlaybackQuality?.(activeQualityIdRef.current);
                  } catch {
                    // Ignore
                  }
                }
                syncYouTubeQualities(target);
              }
              // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
              setIsPlaying(state === 1);
              setIsBuffering(state === 3);

              let t = 0;
              let d = 0;
              try {
                t = target.getCurrentTime();
                d = target.getDuration();
              } catch {
                return;
              }
              if (Number.isFinite(t)) {
                setCurrentTime(t);
              }
              if (Number.isFinite(d) && d > 0) {
                setDuration(d);
              }
              if (state === 0 || state === 2) {
                const dur = Number.isFinite(d) && d > 0 ? d : durationRef.current;
                if (Number.isFinite(t) && dur > 0) {
                  contentService.saveWatchProgress(video.id, t, dur);
                  onProgressUpdatedRef.current();
                }
              }
            },
            onError: () => {
              if (!cancelled) {
                setMediaError(
                  'Unable to load this YouTube video. Embedding may be restricted by the uploader.'
                );
              }
            },
          },
        });

        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setYtApiFallback(true);
        }
      });

    return () => {
      cancelled = true;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore destroy error
        }
        ytPlayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYouTube, ytVideoId, video.id, iosNativeYtMode]);

  // High-frequency ~30fps time sync for YouTube and HTML5 video so HH:MM:SS:FF ticks smoothly
  const lastYtTimeRef = useRef(0);
  const lastYtPerfRef = useRef(0);

  useEffect(() => {
    if (isYouTube && !ytReady) return;
    if (isGenericEmbed || ytApiFallback) return;

    if (!isPlaying) {
      if (isYouTube && ytPlayerRef.current && ytReady) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          if (Number.isFinite(t)) {
            lastYtTimeRef.current = t;
            lastYtPerfRef.current = performance.now();
            setCurrentTime(t);
          }
          const d = ytPlayerRef.current.getDuration();
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
            const frac = ytPlayerRef.current.getVideoLoadedFraction();
            if (Number.isFinite(frac) && frac >= 0) {
              setBufferedEnd(frac * d);
            }
          }
        } catch {
          // Ignore transient bridge error
        }
      }
      return;
    }

    lastYtPerfRef.current = performance.now();
    let rafId = 0;
    let lastRenderPerf = 0;

    const tick = (now: number) => {
      if (!document.hidden && now - lastRenderPerf >= 32) {
        lastRenderPerf = now;
        if (isYouTube && ytPlayerRef.current) {
          try {
            const rawT = ytPlayerRef.current.getCurrentTime();
            if (Number.isFinite(rawT)) {
              if (Math.abs(rawT - lastYtTimeRef.current) > 0.001) {
                lastYtTimeRef.current = rawT;
                lastYtPerfRef.current = now;
                setCurrentTime(rawT);
              } else {
                const elapsed = ((now - lastYtPerfRef.current) / 1000) * playbackRate;
                setCurrentTime(rawT + Math.min(0.25, Math.max(0, elapsed)));
              }
            }
            const d = ytPlayerRef.current.getDuration();
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
              const frac = ytPlayerRef.current.getVideoLoadedFraction();
              if (Number.isFinite(frac) && frac >= 0) {
                setBufferedEnd(frac * d);
              }
            }
            const q = ytPlayerRef.current.getPlaybackQuality?.();
            if (q && YT_QUALITY_META[q]) {
              setActualQualityLabel((prev) =>
                prev === YT_QUALITY_META[q].shortLabel ? prev : YT_QUALITY_META[q].shortLabel
              );
            }
          } catch {
            // Ignore transient bridge error
          }
        } else if (videoRef.current) {
          setCurrentTime(videoRef.current.currentTime);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isYouTube, ytReady, isGenericEmbed, ytApiFallback, isPlaying, playbackRate]);

  // Fallback postMessage + manual timer for generic embeds or when YT API script is blocked
  useEffect(() => {
    if (!isGenericEmbed && !ytApiFallback) return;

    const onMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as {
          event?: string;
          info?: { currentTime?: number; playerState?: number };
        };
        if (msg.event === 'infoDelivery' && msg.info) {
          if (typeof msg.info.currentTime === 'number') {
            setCurrentTime(msg.info.currentTime);
          }
          if (typeof msg.info.playerState === 'number') {
            setEmbedTimerRunning(msg.info.playerState === 1);
          }
        }
      } catch {
        // Ignore unrelated frames
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isGenericEmbed, ytApiFallback]);

  useEffect(() => {
    if ((!isGenericEmbed && !ytApiFallback) || !embedTimerRunning) return;
    const interval = window.setInterval(() => {
      setCurrentTime((t) => t + 0.1);
    }, 100);
    return () => window.clearInterval(interval);
  }, [isGenericEmbed, ytApiFallback, embedTimerRunning]);

  // Load & parse SRT/WebVTT subtitle cues whenever activeTrackId changes (with one transient retry for mobile networks)
  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | null = null;

    async function loadCues(attempt = 0) {
      if (activeTrackId === 'off') {
        setParsedCues([]);
        return;
      }
      const track: SubtitleTrack | undefined = video.subtitles.find(
        (s) => s.id === activeTrackId
      );
      if (!track) {
        setParsedCues([]);
        return;
      }

      if (track.content) {
        setParsedCues(parseSubtitleCues(track.content));
        return;
      }

      if (track.url) {
        try {
          const cues = await contentService.fetchSubtitleCues(track.url);
          if (!cancelled) {
            setParsedCues(cues);
          }
        } catch {
          if (cancelled) return;
          if (attempt < 1) {
            retryTimer = window.setTimeout(() => {
              if (!cancelled) {
                void loadCues(attempt + 1);
              }
            }, 800);
          } else {
            setParsedCues([]);
          }
        }
      }
    }

    void loadCues(0);
    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [activeTrackId, video.subtitles]);

  // Active cue text for official-style subtitle overlay (handles exact handoffs & stacked cues)
  const effectiveSubTime = currentTime + subTimeOffset;
  const activeSubtitleText = useMemo(() => {
    if (activeTrackId === 'off' || parsedCues.length === 0) return '';
    const matches = parsedCues.filter(
      (cue) => effectiveSubTime >= cue.start && effectiveSubTime < cue.end
    );
    if (matches.length === 0) return '';
    return Array.from(new Set(matches.map((m) => m.text))).join('\n');
  }, [activeTrackId, parsedCues, effectiveSubTime]);

  // Compute inline style for customizable subtitle box
  const subtitleBoxStyle = useMemo<React.CSSProperties>(() => {
    let backgroundColor = 'transparent';
    if (subStyle.bgPreset === 'dark') {
      backgroundColor = `rgba(8, 8, 8, ${subStyle.bgOpacity})`;
    } else if (subStyle.bgPreset === 'solid') {
      backgroundColor = `rgba(0, 0, 0, ${Math.max(0.85, subStyle.bgOpacity)})`;
    } else if (subStyle.bgPreset === 'purple') {
      backgroundColor = `rgba(34, 16, 63, ${subStyle.bgOpacity})`;
    }

    return {
      color: `rgba(255, 255, 255, ${subStyle.textOpacity})`,
      backgroundColor,
      textShadow:
        subStyle.bgPreset === 'none' || subStyle.bgOpacity < 0.35
          ? '0 2px 6px rgba(0, 0, 0, 0.98), 0 0 3px rgba(0, 0, 0, 0.95)'
          : '0 1px 2px rgba(0, 0, 0, 0.7)',
    };
  }, [subStyle]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      if (isPlaying && !openMenu) {
        setControlsVisible(false);
      }
    }, 2800);
  }, [isPlaying, openMenu]);

  useEffect(() => {
    revealControls();
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [revealControls]);

  // Setup HTML5 video source (MP4 or HLS via hls.js)
  useEffect(() => {
    if (isEmbed) return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    setMediaError(null);
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls =
      video.sourceType === 'hls' || video.videoUrl.toLowerCase().includes('.m3u8');

    if (isHls) {
      // On iOS Safari / WebKit, prefer native HLS so AVPlayer fullscreen, AirPlay & subtitles work seamlessly
      const canPlayNativeHls = Boolean(videoEl.canPlayType('application/vnd.apple.mpegurl'));
      if (isIos && canPlayNativeHls) {
        videoEl.src = video.videoUrl;
      } else if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hlsRef.current = hls;
        hls.loadSource(video.videoUrl);
        hls.attachMedia(videoEl);
        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
          const levels = data.levels ?? hls.levels ?? [];
          const mapped = levels
            .map((lvl, idx) => ({
              idx,
              height: lvl.height || 0,
              bitrate: lvl.bitrate || 0,
            }))
            .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

          const deduped: typeof mapped = [];
          const seenHeights = new Set<number>();
          for (const item of mapped) {
            if (item.height > 0 && seenHeights.has(item.height)) continue;
            if (item.height > 0) seenHeights.add(item.height);
            deduped.push(item);
          }

          const options: QualityOption[] = [
            {
              id: 'auto',
              label: copy.qualityAuto,
              shortLabel: copy.qualityAuto,
              hlsLevel: -1,
            },
            ...deduped.map((item) => {
              const meta = formatResolutionMeta(item.height, item.bitrate);
              return {
                id: String(item.idx),
                label: meta.label,
                shortLabel: meta.shortLabel,
                hlsLevel: item.idx,
              };
            }),
          ];
          setQualityOptions(options);
        });
        hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
          const lvl = hls.levels[data.level];
          if (lvl) {
            setActualQualityLabel(formatResolutionMeta(lvl.height || 0, lvl.bitrate || 0).shortLabel);
          }
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              hls.startLoad();
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
            } else {
              setMediaError('Unable to load HLS stream. Check the stream URL or CORS settings.');
            }
          }
        });
      } else if (canPlayNativeHls) {
        videoEl.src = video.videoUrl;
      } else {
        setMediaError('HLS playback is not supported in this browser.');
      }
    } else {
      videoEl.src = video.videoUrl;
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [isEmbed, isIos, video.id, video.sourceType, video.videoUrl, copy.qualityAuto]);

  // Helper to sync HTML5 <track> modes by track id.
  // Inline uses 'hidden' on the active track so iOS Safari preloads & parses VTT cues immediately
  // without rendering duplicate native captions; native iOS AVPlayer fullscreen switches to 'showing'.
  const syncNativeTrackModes = useCallback((showInNativeFs: boolean, targetTrackId?: string) => {
    const el = videoRef.current;
    if (!el) return;
    const desiredId = targetTrackId ?? activeTrackIdRef.current;
    const trackEls = el.querySelectorAll('track');
    trackEls.forEach((trackEl) => {
      const textTrack = trackEl.track;
      if (!textTrack) return;
      const trackId = trackEl.getAttribute('data-track-id');
      if (desiredId !== 'off' && trackId === desiredId) {
        textTrack.mode = showInNativeFs ? 'showing' : 'hidden';
      } else {
        textTrack.mode = 'disabled';
      }
    });
  }, []);

  useEffect(() => {
    if (isEmbed) return;
    syncNativeTrackModes(isNativeIosVideoFs, activeTrackId);
  }, [isEmbed, video.id, video.subtitles, activeTrackId, isNativeIosVideoFs, syncNativeTrackModes]);

  // Listen to native iOS <video> fullscreen lifecycle (webkitbeginfullscreen / webkitendfullscreen)
  useEffect(() => {
    if (isEmbed) return;
    const el = videoRef.current as WebKitVideoElement | null;
    if (!el) return;

    const onBeginNativeFs = () => {
      setIsNativeIosVideoFs(true);
      setIsFullscreen(true);
      syncNativeTrackModes(true);
    };

    const onEndNativeFs = () => {
      setIsNativeIosVideoFs(false);
      setIsFullscreen(false);
      syncNativeTrackModes(false);
      setCurrentTime(el.currentTime);
      setIsPlaying(!el.paused);
      if (el.duration > 0) {
        contentService.saveWatchProgress(video.id, el.currentTime, el.duration);
        onProgressUpdatedRef.current();
      }
    };

    const onTrackAdded = () => {
      syncNativeTrackModes(Boolean(el.webkitDisplayingFullscreen));
    };

    el.addEventListener('webkitbeginfullscreen', onBeginNativeFs);
    el.addEventListener('webkitendfullscreen', onEndNativeFs);
    el.textTracks?.addEventListener('addtrack', onTrackAdded);
    return () => {
      el.removeEventListener('webkitbeginfullscreen', onBeginNativeFs);
      el.removeEventListener('webkitendfullscreen', onEndNativeFs);
      el.textTracks?.removeEventListener('addtrack', onTrackAdded);
    };
  }, [isEmbed, video.id, video.subtitles, syncNativeTrackModes]);

  // Resume playback from LocalStorage + autoplay safely for MP4/HLS
  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    setDuration(el.duration || video.durationSeconds || 0);
    el.volume = volume;
    el.muted = isMuted;
    el.playbackRate = playbackRate;
    syncNativeTrackModes(isNativeIosVideoFs);

    const isHls =
      video.sourceType === 'hls' || video.videoUrl.toLowerCase().includes('.m3u8');
    if (!isHls && el.videoHeight > 0) {
      const meta = formatResolutionMeta(el.videoHeight);
      setQualityOptions([
        {
          id: 'source',
          label: `${meta.label} (${copy.qualitySource})`,
          shortLabel: meta.shortLabel,
        },
      ]);
      setActiveQualityId('source');
      setActualQualityLabel(meta.shortLabel);
    }

    const saved = contentService.getWatchProgress(video.id);
    if (saved && saved.currentTime > 2 && saved.currentTime < (el.duration || saved.duration) - 2) {
      el.currentTime = saved.currentTime;
      setCurrentTime(saved.currentTime);
      setResumedBanner(saved.currentTime);
      window.setTimeout(() => setResumedBanner(null), 6000);
    }

    el.play().catch(() => {
      setIsPlaying(false);
    });
  };

  // Persist watch progress to LocalStorage (works for both MP4/HLS and YouTube)
  const persistProgress = useCallback(() => {
    if (isYouTube && ytPlayerRef.current && ytReady) {
      try {
        const t = ytPlayerRef.current.getCurrentTime();
        const d = ytPlayerRef.current.getDuration() || duration;
        if (Number.isFinite(t) && Number.isFinite(d) && d > 0) {
          contentService.saveWatchProgress(video.id, t, d);
          onProgressUpdated();
        }
      } catch {
        // Ignore
      }
      return;
    }

    const el = videoRef.current;
    if (!el || isEmbed) return;
    contentService.saveWatchProgress(video.id, el.currentTime, el.duration || duration);
    onProgressUpdated();
  }, [video.id, duration, isEmbed, isYouTube, ytReady, onProgressUpdated]);

  useEffect(() => {
    if (isGenericEmbed) return;
    const interval = window.setInterval(persistProgress, 2500);
    return () => {
      window.clearInterval(interval);
      persistProgress();
    };
  }, [isGenericEmbed, persistProgress]);

  const togglePlay = useCallback(() => {
    if (isYouTube) {
      const player = ytPlayerRef.current;
      if (!player || !ytReady) return;
      try {
        const state = player.getPlayerState();
        if (state === 1) {
          player.pauseVideo();
          persistProgress();
        } else {
          setIsBuffering(true);
          player.playVideo();
          window.setTimeout(() => {
            try {
              if (ytPlayerRef.current && ytPlayerRef.current.getPlayerState() !== 3) {
                setIsBuffering(false);
              }
            } catch {
              setIsBuffering(false);
            }
          }, 1500);
        }
      } catch {
        setIsBuffering(false);
      }
      revealControls();
      return;
    }

    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => undefined);
    } else {
      el.pause();
      persistProgress();
    }
    revealControls();
  }, [isYouTube, ytReady, persistProgress, revealControls]);

  const seekToTime = useCallback(
    (nextSeconds: number) => {
      const clamped = Math.min(duration || nextSeconds, Math.max(0, nextSeconds));
      setCurrentTime(clamped);

      if (isYouTube && ytPlayerRef.current && ytReady) {
        try {
          ytPlayerRef.current.seekTo(clamped, true);
        } catch {
          // Ignore
        }
        revealControls();
        return;
      }

      if (videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
      revealControls();
    },
    [duration, isYouTube, ytReady, revealControls]
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      let baseTime = currentTime;
      if (isYouTube && ytPlayerRef.current && ytReady) {
        try {
          baseTime = ytPlayerRef.current.getCurrentTime();
        } catch {
          baseTime = currentTime;
        }
      } else if (videoRef.current) {
        baseTime = videoRef.current.currentTime;
      }
      seekToTime(baseTime + deltaSeconds);
    },
    [currentTime, isYouTube, ytReady, seekToTime]
  );

  const toggleMute = useCallback(() => {
    if (isYouTube && ytPlayerRef.current && ytReady) {
      try {
        const nextMuted = !isMuted;
        if (nextMuted) {
          ytPlayerRef.current.mute();
        } else {
          ytPlayerRef.current.unMute();
          if (volume === 0) {
            setVolume(0.9);
            ytPlayerRef.current.setVolume(90);
          }
        }
        setIsMuted(nextMuted);
      } catch {
        // Ignore
      }
      revealControls();
      return;
    }

    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !el.muted;
    el.muted = nextMuted;
    setIsMuted(nextMuted);
    revealControls();
  }, [isMuted, isYouTube, ytReady, volume, revealControls]);

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    const muted = val === 0;
    setIsMuted(muted);

    if (isYouTube && ytPlayerRef.current && ytReady) {
      try {
        ytPlayerRef.current.setVolume(Math.round(val * 100));
        if (muted) {
          ytPlayerRef.current.mute();
        } else {
          ytPlayerRef.current.unMute();
        }
      } catch {
        // Ignore
      }
      return;
    }

    const el = videoRef.current;
    if (!el) return;
    el.volume = val;
    el.muted = muted;
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (isYouTube && ytPlayerRef.current && ytReady) {
      try {
        ytPlayerRef.current.setPlaybackRate(rate);
      } catch {
        // Ignore
      }
    } else if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    setOpenMenu(null);
  };

  const handleQualityChange = (option: QualityOption) => {
    setActiveQualityId(option.id);
    if (isYouTube && ytPlayerRef.current && ytReady && option.ytQuality) {
      try {
        ytPlayerRef.current.setPlaybackQuality?.(option.ytQuality);
        const meta = YT_QUALITY_META[option.id];
        if (meta) {
          const dpr = meta.height < 1080 ? Math.min(2, window.devicePixelRatio || 1) : 1;
          ytPlayerRef.current.setSize?.(
            Math.max(256, Math.round(meta.width / dpr)),
            Math.max(144, Math.round(meta.height / dpr))
          );
        } else {
          const iframe = ytMountRef.current?.querySelector('iframe');
          if (iframe) {
            iframe.style.width = '100%';
            iframe.style.height = '100%';
            iframe.removeAttribute('width');
            iframe.removeAttribute('height');
          }
        }
        // Flush buffered low/high segments so YouTube switches streams immediately
        const t = ytPlayerRef.current.getCurrentTime?.();
        if (typeof t === 'number' && Number.isFinite(t) && t > 0.3 && isPlaying) {
          ytPlayerRef.current.seekTo(t, true);
        }
      } catch {
        // Ignore
      }
    } else if (hlsRef.current && typeof option.hlsLevel === 'number') {
      hlsRef.current.currentLevel = option.hlsLevel;
      hlsRef.current.nextLevel = option.hlsLevel;
      if (option.id !== 'auto') {
        setActualQualityLabel(option.shortLabel);
      }
    }
    setOpenMenu(null);
  };

  const exitAllFullscreen = useCallback(async () => {
    try {
      screen.orientation?.unlock?.();
    } catch {
      // Ignore
    }
    setIsRotatedFullscreen(false);
    setFillScreen(false);
    setIosNativeYtMode(false);
    const videoEl = videoRef.current as WebKitVideoElement | null;
    if (videoEl?.webkitDisplayingFullscreen && videoEl.webkitExitFullscreen) {
      try {
        videoEl.webkitExitFullscreen();
      } catch {
        // Ignore
      }
    }
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore
    }
  }, []);

  const tryLockLandscape = useCallback(async (): Promise<boolean> => {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (!orientation?.lock) return false;

    const attempts: Array<{ mode: 'landscape' | 'landscape-primary'; delayMs: number }> = [
      { mode: 'landscape', delayMs: 0 },
      { mode: 'landscape', delayMs: 120 },
      { mode: 'landscape-primary', delayMs: 180 },
      { mode: 'landscape', delayMs: 260 },
    ];

    for (const attempt of attempts) {
      if (attempt.delayMs > 0) {
        await new Promise((r) => window.setTimeout(r, attempt.delayMs));
      }
      try {
        await orientation.lock(attempt.mode);
        return true;
      } catch {
        // Retry next strategy after browser fullscreen transition settles
      }
    }
    return false;
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const videoEl = videoRef.current as WebKitVideoElement | null;
    const container = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!container) return;

    // On iOS, immediately jump into the native iOS AVPlayer fullscreen for MP4/HLS
    // (must run synchronously inside the click handler before any await so WebKit accepts the gesture)
    if (isIos && !isEmbed && videoEl) {
      if (videoEl.webkitDisplayingFullscreen && videoEl.webkitExitFullscreen) {
        try {
          videoEl.webkitExitFullscreen();
        } catch {
          // Ignore
        }
        return;
      }
      if (typeof videoEl.webkitEnterFullscreen === 'function' && videoEl.readyState >= 1) {
        try {
          syncNativeTrackModes(true);
          videoEl.webkitEnterFullscreen();
          return;
        } catch {
          syncNativeTrackModes(false);
          // Fall through to standard fullscreen fallback below
        }
      }
    }

    // On iOS for YouTube embeds, ONLY switch to native iOS player when there are no custom subtitles.
    // When custom fan subtitles exist, keep our unified player so subtitles remain visible in fullscreen
    // (native iOS AVPlayer cannot render overlaid HTML fan subtitles and YouTube does not host them).
    if (isIos && isYouTube && video.subtitles.length === 0) {
      persistProgress();
      setOpenMenu(null);
      setIosNativeYtMode((prev) => !prev);
      return;
    }

    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    const activeFsElement = document.fullscreenElement || doc.webkitFullscreenElement;

    if (activeFsElement || isRotatedFullscreen) {
      await exitAllFullscreen();
      return;
    }

    const mobile =
      window.matchMedia('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      window.innerWidth < 1024;
    const inPortrait = window.innerHeight > window.innerWidth;

    let enteredNativeFs = false;
    const fsOptions: FullscreenOptions = { navigationUI: 'hide' };
    try {
      if (container.requestFullscreen) {
        try {
          await container.requestFullscreen(fsOptions);
        } catch {
          // Some mobile WebViews throw TypeError on navigationUI option
          await container.requestFullscreen();
        }
        enteredNativeFs = true;
      } else if (container.webkitRequestFullscreen) {
        await container.webkitRequestFullscreen();
        enteredNativeFs = true;
      }
    } catch {
      try {
        if (docEl.requestFullscreen) {
          try {
            await docEl.requestFullscreen(fsOptions);
          } catch {
            await docEl.requestFullscreen();
          }
          enteredNativeFs = true;
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
          enteredNativeFs = true;
        }
      } catch {
        enteredNativeFs = false;
      }
    }

    if (mobile) {
      const lockedOrientation = enteredNativeFs ? await tryLockLandscape() : false;
      if (lockedOrientation) {
        // Give OS a brief beat to physically rotate before deciding whether CSS fallback is still needed
        await new Promise((r) => window.setTimeout(r, 220));
        if (window.innerWidth >= window.innerHeight) {
          setIsRotatedFullscreen(false);
        } else {
          setIsRotatedFullscreen(true);
        }
      } else if (window.innerHeight > window.innerWidth || inPortrait) {
        // Fallback for iOS Safari, Portrait Lock, or restricted mobile WebViews:
        // rotate the inner player wrapper 90deg edge-to-edge (never overridden by :fullscreen)
        setIsRotatedFullscreen(true);
      }
    }
  }, [isIos, isEmbed, isYouTube, video.subtitles.length, isRotatedFullscreen, exitAllFullscreen, tryLockLandscape, persistProgress, syncNativeTrackModes]);

  const togglePip = async () => {
    const el = videoRef.current;
    if (!el || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP errors
    }
  };

  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const isMobileDevice = () =>
      window.matchMedia('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      window.innerWidth < 1024;

    const onFsChange = () => {
      const fsActive = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      setIsFullscreen(fsActive);
      if (fsActive) {
        if (isMobileDevice() && window.innerHeight > window.innerWidth) {
          void tryLockLandscape().then((locked) => {
            if (locked && window.innerWidth >= window.innerHeight) {
              setIsRotatedFullscreen(false);
            } else if (window.innerHeight > window.innerWidth) {
              setIsRotatedFullscreen(true);
            }
          });
        }
      } else {
        setIsRotatedFullscreen(false);
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Ignore
        }
      }
    };
    const onResizeOrOrientation = () => {
      if (window.innerWidth >= window.innerHeight) {
        if (isRotatedFullscreen) {
          setIsRotatedFullscreen(false);
        }
      } else if (isFullscreen && isMobileDevice()) {
        // User tilted back to portrait while staying fullscreen
        setIsRotatedFullscreen(true);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('resize', onResizeOrOrientation);
    window.addEventListener('orientationchange', onResizeOrOrientation);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('resize', onResizeOrOrientation);
      window.removeEventListener('orientationchange', onResizeOrOrientation);
    };
  }, [isFullscreen, isRotatedFullscreen, tryLockLandscape]);

  // Unlock orientation cleanly if user navigates away while fullscreen
  useEffect(() => {
    return () => {
      try {
        screen.orientation?.unlock?.();
      } catch {
        // Ignore
      }
    };
  }, []);

  // Keyboard shortcuts (unified across MP4/HLS and YouTube)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
        } else if (isRotatedFullscreen) {
          void exitAllFullscreen();
        } else if (!document.fullscreenElement) {
          persistProgress();
          onBack();
        }
        return;
      }
      if (isGenericEmbed || ytApiFallback) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key.toLowerCase() === 'c' && video.subtitles.length > 0) {
        e.preventDefault();
        setActiveTrackId((prev) => (prev === 'off' ? initialTrackId : 'off'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isGenericEmbed,
    ytApiFallback,
    openMenu,
    isRotatedFullscreen,
    exitAllFullscreen,
    onBack,
    persistProgress,
    seekBy,
    toggleFullscreen,
    toggleMute,
    togglePlay,
    video.subtitles.length,
    initialTrackId,
  ]);

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  // Reusable Subtitle Track Menu + Appearance Popover
  const renderSubtitleControls = () => (
    <>
      {/* Subtitle Track Selector */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setOpenMenu((prev) => (prev === 'subtitles' ? null : 'subtitles'))
          }
          className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${
            activeTrackId !== 'off'
              ? 'text-white bg-[#8B5CF6]/25 border border-[#8B5CF6]/60'
              : 'text-[#B3B3B3] hover:text-white border border-transparent'
          }`}
        >
          <Captions className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline max-w-[120px] truncate">
            {video.subtitles.length === 0
              ? copy.noSubtitlesAvailable
              : activeTrackId === 'off'
                ? copy.subtitleOff
                : video.subtitles.find((s) => s.id === activeTrackId)?.label ??
                  copy.subtitles}
          </span>
        </button>

        {openMenu === 'subtitles' && (
          <div className="absolute bottom-11 right-0 w-48 sm:w-52 max-w-[calc(100vw-1.5rem)] bg-[#181818] border border-white/15 rounded shadow-2xl py-1 z-40">
            <button
              type="button"
              onClick={() => {
                setActiveTrackId('off');
                setOpenMenu(null);
              }}
              className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                activeTrackId === 'off'
                  ? 'text-[#8B5CF6] font-semibold bg-white/5'
                  : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
              }`}
            >
              {copy.subtitleOff}
            </button>
            {video.subtitles.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => {
                  setActiveTrackId(track.id);
                  setOpenMenu(null);
                }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                  activeTrackId === track.id
                    ? 'text-[#8B5CF6] font-semibold bg-white/5'
                    : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                }`}
              >
                <span>{track.label}</span>
                <span className="text-[10px] uppercase opacity-70">{track.format}</span>
              </button>
            ))}

            {video.subtitles.length > 0 && (
              <div className="border-t border-white/10 mt-1 pt-1">
                <button
                  type="button"
                  onClick={() => setOpenMenu('subtitleStyle')}
                  className="w-full text-left px-3 py-2 text-xs text-white/90 hover:text-[#8B5CF6] hover:bg-white/5 flex items-center gap-2 transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{copy.subtitleSettings}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtitle Appearance Customizer Button */}
      {video.subtitles.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === 'subtitleStyle' ? null : 'subtitleStyle'))
            }
            aria-label={copy.subtitleSettings}
            title={copy.subtitleSettings}
            className={`p-1.5 sm:p-2 rounded transition-colors ${
              openMenu === 'subtitleStyle'
                ? 'text-[#8B5CF6] bg-[#8B5CF6]/15'
                : 'text-[#B3B3B3] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {openMenu === 'subtitleStyle' && (
            <div className="fixed inset-x-3 bottom-20 max-h-[min(70vh,calc(100%-5.5rem))] overflow-y-auto sm:inset-x-auto sm:max-h-[80vh] sm:absolute sm:bottom-11 sm:right-0 sm:w-80 bg-[#181818] border border-white/15 rounded-md shadow-2xl p-4 space-y-4 z-40">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="text-xs font-semibold text-white">
                  {copy.subtitleSettings}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSubStyle(DEFAULT_SUBTITLE_STYLE);
                    setSubTimeOffset(0);
                  }}
                  className="text-[11px] text-[#8B5CF6] hover:text-white transition-colors"
                >
                  {copy.resetStyle}
                </button>
              </div>

              {/* Font Size */}
              <div className="space-y-1.5">
                <span className="block text-[11px] text-[#B3B3B3]">
                  {copy.subtitleSize}
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSubStyle({ ...subStyle, fontSize: sz })}
                      className={`py-1.5 text-xs font-medium rounded uppercase transition-colors ${
                        subStyle.fontSize === sz
                          ? 'bg-[#8B5CF6] text-white'
                          : 'bg-[#141414] text-[#B3B3B3] hover:text-white border border-white/10'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Opacity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#B3B3B3]">{copy.subtitleTextOpacity}</span>
                  <span className="font-mono-tabular text-white">
                    {Math.round(subStyle.textOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={subStyle.textOpacity}
                  onChange={(e) =>
                    setSubStyle({ ...subStyle, textOpacity: Number(e.target.value) })
                  }
                  className="w-full accent-[#8B5CF6] cursor-pointer"
                />
              </div>

              {/* Background Style */}
              <div className="space-y-1.5">
                <span className="block text-[11px] text-[#B3B3B3]">
                  {copy.subtitleBackground}
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['none', copy.bgNone],
                      ['dark', copy.bgDark],
                      ['solid', copy.bgSolid],
                      ['purple', copy.bgPurple],
                    ] as const
                  ).map(([preset, label]) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setSubStyle({
                          ...subStyle,
                          bgPreset: preset,
                          bgOpacity:
                            preset === 'solid'
                              ? 1
                              : preset === 'none'
                                ? subStyle.bgOpacity
                                : subStyle.bgOpacity === 0
                                  ? 0.78
                                  : subStyle.bgOpacity,
                        })
                      }
                      className={`py-1.5 px-1 text-[11px] font-medium rounded truncate transition-colors ${
                        subStyle.bgPreset === preset
                          ? 'bg-[#8B5CF6] text-white'
                          : 'bg-[#141414] text-[#B3B3B3] hover:text-white border border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Opacity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#B3B3B3]">{copy.subtitleBgOpacity}</span>
                  <span className="font-mono-tabular text-white">
                    {subStyle.bgPreset === 'none'
                      ? '0%'
                      : `${Math.round(subStyle.bgOpacity * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={subStyle.bgPreset === 'none' ? 0 : subStyle.bgOpacity}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSubStyle({
                      ...subStyle,
                      bgPreset:
                        val === 0
                          ? 'none'
                          : subStyle.bgPreset === 'none'
                            ? 'dark'
                            : subStyle.bgPreset,
                      bgOpacity: val,
                    });
                  }}
                  className="w-full accent-[#8B5CF6] cursor-pointer"
                />
              </div>

              {/* Fine Timing Offset */}
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
                <span className="text-[#B3B3B3]">Sync</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSubTimeOffset((o) => Number((o - 0.5).toFixed(1)))}
                    className="px-2 py-0.5 bg-[#141414] hover:bg-white/10 border border-white/10 rounded font-mono-tabular text-[#B3B3B3] hover:text-white"
                  >
                    -0.5s
                  </button>
                  <span className="font-mono-tabular text-white w-10 text-center">
                    {subTimeOffset > 0 ? `+${subTimeOffset}s` : `${subTimeOffset}s`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubTimeOffset((o) => Number((o + 0.5).toFixed(1)))}
                    className="px-2 py-0.5 bg-[#141414] hover:bg-white/10 border border-white/10 rounded font-mono-tabular text-[#B3B3B3] hover:text-white"
                  >
                    +0.5s
                  </button>
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="pt-2 border-t border-white/10 flex justify-center bg-[#080808] rounded p-2.5">
                <span
                  className={`font-subtitle px-3 py-1 rounded font-semibold text-center ${FONT_SIZE_CLASSES[subStyle.fontSize]}`}
                  style={subtitleBoxStyle}
                >
                  PRIZE FOR DICE · ตัวอย่างซับ
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );

  const selectedQualityOption = qualityOptions.find((q) => q.id === activeQualityId);
  const qualityButtonLabel =
    activeQualityId === 'auto' && actualQualityLabel
      ? actualQualityLabel
      : selectedQualityOption?.shortLabel || actualQualityLabel || copy.qualityAuto;

  const seekFromPointer = (clientX: number, clientY: number) => {
    const bar = seekBarRef.current;
    if (!bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = isRotatedFullscreen
      ? (clientY - rect.top) / Math.max(1, rect.height)
      : (clientX - rect.left) / Math.max(1, rect.width);
    const clampedRatio = Math.min(1, Math.max(0, ratio));
    seekToTime(clampedRatio * duration);
  };

  const effectiveFullscreen = isFullscreen || isRotatedFullscreen;
  const showUnifiedPlayer = !isGenericEmbed && !ytApiFallback;

  return (
    <div
      ref={containerRef}
      onMouseMove={revealControls}
      className="fixed inset-0 z-50 bg-[#000000] text-white select-none overflow-hidden overscroll-none"
    >
      <div
        style={
          isRotatedFullscreen
            ? {
                width: `${viewportSize.height}px`,
                height: `${viewportSize.width}px`,
                left: isFullscreen
                  ? '50%'
                  : `${viewportSize.offsetLeft + viewportSize.width / 2}px`,
                top: isFullscreen
                  ? '50%'
                  : `${viewportSize.offsetTop + viewportSize.height / 2}px`,
              }
            : undefined
        }
        className={
          isRotatedFullscreen
            ? 'absolute -translate-x-1/2 -translate-y-1/2 rotate-90 bg-[#000000] text-white flex flex-col justify-center overflow-hidden'
            : 'relative w-full h-full bg-[#000000] text-white flex flex-col justify-center overflow-hidden'
        }
      >
      {/* Top Bar Overlay: Back to Browse & Title */}
      <div
        className={`absolute top-0 inset-x-0 z-40 flex items-center justify-between gap-3 px-4 sm:px-8 py-3 sm:py-5 bg-gradient-to-b from-[#080808]/90 via-[#080808]/50 to-transparent transition-opacity duration-200 ${
          controlsVisible || !showUnifiedPlayer ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => {
              persistProgress();
              void exitAllFullscreen().finally(() => onBack());
            }}
            aria-label={copy.backToBrowse}
            className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 bg-[#1C1C1C]/85 hover:bg-[#8B5CF6] text-white text-xs sm:text-sm font-medium rounded border border-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{copy.backToBrowse}</span>
          </button>

          <div className="min-w-0">
            <h1 className="text-xs sm:text-base font-semibold text-white truncate">{title}</h1>
            <p className="text-[10px] sm:text-[11px] text-[#B3B3B3] truncate">{video.translatorCredit}</p>
          </div>
        </div>
      </div>

      {/* Resume Playback Toast */}
      {resumedBanner !== null && (
        <div className="absolute top-16 sm:top-20 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 sm:gap-3 max-w-[calc(100vw-1.5rem)] px-3 sm:px-4 py-1.5 sm:py-2 bg-[#1C1C1C]/95 border border-white/15 rounded text-xs sm:text-sm shadow-xl whitespace-nowrap">
          <span className="text-[#B3B3B3]">
            {copy.resumedFrom}{' '}
            <strong className="font-mono-tabular text-white">
              {formatTimecode(resumedBanner)}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              seekToTime(0);
              contentService.clearWatchProgress(video.id);
              onProgressUpdated();
              setResumedBanner(null);
            }}
            className="text-[#8B5CF6] hover:text-white font-semibold transition-colors"
          >
            {copy.startOver}
          </button>
        </div>
      )}

      {/* Main Video Surface */}
      {!showUnifiedPlayer ? (
        <div className="relative w-full h-full flex flex-col items-center justify-center pt-16 pb-4 px-2 sm:px-8 gap-3">
          {embedSrc ? (
            <div className="relative w-full max-w-6xl flex-1 max-h-[78vh] flex items-center justify-center">
              <iframe
                ref={iframeRef}
                src={embedSrc}
                title={title}
                onLoad={() => {
                  try {
                    iframeRef.current?.contentWindow?.postMessage(
                      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                      '*'
                    );
                  } catch {
                    // Ignore cross-origin restrictions
                  }
                }}
                className="w-full h-full aspect-video rounded border border-white/10 bg-[#080808]"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />

              {activeSubtitleText && (
                <div className="pointer-events-none absolute inset-x-3 sm:inset-x-6 bottom-6 sm:bottom-10 [@media(max-height:500px)]:bottom-4 z-20 flex justify-center">
                  <div
                    className={`font-subtitle max-w-[92vw] sm:max-w-[82vw] lg:max-w-4xl text-center px-3 sm:px-4 py-1 sm:py-1.5 rounded font-semibold whitespace-pre-line shadow-lg ${FONT_SIZE_CLASSES[subStyle.fontSize]}`}
                    style={subtitleBoxStyle}
                  >
                    {activeSubtitleText}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center text-sm text-[#B3B3B3] p-8">
              Invalid or unsupported embed URL.
            </div>
          )}

          {video.subtitles.length > 0 && (
            <div className="w-full max-w-6xl bg-[#181818] border border-white/10 rounded px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 z-30">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setEmbedTimerRunning((r) => !r)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#141414] hover:bg-white/10 border border-white/10 rounded text-white"
                >
                  {embedTimerRunning ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{copy.subSyncTimer}</span>
                </button>
                <span className="font-mono-tabular text-white/90 px-1.5">
                  {formatTimecode(Math.max(0, effectiveSubTime))}
                </span>
              </div>

              <div className="flex items-center gap-2">{renderSubtitleControls()}</div>
            </div>
          )}
        </div>
      ) : (
        <div
          ref={stageRef}
          className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden"
          onPointerDown={(e) => {
            lastPointerTypeRef.current = e.pointerType || 'mouse';
          }}
          onClick={() => {
            if (openMenu) {
              setOpenMenu(null);
              return;
            }
            if (lastPointerTypeRef.current === 'touch') {
              if (controlsVisible) {
                setControlsVisible(false);
              } else {
                revealControls();
              }
            } else {
              togglePlay();
            }
          }}
          onDoubleClick={() => {
            if (lastPointerTypeRef.current !== 'touch') {
              void toggleFullscreen();
            }
          }}
        >
          {isYouTube ? (
            <>
              <div
                className="relative flex items-center justify-center overflow-hidden"
                style={
                  ytScaleLayout && !iosNativeYtMode
                    ? {
                        width: ytScaleLayout.displayWidth,
                        height: ytScaleLayout.displayHeight,
                      }
                    : { width: '100%', height: '100%' }
                }
              >
                <div
                  ref={ytMountRef}
                  className={
                    ytScaleLayout && !iosNativeYtMode
                      ? 'pointer-events-none shrink-0'
                      : iosNativeYtMode
                        ? 'w-full h-full max-h-full aspect-video'
                        : 'w-full h-full max-h-full aspect-video pointer-events-none'
                  }
                  style={
                    ytScaleLayout && !iosNativeYtMode
                      ? {
                          width: ytScaleLayout.iframeWidth,
                          height: ytScaleLayout.iframeHeight,
                          transform: `scale(${ytScaleLayout.scale})`,
                          transformOrigin: 'center center',
                        }
                      : undefined
                  }
                />
              </div>
              {/* Transparent click/gesture surface covering YouTube iframe for unified controls (disabled in iOS native mode so user can open AVPlayer fullscreen directly) */}
              {!iosNativeYtMode && <div className="absolute inset-0 z-10" />}
              {iosNativeYtMode && (
                <div className="absolute bottom-6 inset-x-4 z-30 flex flex-col items-center gap-2.5 pointer-events-none">
                  <p className="text-[11px] sm:text-xs text-white/90 bg-[#080808]/85 px-3.5 py-1.5 rounded border border-white/15 text-center backdrop-blur-sm">
                    {copy.iosNativeHint}
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      persistProgress();
                      setIosNativeYtMode(false);
                    }}
                    className="pointer-events-auto px-4 py-2 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-xs font-semibold rounded shadow-xl transition-colors"
                  >
                    {copy.iosNativeBack}
                  </button>
                </div>
              )}
            </>
          ) : (
            <video
              ref={videoRef}
              playsInline
              x-webkit-airplay="allow"
              controlsList="nodownload"
              poster={video.heroBannerUrl || video.thumbnailUrl}
              onLoadedMetadata={handleLoadedMetadata}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                persistProgress();
              }}
              onTimeUpdate={() => {
                const el = videoRef.current;
                if (!el) return;
                setCurrentTime(el.currentTime);
                if (el.buffered.length > 0) {
                  setBufferedEnd(el.buffered.end(el.buffered.length - 1));
                }
              }}
              onError={() =>
                setMediaError('Unable to play this video source. Please verify the video URL.')
              }
              className={`w-full h-full max-h-full ${
                fillScreen ? 'object-cover' : 'object-contain'
              }`}
            >
              {video.subtitles.map((track) => (
                <track
                  key={track.id}
                  data-track-id={track.id}
                  kind="subtitles"
                  srcLang={track.lang}
                  label={track.label}
                  default={track.id === activeTrackId}
                  src={
                    track.content
                      ? `/api/subtitles/${encodeURIComponent(video.id)}/${encodeURIComponent(track.id)}.vtt`
                      : track.url
                  }
                />
              ))}
            </video>
          )}

          {/* Center Play Overlay when Paused (or Loading YT Ready) */}
          {!isPlaying && !mediaError && !iosNativeYtMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              aria-label={copy.play}
              className="absolute z-20 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 hover:bg-white text-[#080808] flex items-center justify-center shadow-2xl transition-transform duration-150 hover:scale-105"
            >
              {isBuffering ? (
                <div className="w-7 h-7 border-2 border-[#080808] border-t-transparent rounded-full animate-spin" />
              ) : (
                <Play className="w-8 h-8 fill-[#080808] ml-1" />
              )}
            </button>
          )}

          {/* Media Error Fallback */}
          {mediaError && (
            <div className="absolute inset-x-4 max-w-md mx-auto bg-[#1C1C1C] border border-white/15 rounded p-6 text-center space-y-3 z-20">
              <p className="text-sm text-white font-medium">{mediaError}</p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void exitAllFullscreen().finally(() => onBack());
                }}
                className="px-4 py-2 bg-[#8B5CF6] text-white text-xs font-semibold rounded"
              >
                {copy.backToBrowse}
              </button>
            </div>
          )}

          {/* Official-Style Synced Subtitle Overlay (MP4, HLS & YouTube) */}
          {activeSubtitleText && !iosNativeYtMode && (
            <div
              style={{
                transform: 'translate3d(0, 0, 0)',
                WebkitTransform: 'translate3d(0, 0, 0)',
              }}
              className={`pointer-events-none absolute inset-x-3 sm:inset-x-6 z-30 flex justify-center transition-[bottom] duration-200 ${
                controlsVisible
                  ? isRotatedFullscreen
                    ? 'bottom-16'
                    : 'bottom-20 sm:bottom-24 [@media(max-height:500px)]:bottom-16'
                  : isRotatedFullscreen
                    ? 'bottom-6'
                    : 'bottom-6 sm:bottom-10 [@media(max-height:500px)]:bottom-5'
              }`}
            >
              <div
                className={`font-subtitle max-w-[92%] sm:max-w-[82%] lg:max-w-4xl text-center px-3 sm:px-4 py-1 sm:py-1.5 rounded font-semibold whitespace-pre-line shadow-lg ${FONT_SIZE_CLASSES[subStyle.fontSize]}`}
                style={subtitleBoxStyle}
              >
                {activeSubtitleText}
              </div>
            </div>
          )}

          {/* Bottom Controls Bar */}
          {!iosNativeYtMode && (
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={revealControls}
            style={{
              transform: 'translate3d(0, 0, 0)',
              WebkitTransform: 'translate3d(0, 0, 0)',
            }}
            className={`absolute bottom-0 inset-x-0 z-40 px-3 sm:px-8 pt-8 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-6 bg-gradient-to-t from-[#080808]/95 via-[#080808]/70 to-transparent transition-opacity duration-200 ${
              controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {/* Seek Bar (Pointer-normalized so it works identically in portrait and 90deg CSS landscape) */}
            <div
              ref={seekBarRef}
              role="slider"
              tabIndex={0}
              aria-label="Seek video position"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration || 100)}
              aria-valuenow={Math.round(currentTime)}
              onPointerDown={(e) => {
                e.stopPropagation();
                isSeekingRef.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // iOS Safari may throw NotFoundError on synthetic touch pointers
                }
                seekFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!isSeekingRef.current) return;
                seekFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (!isSeekingRef.current) return;
                isSeekingRef.current = false;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                isSeekingRef.current = false;
              }}
              className="relative flex items-center py-2 mb-1.5 sm:mb-2 cursor-pointer touch-none"
            >
              <div className="relative w-full h-1.5 bg-white/25 rounded-full overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-white/35"
                  style={{ width: `${bufferedPercent}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-[#8B5CF6]"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Control Buttons Row */}
            <div className="flex items-center justify-between gap-1 sm:gap-4">
              {/* Left Controls */}
              <div className="flex items-center gap-0.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="p-1.5 sm:p-2 hover:text-[#8B5CF6] transition-colors shrink-0"
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  aria-label="Rewind 10 seconds"
                  className="hidden sm:inline-flex p-2 hover:text-[#8B5CF6] transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  aria-label="Forward 10 seconds"
                  className="hidden sm:inline-flex p-2 hover:text-[#8B5CF6] transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                {/* Volume */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    className="p-1.5 sm:p-2 hover:text-[#8B5CF6] transition-colors"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-5 h-5" />
                    ) : (
                      <Volume2 className="w-5 h-5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="Volume"
                    className="hidden sm:block w-20 accent-[#8B5CF6] cursor-pointer"
                  />
                </div>

                {/* Timecode */}
                <span className="text-[11px] sm:text-sm font-mono-tabular text-white/90 ml-0.5 sm:ml-1 whitespace-nowrap">
                  {formatTimecode(currentTime)}
                  <span className="hidden md:inline text-[#B3B3B3]">
                    {' '}
                    / {formatTimecode(duration)}
                  </span>
                </span>
              </div>

              {/* Right Controls */}
              <div className="relative flex items-center gap-0.5 sm:gap-2 shrink-0">
                {renderSubtitleControls()}

                {/* Video Quality / Resolution */}
                {qualityOptions.length > 0 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((prev) => (prev === 'quality' ? null : 'quality'))
                      }
                      aria-label={copy.quality}
                      title={copy.quality}
                      className={`inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded text-[11px] sm:text-xs font-mono-tabular transition-colors ${
                        openMenu === 'quality'
                          ? 'text-[#8B5CF6] bg-[#8B5CF6]/15'
                          : 'text-[#B3B3B3] hover:text-white'
                      }`}
                    >
                      <Settings className="w-4 h-4 shrink-0" />
                      <span>{qualityButtonLabel}</span>
                    </button>

                    {openMenu === 'quality' && (
                      <div className="absolute bottom-11 right-0 w-48 max-w-[calc(100vw-1.5rem)] max-h-[60vh] overflow-y-auto bg-[#181818] border border-white/15 rounded shadow-2xl py-1 z-40">
                        <div className="px-3 py-1.5 text-[11px] font-semibold text-[#B3B3B3] border-b border-white/10 flex items-center justify-between gap-2">
                          <span>{copy.quality}</span>
                          {actualQualityLabel && (
                            <span className="font-mono-tabular text-[10px] text-white/80">
                              {copy.qualityPlaying}: {actualQualityLabel}
                            </span>
                          )}
                        </div>
                        {qualityOptions.map((opt) => {
                          const isSelected = activeQualityId === opt.id;
                          const displayLabel =
                            opt.id === 'auto' && actualQualityLabel
                              ? `${opt.label} (${actualQualityLabel})`
                              : opt.label;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleQualityChange(opt)}
                              className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                                isSelected
                                  ? 'text-[#8B5CF6] font-semibold bg-white/5'
                                  : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                              }`}
                            >
                              <span className="truncate">{displayLabel}</span>
                              {isSelected && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Playback Speed */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu((prev) => (prev === 'speed' ? null : 'speed'))
                    }
                    aria-label={copy.speed}
                    className="inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded text-[11px] sm:text-xs font-mono-tabular text-[#B3B3B3] hover:text-white transition-colors"
                  >
                    <Gauge className="w-4 h-4 shrink-0" />
                    <span>{playbackRate}x</span>
                  </button>

                  {openMenu === 'speed' && (
                    <div className="absolute bottom-11 right-0 w-28 max-w-[calc(100vw-1.5rem)] bg-[#181818] border border-white/15 rounded shadow-2xl py-1 z-40">
                      {PLAYBACK_RATES.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => handleSpeedChange(rate)}
                          className={`w-full text-left px-3 py-1.5 text-xs font-mono-tabular transition-colors ${
                            playbackRate === rate
                              ? 'text-[#8B5CF6] font-semibold bg-white/5'
                              : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Edge-to-Edge Fill / Fit Toggle (just like YouTube pinch-to-fill) */}
                {effectiveFullscreen && (
                  <button
                    type="button"
                    onClick={() => setFillScreen((f) => !f)}
                    aria-label={fillScreen ? copy.fitScreen : copy.fillScreen}
                    title={fillScreen ? copy.fitScreen : copy.fillScreen}
                    className={`p-1.5 sm:p-2 rounded transition-colors ${
                      fillScreen
                        ? 'text-[#8B5CF6] bg-[#8B5CF6]/15'
                        : 'text-[#B3B3B3] hover:text-white'
                    }`}
                  >
                    <Scan className="w-4 h-4" />
                  </button>
                )}

                {/* Picture-in-Picture (MP4/HLS) */}
                {pipSupported && (
                  <button
                    type="button"
                    onClick={togglePip}
                    aria-label="Picture in Picture"
                    className="p-1.5 sm:p-2 text-[#B3B3B3] hover:text-white transition-colors"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                )}

                {/* Fullscreen (native iOS AVPlayer on iOS; landscape fullscreen on Android/Desktop) */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={effectiveFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  className="p-1.5 sm:p-2 text-[#B3B3B3] hover:text-white transition-colors"
                >
                  {effectiveFullscreen ? (
                    <Minimize className="w-5 h-5" />
                  ) : (
                    <Maximize className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>
          </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
};
