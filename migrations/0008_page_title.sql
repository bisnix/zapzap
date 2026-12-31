-- Adds only. NULL: the title has not been looked up yet. '': looked up, none found.
ALTER TABLE messages ADD COLUMN page_title TEXT;
