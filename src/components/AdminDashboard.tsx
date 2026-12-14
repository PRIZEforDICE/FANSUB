import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit3,
  Film,
  FolderKanban,
  Lock,
  LogOut,
  Plus,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { ApiError, contentService, setAdminToken } from '../services/contentService';
import {
  AdminAuthStatus,
  CategoryItem,
  SiteSettings,
  SubtitleTrack,
  VideoItem,
  VideoSourceType,
  VideoStatus,
} from '../types/fansub';
import { parseSubtitleCues } from '../utils/subtitleUtils';

interface AdminDashboardProps {
  onExit: () => void;
  onLibraryChanged: () => void;
}

type AdminTab = 'videos' | 'categories' | 'settings';

const COVER_PRESETS = [
  {
    label: 'Concert Stage (Purple Spotlight)',
    url: '/src/assets/images/hero_dice_concert_showcase_1797256121049.jpg',
  },
  {
    label: 'Recording Studio Console',
    url: '/src/assets/images/cover_behind_the_scenes_studio_1797256120437.jpg',
  },
  {
    label: 'Dance Practice Studio',
    url: '/src/assets/images/cover_dance_practice_rehearsal_1797256121265.jpg',
  },
  {
    label: 'Broadcast Interview Lounge',
    url: '/src/assets/images/cover_interview_lounge_session_1797256121835.jpg',
  },
  {
    label: 'Cube Variety Stage Set',
    url: '/src/assets/images/cover_variety_stage_set_1797256121329.jpg',
  },
  {
    label: 'Acoustic Loft Piano',
    url: '/src/assets/images/cover_special_acoustic_live_1797256123352.jpg',
  },
];

function createEmptyVideoDraft(defaultCategory: string, nextOrder: number): Partial<VideoItem> {
  const nowDate = new Date().toISOString().slice(0, 10);
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);

  return {
    title: '',
    titleTh: '',
    description: '',
    descriptionTh: '',
    thumbnailUrl: COVER_PRESETS[0].url,
    heroBannerUrl: '',
    videoUrl: '/media/dice-stage-showcase.mp4',
    sourceType: 'mp4',
    releaseYear: new Date().getFullYear(),
    releaseDate: nowDate,
    durationLabel: '05:00',
    durationSeconds: 300,
    category: defaultCategory,
    categories: [defaultCategory],
    subtitles: [
      {
        id: `sub-en-${Date.now()}`,
        lang: 'en',
        label: 'ENG SUB',
        format: 'srt',
        content: '',
      },
    ],
    originalCredit: 'DICE Official',
    translatorCredit: 'Translated & Subtitled by PRIZE FOR DICE',
    isFansubOriginal: true,
    isHero: false,
    isFeatured: true,
    isNew: true,
    status: 'published',
    publishAt: nowLocal,
    displayOrder: nextOrder,
  };
}

function isoToDatetimeLocal(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return new Date().toISOString().slice(0, 16);
  const offset = new Date(ms).getTimezoneOffset() * 60000;
  return new Date(ms - offset).toISOString().slice(0, 16);
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onExit,
  onLibraryChanged,
}) => {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('videos');
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [settings, setSettings] = useState<SiteSettings>({
    prizeForDiceUrl: 'https://prizefordice.com',
    contactEmail: 'fansub@prizefordice.com',
    platformTagline: 'A fan-made subtitle platform by PRIZE FOR DICE.',
  });
  const [loadingData, setLoadingData] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Video Editor State
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [draftVideo, setDraftVideo] = useState<Partial<VideoItem> | null>(null);
  const [savingVideo, setSavingVideo] = useState(false);

  // New Category Draft
  const [newCatName, setNewCatName] = useState('');
  const [newCatNameTh, setNewCatNameTh] = useState('');

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleAdminApiError = useCallback((err: unknown, fallbackMsg: string, inModal = false) => {
    if (err instanceof ApiError && err.status === 401) {
      setAdminToken(null);
      setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
      setAuthError('Session expired (server restarted). Please sign in again — your form draft is preserved.');
      return;
    }
    const msg = err instanceof Error ? err.message : fallbackMsg;
    if (inModal) {
      setModalError(msg);
    } else {
      setErrorBanner(msg);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    setLoadingData(true);
    setErrorBanner(null);
    try {
      const data = await contentService.fetchAdminData();
      setVideos(data.videos);
      setCategories(data.categories);
      setSettings(data.settings);
    } catch (err) {
      handleAdminApiError(err, 'Unable to load admin data');
    } finally {
      setLoadingData(false);
    }
  }, [handleAdminApiError]);

  const checkAuth = useCallback(async () => {
    try {
      const status = await contentService.getAdminAuthStatus();
      setAuthStatus(status);
      if (status.authenticated) {
        await loadAdminData();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to verify admin status');
    }
  }, [loadAdminData]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput.length < 8) {
      setAuthError('Password must be at least 8 characters.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await contentService.setupAdmin(passwordInput);
      setPasswordInput('');
      setConfirmPasswordInput('');
      await checkAuth();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      await contentService.loginAdmin(passwordInput);
      setPasswordInput('');
      await checkAuth();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await contentService.logoutAdmin();
    setVideos([]);
    await checkAuth();
  };

  const openCreateModal = () => {
    setModalError(null);
    setEditingVideoId(null);
    setDraftVideo(
      createEmptyVideoDraft(categories[0]?.name ?? 'DICE Content', videos.length + 1)
    );
  };

  const openEditModal = (video: VideoItem) => {
    setModalError(null);
    setEditingVideoId(video.id);
    setDraftVideo({
      ...video,
      publishAt: isoToDatetimeLocal(video.publishAt),
      subtitles: video.subtitles.map((s) => ({ ...s })),
    });
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftVideo) return;
    setSavingVideo(true);
    setErrorBanner(null);
    setModalError(null);

    try {
      const payload: Partial<VideoItem> = {
        ...draftVideo,
        publishAt: draftVideo.publishAt
          ? new Date(draftVideo.publishAt).toISOString()
          : new Date().toISOString(),
      };

      if (editingVideoId) {
        await contentService.updateVideo(editingVideoId, payload);
        showToast('Video updated.');
      } else {
        await contentService.createVideo(payload);
        showToast('New video created.');
      }
      setDraftVideo(null);
      setEditingVideoId(null);
      await loadAdminData();
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Failed to save video', true);
    } finally {
      setSavingVideo(false);
    }
  };

  const handleDeleteVideo = async (id: string) => {
    try {
      await contentService.deleteVideo(id);
      showToast('Video deleted.');
      await loadAdminData();
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Failed to delete video');
    }
  };

  const handleToggleQuickFlag = async (
    video: VideoItem,
    field: 'status' | 'isHero' | 'isFeatured'
  ) => {
    try {
      if (field === 'status') {
        const nextStatus: VideoStatus = video.status === 'published' ? 'draft' : 'published';
        await contentService.updateVideo(video.id, { status: nextStatus });
      } else {
        await contentService.updateVideo(video.id, { [field]: !video[field] });
      }
      await loadAdminData();
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Update failed');
    }
  };

  const handleMoveVideo = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= videos.length) return;
    const reordered = [...videos];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setVideos(reordered);
    try {
      await contentService.reorderVideos(reordered.map((v) => v.id));
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Reorder failed');
      await loadAdminData();
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const next: CategoryItem[] = [
      ...categories,
      {
        id: `cat-${slug}-${Date.now()}`,
        slug,
        name,
        nameTh: newCatNameTh.trim() || name,
        displayOrder: categories.length + 1,
      },
    ];
    try {
      const saved = await contentService.saveCategories(next);
      setCategories(saved);
      setNewCatName('');
      setNewCatNameTh('');
      showToast('Category added.');
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Failed to save category');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    const next = categories
      .filter((c) => c.id !== id)
      .map((c, idx) => ({ ...c, displayOrder: idx + 1 }));
    try {
      const saved = await contentService.saveCategories(next);
      setCategories(saved);
      showToast('Category removed.');
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Failed to remove category');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = await contentService.saveSettings(settings);
      setSettings(saved);
      showToast('Site settings saved.');
      onLibraryChanged();
    } catch (err) {
      handleAdminApiError(err, 'Failed to save settings');
    }
  };

  // Authentication Gate Screen
  if (!authStatus || !authStatus.authenticated) {
    return (
      <div className="min-h-screen bg-[#141414] text-white flex flex-col">
        <header className="border-b border-white/10 bg-[#080808] px-4 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/FANSUBW_defc7eb3.png"
              alt="PRIZE FOR DICE | FANSUB"
              className="h-6 w-auto"
              referrerPolicy="no-referrer"
            />
            <span className="text-xs font-medium text-[#B3B3B3]">Admin Console</span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#B3B3B3] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Streaming</span>
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#1C1C1C] border border-white/10 rounded-md p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="w-10 h-10 rounded bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 flex items-center justify-center text-[#8B5CF6]">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-bold text-white">
                {authStatus?.needsSetup ? 'Initialize Admin Access' : 'Admin Sign In'}
              </h1>
              <p className="text-sm text-[#B3B3B3]">
                {authStatus?.needsSetup
                  ? 'Set the server-side administrator password for managing FANSUB videos, subtitles, and hero banners.'
                  : 'Enter your administrator password to manage content, subtitles, and scheduling.'}
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded bg-red-500/15 border border-red-500/30 text-xs sm:text-sm text-red-200">
                {authError}
              </div>
            )}

            {authStatus?.needsSetup ? (
              <form onSubmit={handleSetup} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#B3B3B3]">
                    New Admin Password (min. 8 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                    placeholder="Create a strong password"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#B3B3B3]">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                    placeholder="Repeat password"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-2.5 bg-[#8B5CF6] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold rounded transition-colors"
                >
                  {authSubmitting ? 'Saving...' : 'Claim Admin Access'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#B3B3B3]">
                    Admin Password
                  </label>
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                    placeholder="Enter admin password"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authSubmitting || !authStatus}
                  className="w-full py-2.5 bg-[#8B5CF6] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold rounded transition-colors"
                >
                  {authSubmitting ? 'Verifying...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  const publishedCount = videos.filter((v) => v.status === 'published').length;
  const draftOrScheduledCount = videos.filter(
    (v) => v.status === 'draft' || Date.parse(v.publishAt) > Date.now()
  ).length;
  const heroCount = videos.filter((v) => v.isHero).length;

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      {/* Admin Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080808]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#B3B3B3] hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back to Browse</span>
            </button>
            <span className="text-white/20">/</span>
            <h1 className="text-sm sm:text-base font-semibold text-white">
              FANSUB Content Studio
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {statusMessage && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                {statusMessage}
              </span>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-xs sm:text-sm font-semibold rounded transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Video</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#1C1C1C] hover:bg-white/10 text-[#B3B3B3] hover:text-white border border-white/10 text-xs sm:text-sm rounded transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-8">
        {authStatus.fallbackReason && (
          <div className="p-3.5 rounded bg-amber-500/15 border border-amber-500/30 text-xs sm:text-sm text-amber-200 leading-relaxed">
            <strong>Local Storage Mode:</strong> {authStatus.fallbackReason}
          </div>
        )}

        {errorBanner && (
          <div className="p-3.5 rounded bg-red-500/15 border border-red-500/30 text-sm text-red-200 flex items-center justify-between">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Overview KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#1C1C1C] border border-white/10 rounded p-4 space-y-1">
            <p className="text-xs text-[#B3B3B3]">Total Library Videos</p>
            <p className="text-2xl font-bold font-mono-tabular text-white">{videos.length}</p>
          </div>
          <div className="bg-[#1C1C1C] border border-white/10 rounded p-4 space-y-1">
            <p className="text-xs text-[#B3B3B3]">Published</p>
            <p className="text-2xl font-bold font-mono-tabular text-white">{publishedCount}</p>
          </div>
          <div className="bg-[#1C1C1C] border border-white/10 rounded p-4 space-y-1">
            <p className="text-xs text-[#B3B3B3]">Draft / Scheduled</p>
            <p className="text-2xl font-bold font-mono-tabular text-white">
              {draftOrScheduledCount}
            </p>
          </div>
          <div className="bg-[#1C1C1C] border border-white/10 rounded p-4 space-y-1">
            <p className="text-xs text-[#B3B3B3]">Hero Banner Slots</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#8B5CF6]">{heroCount}</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'videos'
                ? 'border-[#8B5CF6] text-white'
                : 'border-transparent text-[#B3B3B3] hover:text-white'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Videos</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'categories'
                ? 'border-[#8B5CF6] text-white'
                : 'border-transparent text-[#B3B3B3] hover:text-white'
            }`}
          >
            <FolderKanban className="w-4 h-4" />
            <span>Categories</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'settings'
                ? 'border-[#8B5CF6] text-white'
                : 'border-transparent text-[#B3B3B3] hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Settings & Backend</span>
          </button>
        </div>

        {/* Videos Table */}
        {activeTab === 'videos' && (
          <div className="bg-[#1C1C1C] border border-white/10 rounded overflow-hidden">
            {loadingData ? (
              <div className="p-8 text-sm text-[#B3B3B3]">Loading library records...</div>
            ) : videos.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="text-sm text-[#B3B3B3]">No videos in the library yet.</p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 bg-[#8B5CF6] text-white text-xs font-semibold rounded"
                >
                  Add First Video
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-[#B3B3B3] bg-[#141414]">
                      <th className="py-3 px-4 font-medium">Order</th>
                      <th className="py-3 px-4 font-medium">Video</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium">Subtitles</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium">Hero</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 text-sm">
                    {videos.map((video, idx) => {
                      const isScheduledFuture =
                        video.status === 'published' && Date.parse(video.publishAt) > Date.now();
                      return (
                        <tr key={video.id} className="hover:bg-white/[0.03]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1">
                              <span className="font-mono-tabular text-xs text-[#B3B3B3] w-6">
                                {idx + 1}
                              </span>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveVideo(idx, -1)}
                                aria-label="Move up"
                                className="p-1 text-[#B3B3B3] hover:text-white disabled:opacity-25"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === videos.length - 1}
                                onClick={() => handleMoveVideo(idx, 1)}
                                aria-label="Move down"
                                className="p-1 text-[#B3B3B3] hover:text-white disabled:opacity-25"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[240px]">
                              <img
                                src={video.thumbnailUrl}
                                alt={video.title}
                                className="w-20 aspect-video object-cover rounded-xs bg-[#080808] shrink-0"
                                referrerPolicy="no-referrer"
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-white truncate max-w-[260px]">
                                  {video.title}
                                </p>
                                <p className="text-xs text-[#B3B3B3] font-mono-tabular">
                                  {video.sourceType.toUpperCase()} · {video.durationLabel}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-xs text-[#B3B3B3] whitespace-nowrap">
                            {video.category}
                          </td>

                          <td className="py-3 px-4 text-xs text-[#B3B3B3] whitespace-nowrap">
                            {video.subtitles.map((s) => s.label).join(', ') || 'None'}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleQuickFlag(video, 'status')}
                              className={`text-xs font-medium px-2 py-1 rounded ${
                                video.status === 'published'
                                  ? isScheduledFuture
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-white/10 text-[#B3B3B3]'
                              }`}
                            >
                              {video.status === 'published'
                                ? isScheduledFuture
                                  ? 'Scheduled'
                                  : 'Published'
                                : 'Draft'}
                            </button>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleQuickFlag(video, 'isHero')}
                              aria-label="Toggle Hero Banner"
                              className={`p-1.5 rounded transition-colors ${
                                video.isHero
                                  ? 'text-[#8B5CF6] bg-[#8B5CF6]/15'
                                  : 'text-[#B3B3B3] hover:text-white'
                              }`}
                            >
                              <Star className={`w-4 h-4 ${video.isHero ? 'fill-[#8B5CF6]' : ''}`} />
                            </button>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(video)}
                                aria-label={`Edit ${video.title}`}
                                className="p-1.5 text-[#B3B3B3] hover:text-white hover:bg-white/10 rounded transition-colors"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVideo(video.id)}
                                aria-label={`Delete ${video.title}`}
                                className="p-1.5 text-[#B3B3B3] hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Categories Manager */}
        {activeTab === 'categories' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-[#1C1C1C] border border-white/10 rounded divide-y divide-white/10">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="px-4 py-3 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{cat.name}</p>
                    <p className="text-xs text-[#B3B3B3]">
                      {cat.nameTh} · slug: <span className="font-mono-tabular">{cat.slug}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat.id)}
                    aria-label={`Delete category ${cat.name}`}
                    className="p-1.5 text-[#B3B3B3] hover:text-red-400 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddCategory}
              className="bg-[#1C1C1C] border border-white/10 rounded p-5 space-y-4 h-fit"
            >
              <h2 className="text-sm font-semibold text-white">Add Category</h2>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#B3B3B3]">Name (English)</label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Fan Meetings"
                  className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#B3B3B3]">Name (Thai)</label>
                <input
                  type="text"
                  value={newCatNameTh}
                  onChange={(e) => setNewCatNameTh(e.target.value)}
                  placeholder="เช่น แฟนมีตติ้ง"
                  className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-sm font-semibold rounded transition-colors"
              >
                Create Category
              </button>
            </form>
          </div>
        )}

        {/* Settings & Backend Info */}
        {activeTab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleSaveSettings}
              className="bg-[#1C1C1C] border border-white/10 rounded p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-white">Platform Settings</h2>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#B3B3B3]">
                  PRIZE FOR DICE Official Website URL
                </label>
                <input
                  type="url"
                  required
                  value={settings.prizeForDiceUrl}
                  onChange={(e) =>
                    setSettings({ ...settings, prizeForDiceUrl: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#B3B3B3]">Contact Email</label>
                <input
                  type="email"
                  required
                  value={settings.contactEmail}
                  onChange={(e) =>
                    setSettings({ ...settings, contactEmail: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#B3B3B3]">Tagline</label>
                <input
                  type="text"
                  required
                  value={settings.platformTagline}
                  onChange={(e) =>
                    setSettings({ ...settings, platformTagline: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-sm font-semibold rounded transition-colors"
              >
                Save Settings
              </button>
            </form>

            <div className="bg-[#1C1C1C] border border-white/10 rounded p-6 space-y-4">
              <h2 className="text-base font-semibold text-white">Storage & Supabase Adapter</h2>
              <p className="text-sm text-[#B3B3B3] leading-relaxed">
                Database reads and writes are decoupled behind the server repository interface.
                You can switch between the built-in JSON store and any Supabase project without
                modifying UI components.
              </p>
              <div className="p-4 bg-[#141414] border border-white/10 rounded space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#B3B3B3]">Active Repository Adapter</span>
                  <span className="font-mono-tabular text-white font-semibold">
                    {authStatus.backendProvider}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#B3B3B3]">Supabase Migration SQL</span>
                  <span className="font-mono-tabular text-[#8B5CF6]">/supabase/schema.sql</span>
                </div>
                {authStatus.fallbackReason && (
                  <div className="pt-2 border-t border-white/10 text-amber-300 leading-relaxed">
                    {authStatus.fallbackReason}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Video Add/Edit Modal */}
      {draftVideo && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#080808]/85 backdrop-blur-sm p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveVideo}
            className="w-full max-w-3xl bg-[#1C1C1C] border border-white/10 rounded-md overflow-hidden shadow-2xl my-auto"
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#141414]">
              <h2 className="text-base font-semibold text-white">
                {editingVideoId ? 'Edit Video' : 'Add New Video'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setDraftVideo(null);
                  setEditingVideoId(null);
                }}
                className="p-1 text-[#B3B3B3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
              {/* Titles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Title (EN) *</label>
                  <input
                    type="text"
                    required
                    value={draftVideo.title ?? ''}
                    onChange={(e) => setDraftVideo({ ...draftVideo, title: e.target.value })}
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Title (TH)</label>
                  <input
                    type="text"
                    value={draftVideo.titleTh ?? ''}
                    onChange={(e) => setDraftVideo({ ...draftVideo, titleTh: e.target.value })}
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Descriptions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Description (EN)</label>
                  <textarea
                    rows={3}
                    value={draftVideo.description ?? ''}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, description: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Description (TH)</label>
                  <textarea
                    rows={3}
                    value={draftVideo.descriptionTh ?? ''}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, descriptionTh: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Video Source */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Source Type</label>
                  <select
                    value={draftVideo.sourceType ?? 'mp4'}
                    onChange={(e) =>
                      setDraftVideo({
                        ...draftVideo,
                        sourceType: e.target.value as VideoSourceType,
                      })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  >
                    <option value="mp4">Direct MP4</option>
                    <option value="hls">HLS Stream (.m3u8)</option>
                    <option value="embed">External Embed (YouTube/Vimeo)</option>
                  </select>
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Video URL *</label>
                  <input
                    type="text"
                    required
                    value={draftVideo.videoUrl ?? ''}
                    onChange={(e) => setDraftVideo({ ...draftVideo, videoUrl: e.target.value })}
                    placeholder="https://... or /media/dice-stage-showcase.mp4"
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Cover & Hero Banner URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Cover Image URL (16:9) *</label>
                  <input
                    type="text"
                    required
                    value={draftVideo.thumbnailUrl ?? ''}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, thumbnailUrl: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) {
                        setDraftVideo({ ...draftVideo, thumbnailUrl: e.target.value });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 bg-[#141414] border border-white/10 rounded text-xs text-[#B3B3B3]"
                  >
                    <option value="">Choose built-in cover preset...</option>
                    {COVER_PRESETS.map((p) => (
                      <option key={p.url} value={p.url}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">
                    Hero Banner Image URL (Optional Override)
                  </label>
                  <input
                    type="text"
                    value={draftVideo.heroBannerUrl ?? ''}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, heroBannerUrl: e.target.value })
                    }
                    placeholder="Defaults to Cover Image URL"
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 focus:border-[#8B5CF6] rounded text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Category, Duration, Release, Schedule */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Primary Category</label>
                  <select
                    value={draftVideo.category ?? 'DICE Content'}
                    onChange={(e) =>
                      setDraftVideo({
                        ...draftVideo,
                        category: e.target.value,
                        categories: Array.from(
                          new Set([e.target.value, ...(draftVideo.categories ?? [])])
                        ),
                      })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Duration (MM:SS)</label>
                  <input
                    type="text"
                    value={draftVideo.durationLabel ?? '05:00'}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, durationLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white font-mono-tabular focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Release Date</label>
                  <input
                    type="date"
                    value={draftVideo.releaseDate ?? ''}
                    onChange={(e) => {
                      const yr = Number(e.target.value.slice(0, 4));
                      setDraftVideo({
                        ...draftVideo,
                        releaseDate: e.target.value,
                        releaseYear: Number.isFinite(yr) ? yr : draftVideo.releaseYear,
                      });
                    }}
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white font-mono-tabular focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Status</label>
                  <select
                    value={draftVideo.status ?? 'published'}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, status: e.target.value as VideoStatus })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white focus:outline-none"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
              </div>

              {/* Publish Schedule & Credits */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Publish Schedule</label>
                  <input
                    type="datetime-local"
                    value={draftVideo.publishAt ?? ''}
                    onChange={(e) => setDraftVideo({ ...draftVideo, publishAt: e.target.value })}
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white font-mono-tabular focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Original Source Credit</label>
                  <input
                    type="text"
                    value={draftVideo.originalCredit ?? ''}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, originalCredit: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#B3B3B3]">Translator Credit</label>
                  <input
                    type="text"
                    value={draftVideo.translatorCredit ?? ''}
                    onChange={(e) =>
                      setDraftVideo({ ...draftVideo, translatorCredit: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#141414] border border-white/15 rounded text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Feature Toggles */}
              <div className="flex flex-wrap gap-5 pt-1 text-sm">
                {(
                  [
                    ['isHero', 'Show in Hero Banner'],
                    ['isFeatured', 'Featured Carousel'],
                    ['isNew', 'Show NEW Badge'],
                    ['isFansubOriginal', 'FANSUB ORIGINAL'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draftVideo[key])}
                      onChange={(e) =>
                        setDraftVideo({ ...draftVideo, [key]: e.target.checked })
                      }
                      className="accent-[#8B5CF6] w-4 h-4"
                    />
                    <span className="text-xs sm:text-sm text-white">{label}</span>
                  </label>
                ))}
              </div>

              {/* Subtitles Editor (SRT & WebVTT) */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">
                    Subtitles (SRT / WebVTT)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const existing = draftVideo.subtitles ?? [];
                      setDraftVideo({
                        ...draftVideo,
                        subtitles: [
                          ...existing,
                          {
                            id: `sub-${Date.now()}`,
                            lang: 'en',
                            label: 'ENG SUB',
                            format: 'srt',
                            content: '',
                          },
                        ],
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#141414] hover:bg-[#8B5CF6] border border-white/15 text-xs rounded transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Track</span>
                  </button>
                </div>

                {(draftVideo.subtitles ?? []).map((track: SubtitleTrack, tIdx: number) => {
                  const cueCount = track.content ? parseSubtitleCues(track.content).length : 0;
                  return (
                    <div
                      key={track.id}
                      className="p-3.5 bg-[#141414] border border-white/10 rounded space-y-3"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-center">
                        <input
                          type="text"
                          value={track.lang}
                          placeholder="Lang (en, th)"
                          onChange={(e) => {
                            const copySubs = [...(draftVideo.subtitles ?? [])];
                            copySubs[tIdx] = { ...track, lang: e.target.value };
                            setDraftVideo({ ...draftVideo, subtitles: copySubs });
                          }}
                          className="px-2.5 py-1.5 bg-[#1C1C1C] border border-white/10 rounded text-xs text-white"
                        />
                        <input
                          type="text"
                          value={track.label}
                          placeholder="Label (ENG SUB)"
                          onChange={(e) => {
                            const copySubs = [...(draftVideo.subtitles ?? [])];
                            copySubs[tIdx] = { ...track, label: e.target.value };
                            setDraftVideo({ ...draftVideo, subtitles: copySubs });
                          }}
                          className="px-2.5 py-1.5 bg-[#1C1C1C] border border-white/10 rounded text-xs text-white"
                        />
                        <select
                          value={track.format}
                          onChange={(e) => {
                            const copySubs = [...(draftVideo.subtitles ?? [])];
                            copySubs[tIdx] = {
                              ...track,
                              format: e.target.value as 'srt' | 'vtt',
                            };
                            setDraftVideo({ ...draftVideo, subtitles: copySubs });
                          }}
                          className="px-2.5 py-1.5 bg-[#1C1C1C] border border-white/10 rounded text-xs text-white"
                        >
                          <option value="srt">SRT (auto-converts to VTT)</option>
                          <option value="vtt">WebVTT</option>
                        </select>

                        <div className="flex items-center justify-end gap-2">
                          <label className="inline-flex items-center gap-1 px-2 py-1 bg-[#1C1C1C] hover:bg-white/10 border border-white/10 rounded text-[11px] text-[#B3B3B3] hover:text-white cursor-pointer">
                            <Upload className="w-3 h-3" />
                            <span>Import File</span>
                            <input
                              type="file"
                              accept=".srt,.vtt,text/plain,text/vtt"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const text = await file.text();
                                const detectedFormat = file.name.toLowerCase().endsWith('.vtt')
                                  ? 'vtt'
                                  : 'srt';
                                const copySubs = [...(draftVideo.subtitles ?? [])];
                                copySubs[tIdx] = {
                                  ...track,
                                  format: detectedFormat,
                                  content: text,
                                };
                                setDraftVideo({ ...draftVideo, subtitles: copySubs });
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const copySubs = (draftVideo.subtitles ?? []).filter(
                                (_, i) => i !== tIdx
                              );
                              setDraftVideo({ ...draftVideo, subtitles: copySubs });
                            }}
                            className="p-1 text-[#B3B3B3] hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={track.url ?? ''}
                        placeholder="Optional external .srt / .vtt URL (leave blank if pasting subtitle text below)"
                        onChange={(e) => {
                          const copySubs = [...(draftVideo.subtitles ?? [])];
                          copySubs[tIdx] = { ...track, url: e.target.value };
                          setDraftVideo({ ...draftVideo, subtitles: copySubs });
                        }}
                        className="w-full px-2.5 py-1.5 bg-[#1C1C1C] border border-white/10 rounded text-xs text-white"
                      />

                      <div className="space-y-1">
                        <textarea
                          rows={3}
                          value={track.content ?? ''}
                          placeholder="Paste SRT or WebVTT subtitle content here..."
                          onChange={(e) => {
                            const copySubs = [...(draftVideo.subtitles ?? [])];
                            copySubs[tIdx] = { ...track, content: e.target.value };
                            setDraftVideo({ ...draftVideo, subtitles: copySubs });
                          }}
                          className="w-full px-2.5 py-1.5 bg-[#1C1C1C] border border-white/10 rounded text-xs font-mono-tabular text-white"
                        />
                        {track.content && (
                          <p className="text-[11px] text-[#B3B3B3] font-mono-tabular">
                            Parsed cues: {cueCount}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-white/10 space-y-3 bg-[#141414]">
              {modalError && (
                <div className="p-3 rounded bg-red-500/15 border border-red-500/30 text-xs sm:text-sm text-red-200">
                  {modalError}
                </div>
              )}
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setDraftVideo(null);
                    setEditingVideoId(null);
                  }}
                  className="px-4 py-2 text-sm text-[#B3B3B3] hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVideo}
                  className="px-5 py-2 bg-[#8B5CF6] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-semibold rounded transition-colors"
                >
                  {savingVideo ? 'Saving...' : 'Save Video'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {statusMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 bg-[#1C1C1C] border border-emerald-500/40 rounded shadow-2xl text-xs sm:text-sm text-emerald-300">
          <Check className="w-4 h-4" />
          <span>{statusMessage}</span>
        </div>
      )}
    </div>
  );
};
