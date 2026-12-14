-- Add optional, moderator-only Ferry version/build context to existing rows.
ALTER TABLE comments ADD COLUMN app_version TEXT;
