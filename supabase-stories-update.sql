-- FindIt Success Stories update. Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Run it ONCE, BEFORE you push the new code. Safe on your existing project: your posts are not touched.

-- 1. Remember when an item was returned, and the optional thank-you note
alter table public.items add column if not exists returned_at timestamptz;
alter table public.items add column if not exists return_note text not null default '';

create index if not exists items_returned_idx on public.items (returned_at desc) where returned_at is not null;

-- 2. Smart search now skips items that were already returned
drop function if exists public.match_items(vector, int);

create or replace function public.match_items(query_embedding vector(768), match_count int default 5)
returns table (
  id uuid, kind text, title text, description text, location text, image_url text,
  created_at timestamptz, similarity float
)
language sql stable
as $$
  select i.id, i.kind, i.title, i.description, i.location, i.image_url, i.created_at,
         1 - (i.embedding <=> query_embedding) as similarity
  from public.items i
  where i.embedding is not null
    and i.returned_at is null
  order by i.embedding <=> query_embedding
  limit match_count;
$$;

revoke execute on function public.match_items(vector, int) from anon, authenticated;
grant execute on function public.match_items(vector, int) to service_role;
