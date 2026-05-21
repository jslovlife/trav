create table if not exists trips (
  id text primary key,
  name text not null,
  timezone text not null default 'Asia/Shanghai',
  created_at timestamptz not null default now()
);

create table if not exists trip_days (
  id text primary key,
  trip_id text not null references trips(id) on delete cascade,
  date date not null,
  weekday text,
  city text,
  created_at timestamptz not null default now()
);

create unique index if not exists trip_days_trip_id_date_idx on trip_days (trip_id, date);

create table if not exists events (
  id text primary key,
  trip_id text not null references trips(id) on delete cascade,
  day_id text not null references trip_days(id) on delete cascade,
  sort_key int not null,
  start_time text,
  end_time text,
  place_text text,
  title text not null,
  transport_mode text,
  hotel_text text,
  note text,
  lat double precision,
  lng double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists events_day_id_sort_key_idx on events (day_id, sort_key);

create table if not exists event_legs (
  id text primary key,
  trip_id text not null references trips(id) on delete cascade,
  from_event_id text not null references events(id) on delete cascade,
  to_event_id text not null references events(id) on delete cascade,
  mode text not null,
  distance_m int,
  duration_s int,
  amap_route_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists event_legs_unique_idx on event_legs (from_event_id, to_event_id, mode);

create table if not exists live_locations (
  member_id text primary key,
  member_name text not null,
  lat double precision not null,
  lng double precision not null,
  accuracy_m double precision,
  updated_at timestamptz not null default now()
);

create table if not exists uploads (
  id text primary key,
  member_id text not null,
  s3_key text not null,
  content_type text not null,
  size_bytes bigint,
  created_at timestamptz not null default now()
);

