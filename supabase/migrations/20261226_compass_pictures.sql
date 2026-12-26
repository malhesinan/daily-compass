-- Wish pictures (Compass 3.0.0). Applied 26 Dec 2026 to the shared Supabase project "Meshari Applications"
-- (ref owrcahkigdriklkgvqha) as tracked migration "compass_pictures". Kept here for reference; don't run it again.
--
-- A private Storage bucket for Compass. Files are <user id>/wishes/<item id>-<time>.jpg (+ a small .t.jpg copy).
-- Same two rules as compass_records: the owner only, and only from a trusted device (signed in with the
-- authenticator code and not signed out from the Devices panel). No access for anon, no public address.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compass', 'compass', false, 2097152, array['image/jpeg'])   -- 2 MB a file, JPEG only (the app shrinks pictures to about 0.2 MB)
on conflict (id) do nothing;

create policy "compass pictures owner only" on storage.objects for all to authenticated
  using (bucket_id = 'compass' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'compass' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "compass pictures trusted device only" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'compass' or (select public.meshari_session_active()))
  with check (bucket_id <> 'compass' or (select public.meshari_session_active()));

-- To undo (after emptying the bucket from the dashboard or with the Storage API):
--   drop policy "compass pictures owner only" on storage.objects;
--   drop policy "compass pictures trusted device only" on storage.objects;
--   delete from storage.buckets where id = 'compass';
