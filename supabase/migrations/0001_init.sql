-- Karigan MVP — Supabase PostgreSQL Initial Schema & RLS Policies
-- Run via `supabase db push` or Supabase SQL Editor

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Workshops
CREATE TABLE IF NOT EXISTS public.workshops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  trade TEXT NOT NULL CHECK (trade IN ('tailoring', 'carpentry', 'masonry', 'painting', 'decoration')),
  code_prefix TEXT NOT NULL,
  default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'hi', 'ta', 'kn', 'te', 'ml')),
  default_unit TEXT NOT NULL DEFAULT 'in' CHECK (default_unit IN ('in', 'cm', 'ft', 'm', 'mm')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Teams
CREATE TABLE IF NOT EXISTS public.teams (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb
);

-- 3. Members (linked to Supabase auth.users via auth_user_id and/or pre-added phone)
CREATE TABLE IF NOT EXISTS public.members (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  team_id TEXT REFERENCES public.teams(id) ON DELETE SET NULL,
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  phone TEXT UNIQUE,
  name TEXT NOT NULL,
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  role TEXT NOT NULL CHECK (role IN ('leader', 'worker')),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'ta', 'kn', 'te', 'ml')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Customers
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  trade TEXT NOT NULL CHECK (trade IN ('tailoring', 'carpentry', 'masonry', 'painting', 'decoration')),
  product TEXT NOT NULL,
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  measurements JSONB NOT NULL DEFAULT '[]'::jsonb,
  materials TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Assigned', 'In Progress', 'Completed', 'Delivered', 'Cancelled')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high')),
  created_by TEXT REFERENCES public.members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workshop_id, code)
);

-- 6. Tasks
CREATE TABLE IF NOT EXISTS public.tasks (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  assignee_member_id TEXT REFERENCES public.members(id) ON DELETE SET NULL,
  assignee_team_id TEXT REFERENCES public.teams(id) ON DELETE SET NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Chat Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL,
  card JSONB,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'ta', 'kn', 'te', 'ml')),
  confidence DOUBLE PRECISION,
  stt_engine TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Pending Confirmation Actions
CREATE TABLE IF NOT EXISTS public.pending_actions (
  member_id TEXT PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  summary_text TEXT NOT NULL,
  card JSONB,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Audit Events
CREATE TABLE IF NOT EXISTS public.events (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES public.orders(id) ON DELETE CASCADE,
  member_id TEXT REFERENCES public.members(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Per-Workshop Daily AI/Speech Quotas
CREATE TABLE IF NOT EXISTS public.usage_daily (
  workshop_id TEXT NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL,
  stt_calls INTEGER NOT NULL DEFAULT 0,
  tts_calls INTEGER NOT NULL DEFAULT 0,
  nlu_calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workshop_id, usage_date)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_members_workshop ON public.members(workshop_id);
CREATE INDEX IF NOT EXISTS idx_members_phone ON public.members(phone);
CREATE INDEX IF NOT EXISTS idx_customers_workshop ON public.customers(workshop_id);
CREATE INDEX IF NOT EXISTS idx_orders_workshop_status_due ON public.orders(workshop_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_order ON public.tasks(order_id);
CREATE INDEX IF NOT EXISTS idx_tasks_member ON public.tasks(assignee_member_id);
CREATE INDEX IF NOT EXISTS idx_tasks_team ON public.tasks(assignee_team_id);
CREATE INDEX IF NOT EXISTS idx_messages_member_created ON public.messages(member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_workshop_created ON public.events(workshop_id, created_at DESC);

-- Helper functions for RLS
CREATE OR REPLACE FUNCTION public.current_member_workshop_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT workshop_id FROM public.members
  WHERE auth_user_id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_workshop_leader()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.members
    WHERE auth_user_id = auth.uid() AND role = 'leader' AND is_active = TRUE
  );
$$;

-- Enable Row-Level Security on all tenant tables
ALTER TABLE public.workshops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_daily ENABLE ROW LEVEL SECURITY;

-- Policies (tenant isolation by workshop_id)
CREATE POLICY workshops_select ON public.workshops
  FOR SELECT USING (id = public.current_member_workshop_id());
CREATE POLICY workshops_update_leader ON public.workshops
  FOR UPDATE USING (id = public.current_member_workshop_id() AND public.is_workshop_leader());

CREATE POLICY teams_tenant ON public.teams
  FOR ALL USING (workshop_id = public.current_member_workshop_id());

CREATE POLICY members_select ON public.members
  FOR SELECT USING (workshop_id = public.current_member_workshop_id());
CREATE POLICY members_write_leader ON public.members
  FOR ALL USING (workshop_id = public.current_member_workshop_id() AND public.is_workshop_leader());

CREATE POLICY customers_tenant ON public.customers
  FOR ALL USING (workshop_id = public.current_member_workshop_id());

CREATE POLICY orders_tenant ON public.orders
  FOR ALL USING (workshop_id = public.current_member_workshop_id());

CREATE POLICY tasks_tenant ON public.tasks
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = tasks.order_id AND o.workshop_id = public.current_member_workshop_id()
    )
  );

CREATE POLICY messages_own ON public.messages
  FOR ALL USING (
    workshop_id = public.current_member_workshop_id()
    AND member_id IN (SELECT id FROM public.members WHERE auth_user_id = auth.uid())
  );

CREATE POLICY pending_actions_own ON public.pending_actions
  FOR ALL USING (
    workshop_id = public.current_member_workshop_id()
    AND member_id IN (SELECT id FROM public.members WHERE auth_user_id = auth.uid())
  );

CREATE POLICY events_tenant ON public.events
  FOR SELECT USING (workshop_id = public.current_member_workshop_id());

CREATE POLICY usage_daily_tenant ON public.usage_daily
  FOR SELECT USING (workshop_id = public.current_member_workshop_id());
