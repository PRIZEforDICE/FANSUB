import crypto from 'crypto';
import type { Request, Response } from 'express';
import zlib from 'zlib';

export interface CachedArtifact {
  raw: Buffer;
  gzip: Buffer;
  br: Buffer;
  etag: string;
  contentType: string;
  createdAt: number;
}

interface CacheEntry {
  artifact: CachedArtifact;
  freshUntil: number;
  staleUntil: number;
}

const MAX_SUBTITLE_CACHE_ENTRIES = 400;
const libraryCacheKey = 'public:library';
const responseCache = new Map<string, CacheEntry>();
const subtitleCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<CachedArtifact>>();

function buildArtifact(payload: string | Buffer, contentType: string): CachedArtifact {
  const raw = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'utf8');
  const etag = `"${crypto.createHash('sha1').update(raw).digest('base64url')}"`;
  const gzip = zlib.gzipSync(raw, { level: 6 });
  const br = zlib.brotliCompressSync(raw, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
    },
  });

  return {
    raw,
    gzip,
    br,
    etag,
    contentType,
    createdAt: Date.now(),
  };
}

export async function singleFlight<T>(
  map: Map<string, Promise<T>>,
  key: string,
  loader: () => Promise<T>
): Promise<T> {
  const existing = map.get(key);
  if (existing) {
    return existing;
  }
  const promise = loader().finally(() => {
    map.delete(key);
  });
  map.set(key, promise);
  return promise;
}

export function sendCachedArtifact(
  req: Request,
  res: Response,
  artifact: CachedArtifact,
  cacheControl: string
): void {
  res.setHeader('Content-Type', artifact.contentType);
  res.setHeader('ETag', artifact.etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding');

  const ifNoneMatch = req.headers['if-none-match'];
  if (ifNoneMatch && ifNoneMatch === artifact.etag) {
    res.status(304).end();
    return;
  }

  const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
  if (acceptEncoding.includes('br')) {
    res.setHeader('Content-Encoding', 'br');
    res.send(artifact.br);
    return;
  }
  if (acceptEncoding.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.send(artifact.gzip);
    return;
  }
  res.send(artifact.raw);
}

export async function getOrLoadLibraryArtifact(
  loader: () => Promise<string>
): Promise<CachedArtifact> {
  const now = Date.now();
  const cached = responseCache.get(libraryCacheKey);
  if (cached && now < cached.freshUntil) {
    return cached.artifact;
  }

  // If stale copy exists, trigger background refresh once and return stale immediately
  if (cached && now < cached.staleUntil) {
    if (!inflightRequests.has(libraryCacheKey)) {
      void singleFlight(inflightRequests, libraryCacheKey, async () => {
        const json = await loader();
        const artifact = buildArtifact(json, 'application/json; charset=utf-8');
        const ts = Date.now();
        responseCache.set(libraryCacheKey, {
          artifact,
          freshUntil: ts + 30_000,
          staleUntil: ts + 300_000,
        });
        return artifact;
      }).catch(() => undefined);
    }
    return cached.artifact;
  }

  try {
    return await singleFlight(inflightRequests, libraryCacheKey, async () => {
      const json = await loader();
      const artifact = buildArtifact(json, 'application/json; charset=utf-8');
      const ts = Date.now();
      responseCache.set(libraryCacheKey, {
        artifact,
        freshUntil: ts + 30_000,
        staleUntil: ts + 300_000,
      });
      return artifact;
    });
  } catch (err) {
    if (cached) {
      return cached.artifact;
    }
    throw err;
  }
}

export async function getOrLoadSubtitleArtifact(
  key: string,
  loader: () => Promise<string | null>
): Promise<CachedArtifact | null> {
  const now = Date.now();
  const cached = subtitleCache.get(key);
  if (cached && now < cached.freshUntil) {
    return cached.artifact;
  }

  const inflightKey = `sub:${key}`;
  const existingInflight = inflightRequests.get(inflightKey);
  if (existingInflight) {
    return existingInflight;
  }

  try {
    const promise = (async () => {
      const vtt = await loader();
      if (vtt === null) {
        throw new Error('SUBTITLE_NOT_FOUND');
      }
      const artifact = buildArtifact(vtt, 'text/vtt; charset=utf-8');
      if (subtitleCache.size >= MAX_SUBTITLE_CACHE_ENTRIES) {
        const oldestKey = subtitleCache.keys().next().value;
        if (oldestKey) subtitleCache.delete(oldestKey);
      }
      const ts = Date.now();
      subtitleCache.set(key, {
        artifact,
        freshUntil: ts + 300_000,
        staleUntil: ts + 900_000,
      });
      return artifact;
    })().finally(() => {
      inflightRequests.delete(inflightKey);
    });

    inflightRequests.set(inflightKey, promise);
    return await promise;
  } catch (err) {
    if (err instanceof Error && err.message === 'SUBTITLE_NOT_FOUND') {
      return null;
    }
    if (cached) {
      return cached.artifact;
    }
    throw err;
  }
}

export function invalidateAllCaches(): void {
  responseCache.clear();
  subtitleCache.clear();
}
