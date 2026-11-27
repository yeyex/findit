-- FindIt database setup. Paste this whole file into Supabase > SQL Editor > Run.

create extension if not exists vector;

create table if not exists items (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null,                      -- stops duplicate posts when offline sync retries
  user_id     uuid not null,                      -- who posted it
  kind        text not null check (kind in ('lost', 'found')),
  title       text not null,
  description text not null default '',
  location    text not null default '',
  contact     text not null default '',           -- private: only given out by /api/contact
  embedding   vector(768),                        -- AI meaning of the post (Module 6)
  created_at  timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists items_created_idx on items (created_at desc);
create index if not exists items_embedding_idx on items using hnsw (embedding vector_cosine_ops);

-- Security (Module 7): turn on Row Level Security with NO public policies.
-- Nobody can read the table directly from the browser; only our API (server key) can.
alter table items enable row level security;

-- Vector similarity search used by /api/search
create or replace function match_items(query_embedding vector(768), match_count int default 5)
returns table (
  id uuid, kind text, title text, description text, location text,
  created_at timestamptz, similarity float
)
language sql stable
as $$
  select i.id, i.kind, i.title, i.description, i.location, i.created_at,
         1 - (i.embedding <=> query_embedding) as similarity
  from items i
  where i.embedding is not null
  order by i.embedding <=> query_embedding
  limit match_count;
$$;

revoke execute on function match_items(vector, int) from anon, authenticated;
