import 'dotenv/config';
import express from 'express';
import path from 'path';
import {
  createAdminSessionToken,
  extractBearerToken,
  hashPasswordWithSalt,
  requireAdmin,
  verifyAdminCredentials,
  verifyAdminSessionToken,
} from './server/auth.ts';
import {
  getOrLoadLibraryArtifact,
  getOrLoadSubtitleArtifact,
  invalidateAllCaches,
  sendCachedArtifact,
} from './server/cache.ts';
import { getRepositoryFallbackReason, getVideoRepository } from './server/repositories/index.ts';
import {
  validateCategoriesPayload,
  validateSettingsPayload,
  validateVideoPayload,
} from './server/validation.ts';
import { srtToVtt } from './src/utils/subtitleUtils.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const repo = getVideoRepository();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, provider: repo.providerName });
  });

  // Public content library (cached, pre-compressed, single-flight, lightweight subtitle metadata)
  app.get('/api/library', async (req, res) => {
    try {
      const artifact = await getOrLoadLibraryArtifact(async () => {
        const [videos, categories, settings] = await Promise.all([
          repo.listPublishedVideos(),
          repo.listCategories(),
          repo.getSiteSettings(),
        ]);

        // Strip bulky inline subtitle text from the library listing so initial loads stay < 5KB
        const lightweightVideos = videos.map((v) => ({
          ...v,
          subtitles: v.subtitles.map((s) => ({
            id: s.id,
            lang: s.lang,
            label: s.label,
            format: s.format,
            url:
              s.url ||
              `/api/subtitles/${encodeURIComponent(v.id)}/${encodeURIComponent(s.id)}.vtt`,
          })),
        }));

        return JSON.stringify({ videos: lightweightVideos, categories, settings });
      });

      sendCachedArtifact(req, res, artifact, 'public, max-age=30, stale-while-revalidate=120');
    } catch (err) {
      console.error('Failed to load library:', err);
      const detail = err instanceof Error ? err.message : 'Unable to load video library.';
      res.status(500).json({ error: detail });
    }
  });

  // Subtitle track endpoint (serves VTT or auto-converts SRT -> WebVTT, cached & compressed)
  app.get('/api/subtitles/:videoId/:trackId.vtt', async (req, res) => {
    try {
      const { videoId, trackId } = req.params;
      const cacheKey = `${videoId}:${trackId}`;
      const token = extractBearerToken(req);
      const isAdmin = Boolean(token && verifyAdminSessionToken(token));

      if (!isAdmin) {
        const artifact = await getOrLoadSubtitleArtifact(cacheKey, async () => {
          const video = await repo.getVideoById(videoId);
          if (!video || video.status !== 'published') {
            return null;
          }
          const track = video.subtitles.find((s) => s.id === trackId);
          if (!track || !track.content) {
            return null;
          }
          return srtToVtt(track.content);
        });

        if (!artifact) {
          res.status(404).send('Subtitle not found');
          return;
        }
        sendCachedArtifact(req, res, artifact, 'public, max-age=300, stale-while-revalidate=600');
        return;
      }

      const video = await repo.getVideoById(videoId);
      const track = video?.subtitles.find((s) => s.id === trackId);
      if (!video || !track || !track.content) {
        res.status(404).send('Subtitle not found');
        return;
      }
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(srtToVtt(track.content));
    } catch (err) {
      console.error('Subtitle endpoint error:', err);
      res.status(500).send('Unable to serve subtitle');
    }
  });

  // Admin authentication status
  app.get('/api/admin/auth-status', async (req, res) => {
    try {
      const envManaged = Boolean(process.env.ADMIN_PASSWORD?.trim());
      const record = envManaged ? null : await repo.getAdminAuthRecord();
      if (envManaged) {
        await repo.getSiteSettings();
      }
      const needsSetup = !envManaged && !record;
      const token = extractBearerToken(req);
      const authenticated = Boolean(token && verifyAdminSessionToken(token));

      res.json({
        needsSetup,
        envManaged,
        authenticated,
        backendProvider: repo.providerName,
        fallbackReason: getRepositoryFallbackReason(),
      });
    } catch (err) {
      console.error('Auth status error:', err);
      res.status(500).json({ error: 'Unable to check auth status.' });
    }
  });

  // One-time first-run admin setup when ADMIN_PASSWORD env var is not configured
  app.post('/api/admin/setup', async (req, res) => {
    try {
      if (process.env.ADMIN_PASSWORD?.trim()) {
        res.status(403).json({ error: 'Admin password is managed by server environment configuration.' });
        return;
      }
      const existing = await repo.getAdminAuthRecord();
      if (existing) {
        res.status(409).json({ error: 'Admin account has already been initialized.' });
        return;
      }
      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const hashed = hashPasswordWithSalt(password);
      await repo.saveAdminAuthRecord({
        ...hashed,
        updatedAt: new Date().toISOString(),
      });

      const token = createAdminSessionToken();
      res.status(201).json({ token });
    } catch (err) {
      console.error('Admin setup error:', err);
      res.status(500).json({ error: 'Unable to initialize admin credentials.' });
    }
  });

  // Admin login
  app.post('/api/admin/login', async (req, res) => {
    try {
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) {
        res.status(400).json({ error: 'Password is required.' });
        return;
      }

      const result = await verifyAdminCredentials(repo, password);
      if (result.needsSetup) {
        res.status(409).json({ error: 'Admin password must be initialized first.' });
        return;
      }
      if (!result.ok) {
        res.status(401).json({ error: 'Invalid admin password.' });
        return;
      }

      const token = createAdminSessionToken();
      res.json({ token });
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  app.post('/api/admin/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // Protected Admin routes
  app.get('/api/admin/data', requireAdmin, async (_req, res) => {
    try {
      const [videos, categories, settings] = await Promise.all([
        repo.listAllVideos(),
        repo.listCategories(),
        repo.getSiteSettings(),
      ]);
      res.json({ videos, categories, settings });
    } catch (err) {
      console.error('Admin data fetch error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to load admin data.';
      res.status(500).json({ error: `Unable to load admin data: ${detail}` });
    }
  });

  app.post('/api/admin/videos', requireAdmin, async (req, res) => {
    try {
      const parsed = validateVideoPayload(req.body ?? {});
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const created = await repo.createVideo(parsed.value);
      invalidateAllCaches();
      res.status(201).json({ video: created });
    } catch (err) {
      console.error('Create video error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to create video.';
      res.status(500).json({ error: detail });
    }
  });

  app.put('/api/admin/videos/:id', requireAdmin, async (req, res) => {
    try {
      const existing = await repo.getVideoById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      const parsed = validateVideoPayload(req.body ?? {}, existing);
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const updated = await repo.updateVideo(existing.id, parsed.value);
      invalidateAllCaches();
      res.json({ video: updated });
    } catch (err) {
      console.error('Update video error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to update video.';
      res.status(500).json({ error: detail });
    }
  });

  app.delete('/api/admin/videos/:id', requireAdmin, async (req, res) => {
    try {
      const ok = await repo.deleteVideo(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      invalidateAllCaches();
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete video error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to delete video.';
      res.status(500).json({ error: detail });
    }
  });

  app.post('/api/admin/videos/reorder', requireAdmin, async (req, res) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.filter((id: unknown): id is string => typeof id === 'string')
        : null;
      if (!orderedIds) {
        res.status(400).json({ error: 'orderedIds array is required.' });
        return;
      }
      const videos = await repo.reorderVideos(orderedIds);
      invalidateAllCaches();
      res.json({ videos });
    } catch (err) {
      console.error('Reorder videos error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to reorder videos.';
      res.status(500).json({ error: detail });
    }
  });

  app.put('/api/admin/categories', requireAdmin, async (req, res) => {
    try {
      const categories = validateCategoriesPayload(req.body?.categories);
      if (!categories) {
        res.status(400).json({ error: 'Valid categories array is required.' });
        return;
      }
      const saved = await repo.saveCategories(categories);
      invalidateAllCaches();
      res.json({ categories: saved });
    } catch (err) {
      console.error('Save categories error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to save categories.';
      res.status(500).json({ error: detail });
    }
  });

  app.put('/api/admin/settings', requireAdmin, async (req, res) => {
    try {
      const current = await repo.getSiteSettings();
      const next = validateSettingsPayload(req.body?.settings, current);
      if (!next) {
        res.status(400).json({ error: 'Invalid settings payload.' });
        return;
      }
      const saved = await repo.saveSiteSettings(next);
      invalidateAllCaches();
      res.json({ settings: saved });
    } catch (err) {
      console.error('Save settings error:', err);
      const detail = err instanceof Error ? err.message : 'Unable to save settings.';
      res.status(500).json({ error: detail });
    }
  });

  // Static media & Vite middleware
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FANSUB by PRIZE FOR DICE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
