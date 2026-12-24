-- The extension gzips replays before uploading them: about 30 KB a game instead
-- of 240 KB as jsonb. Run before any replay is uploaded, while the table is empty.
alter table public.replays drop column replay;
alter table public.replays add column replay bytea not null;
