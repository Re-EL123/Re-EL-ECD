-- Typography cleanup for the editable legal documents already stored in the
-- database. The public pages prefer the DB copy, so replacing the static text
-- alone is not enough. chr(8212) is the em dash.
UPDATE documents
SET title = regexp_replace(title, E'[ \\t]*' || chr(8212) || E'[ \\t]*', ', ', 'g'),
    lede  = regexp_replace(lede,  E'[ \\t]*' || chr(8212) || E'[ \\t]*', ', ', 'g'),
    intro = regexp_replace(intro::text, E'[ \\t]*' || chr(8212) || E'[ \\t]*', ', ', 'g')::jsonb,
    sections = regexp_replace(sections::text, E'[ \\t]*' || chr(8212) || E'[ \\t]*', ', ', 'g')::jsonb,
    updated_at = now()
WHERE title LIKE '%' || chr(8212) || '%'
   OR lede LIKE '%' || chr(8212) || '%'
   OR intro::text LIKE '%' || chr(8212) || '%'
   OR sections::text LIKE '%' || chr(8212) || '%';
