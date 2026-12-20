-- =============================================================================
-- CLP Hub · Migration 0043 · The breathing mirror's models (D-195)
--
-- Creates: the public storage bucket `mirror-models`
--
-- The breathing mirror (/meditate/mirror) tracks the body in the visitor's
-- browser with MediaPipe: its WebAssembly engine and three models, about
-- 13 MB on a first visit. Vercel served these large files at about 200 KB/s;
-- Supabase Storage serves them in a second or two. Everything in this bucket
-- is a published, open-licence file from MediaPipe 0.10.34, the same files as
-- in public/models and public/mediapipe (which stay as the fallback).
--
-- Layout: mirror-models/mediapipe-<version>/<file>. A new version goes in a
-- new folder, so files cached by browsers for a year never go stale.
--
-- Public read through the public URL only. No policies on storage.objects:
-- nobody can list, write or delete through the API except the service role
-- (scripts/upload-mirror-models.ts).
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('mirror-models', 'mirror-models', true)
on conflict (id) do nothing;
