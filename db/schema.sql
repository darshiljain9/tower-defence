create table if not exists scores (
  id bigserial primary key,
  name text not null,
  score bigint not null check (score >= 0),
  wave integer not null check (wave >= 1),
  kills integer not null check (kills >= 0),
  created_at timestamptz not null default now()
);

create index if not exists scores_rank_idx
  on scores (score desc, created_at asc);
