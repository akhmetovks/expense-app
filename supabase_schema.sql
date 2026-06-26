-- Скопируйте весь этот файл и выполните в Supabase: SQL Editor -> New query -> вставить -> Run

create table categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  name text not null,
  color text not null default '#8B92A0',
  created_at timestamptz default now()
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  category_id uuid references categories on delete set null,
  date date not null,
  note text not null default '',
  amount numeric not null check (amount > 0),
  created_at timestamptz default now()
);

create table income_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  range_key text not null,
  range_from date not null,
  range_to date not null,
  amount numeric not null default 0,
  created_at timestamptz default now(),
  unique (user_id, range_key)
);

alter table categories enable row level security;
alter table transactions enable row level security;
alter table income_periods enable row level security;

create policy "Users manage own categories"
  on categories for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own transactions"
  on transactions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own income periods"
  on income_periods for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
