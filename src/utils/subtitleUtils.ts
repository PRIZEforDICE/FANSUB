export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

/**
 * Converts SRT subtitle text into standard WebVTT format.
 * Handles CRLF/LF, comma decimal separators, and strips numeric cue indices.
 */
export function srtToVtt(srtContent: string): string {
  const normalized = srtContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) {
    return 'WEBVTT\n\n';
  }

  if (normalized.startsWith('WEBVTT')) {
    return normalized;
  }

  const blocks = normalized.split(/\n{2,}/);
  const vttBlocks: string[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    if (lines.length === 0) continue;

    // Skip optional numeric cue index line
    let timeLineIdx = 0;
    if (/^\d+$/.test(lines[0].trim()) && lines.length > 1) {
      timeLineIdx = 1;
    }

    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes('-->')) {
      continue;
    }

    const vttTimeLine = timeLine.replace(
      /(\d{1,2}:\d{2}:\d{2}),(\d{3})/g,
      '$1.$2'
    ).replace(
      /(\d{2}:\d{2}),(\d{3})/g,
      '00:$1.$2'
    );

    const cueLines = lines.slice(timeLineIdx + 1).join('\n');
    if (cueLines.trim()) {
      vttBlocks.push(`${vttTimeLine}\n${cueLines}`);
    }
  }

  return `WEBVTT\n\n${vttBlocks.join('\n\n')}\n`;
}

function parseTimestampToSeconds(raw: string): number {
  const cleaned = raw.trim().replace(',', '.').split(' ')[0];
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;

  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] ?? 0;
}

/**
 * Parses either SRT or WebVTT content into timed SubtitleCue objects for custom cinematic rendering.
 */
export function parseSubtitleCues(rawContent: string): SubtitleCue[] {
  const vtt = srtToVtt(rawContent);
  const body = vtt.replace(/^WEBVTT[^\n]*\n+/, '').trim();
  if (!body) return [];

  const blocks = body.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const [startRaw, endRaw] = lines[arrowIdx].split('-->');
    if (!startRaw || !endRaw) continue;

    const start = parseTimestampToSeconds(startRaw);
    const end = parseTimestampToSeconds(endRaw);
    const text = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/\{\\[^}]+\}/g, '')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (text && end > start) {
      cues.push({ start, end, text });
    }
  }

  return cues;
}

/**
 * Validates whether a media or external URL uses a safe scheme (http, https, or root-relative path).
 */
export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Extracts a YouTube video ID from standard watch, share, embed, shorts, or live URLs.
 */
export function extractYouTubeVideoId(url: string): string | null {
  const trimmed = url.trim();
  if (!isSafeMediaUrl(trimmed)) return null;

  try {
    const parsed = new URL(trimmed, 'https://example.com');
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return id || null;
    }

    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')
      ) {
        return parts[1] || null;
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Converts YouTube or Vimeo watch/share URLs into safe embed URLs when sourceType === 'embed'.
 */
export function resolveEmbedUrl(url: string): string {
  const trimmed = url.trim();
  if (!isSafeMediaUrl(trimmed)) return '';

  const originParam =
    typeof window !== 'undefined' && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';

  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?rel=0&modestbranding=1&playsinline=1&cc_load_policy=0&enablejsapi=1${originParam}`;
  }

  try {
    const parsed = new URL(trimmed, 'https://example.com');
    const host = parsed.hostname.toLowerCase();

    if (host.includes('vimeo.com') && !host.includes('player.vimeo.com')) {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (id) return `https://player.vimeo.com/video/${encodeURIComponent(id)}`;
    }

    return trimmed;
  } catch {
    return trimmed;
  }
}

export function formatTimecode(seconds: number, fps = 30): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00:00:00';
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const fractional = Math.max(0, seconds - totalSeconds);
  const frames = Math.min(fps - 1, Math.max(0, Math.floor(fractional * fps)));

  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}
