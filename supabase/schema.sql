-- FANSUB by PRIZE FOR DICE — Supabase Schema
-- Run this SQL in your Supabase project SQL Editor before setting SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY.

create table if not exists public.fansub_videos (
  id text primary key,
  title text not null,
  "titleTh" text,
  description text not null default '',
  "descriptionTh" text,
  "thumbnailUrl" text not null,
  "heroBannerUrl" text,
  "videoUrl" text not null,
  "sourceType" text not null check ("sourceType" in ('mp4', 'hls', 'embed')),
  "releaseYear" integer not null,
  "releaseDate" text not null,
  "durationLabel" text not null,
  "durationSeconds" integer not null default 0,
  category text not null,
  categories jsonb not null default '[]'::jsonb,
  subtitles jsonb not null default '[]'::jsonb,
  "originalCredit" text not null default '',
  "translatorCredit" text not null default 'Translated & Subtitled by PRIZE FOR DICE',
  "isFansubOriginal" boolean not null default true,
  "isHero" boolean not null default false,
  "isFeatured" boolean not null default false,
  "isNew" boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  "publishAt" timestamptz not null default now(),
  "displayOrder" integer not null default 0,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists public.fansub_categories (
  id text primary key,
  slug text not null unique,
  name text not null,
  "nameTh" text not null,
  "displayOrder" integer not null default 0
);

create table if not exists public.fansub_config (
  key text primary key,
  value jsonb not null
);

alter table public.fansub_videos enable row level security;
alter table public.fansub_categories enable row level security;
alter table public.fansub_config enable row level security;

grant usage on schema public to service_role;
grant all privileges on table
  public.fansub_videos,
  public.fansub_categories,
  public.fansub_config
to service_role;

insert into public.fansub_categories (id, slug, name, "nameTh", "displayOrder") values
  ('cat-dice-content', 'dice-content', 'DICE Content', 'คอนเทนต์ DICE', 1),
  ('cat-behind-the-scenes', 'behind-the-scenes', 'Behind the Scenes', 'เบื้องหลังการทำงาน', 2),
  ('cat-interviews', 'interviews', 'Interviews', 'บทสัมภาษณ์', 3),
  ('cat-variety-shows', 'variety-shows', 'Variety Shows', 'รายการวาไรตี้', 4),
  ('cat-special-content', 'special-content', 'Special Content', 'คอนเทนต์พิเศษ', 5)
on conflict (id) do nothing;
