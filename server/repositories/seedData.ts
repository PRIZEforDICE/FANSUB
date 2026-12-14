import type { CategoryItem, SiteSettings, VideoItem } from '../../src/types/fansub.ts';

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 'cat-dice-content', slug: 'dice-content', name: 'DICE Content', nameTh: 'คอนเทนต์ DICE', displayOrder: 1 },
  { id: 'cat-behind-the-scenes', slug: 'behind-the-scenes', name: 'Behind the Scenes', nameTh: 'เบื้องหลังการทำงาน', displayOrder: 2 },
  { id: 'cat-interviews', slug: 'interviews', name: 'Interviews', nameTh: 'บทสัมภาษณ์', displayOrder: 3 },
  { id: 'cat-variety-shows', slug: 'variety-shows', name: 'Variety Shows', nameTh: 'รายการวาไรตี้', displayOrder: 4 },
  { id: 'cat-special-content', slug: 'special-content', name: 'Special Content', nameTh: 'คอนเทนต์พิเศษ', displayOrder: 5 },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  prizeForDiceUrl: 'https://prizefordice.com',
  contactEmail: 'fansub@prizefordice.com',
  platformTagline: 'A fan-made subtitle platform by PRIZE FOR DICE.',
};

export const INITIAL_SEED_VIDEOS: VideoItem[] = [];
