-- 铺链通商家端 Phase 1。时间戳一律为毫秒整数，与 trips.cutoff 一致。
-- 限流复用 0000_trips.sql 的 trip_usage 表，本机独立运行时由 store.mjs 补建。
CREATE TABLE merchants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('商家', '个人')),
  amap_poi_id TEXT,
  lng REAL NOT NULL,
  lat REAL NOT NULL,
  pickup_place TEXT NOT NULL DEFAULT '',
  industry_id INTEGER NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '',
  phone_policy TEXT NOT NULL DEFAULT 'after_hold' CHECK (phone_policy IN ('after_hold', 'public', 'none')),
  default_prep_min INTEGER NOT NULL DEFAULT 5,
  open_status TEXT NOT NULL DEFAULT 'offline' CHECK (open_status IN ('online', 'busy', 'offline')),
  open_hours TEXT NOT NULL DEFAULT '',
  verified_level INTEGER NOT NULL DEFAULT 1,
  webhook_url TEXT NOT NULL DEFAULT '',
  invite_code_hash TEXT NOT NULL,
  staff_code_hash TEXT NOT NULL DEFAULT '',
  ready INTEGER NOT NULL DEFAULT 0,
  checkin_at INTEGER NOT NULL DEFAULT 0,
  miss_streak INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_merchants_geo ON merchants(ready, lng, lat);
--> statement-breakpoint
CREATE INDEX idx_merchants_poi ON merchants(amap_poi_id);
--> statement-breakpoint
CREATE TABLE merchant_sessions (
  token_hash TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'staff')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_merchant_sessions_mid ON merchant_sessions(merchant_id);
--> statement-breakpoint
CREATE TABLE merchant_skus (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL,
  mat_name TEXT NOT NULL,
  mat_norm TEXT NOT NULL,
  unit TEXT NOT NULL,
  qty INTEGER,
  prep_min INTEGER,
  price_hint TEXT NOT NULL DEFAULT '',
  stock_status TEXT NOT NULL DEFAULT 'in_stock' CHECK (stock_status IN ('in_stock', 'low', 'out')),
  confirmed_at INTEGER NOT NULL,
  expires_at INTEGER,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX idx_skus_unique ON merchant_skus(merchant_id, mat_norm, unit);
--> statement-breakpoint
CREATE TABLE inquiries (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  buyer_viewer TEXT NOT NULL,
  mat_query TEXT NOT NULL,
  mat_norm TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit TEXT NOT NULL,
  origin_lng REAL NOT NULL,
  origin_lat REAL NOT NULL,
  deadline_min INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('walking', 'bicycling', 'driving')),
  status TEXT NOT NULL DEFAULT 'searching' CHECK (status IN ('searching', 'held', 'picked', 'expired', 'cancelled')),
  held_offer_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_inquiries_buyer ON inquiries(buyer_viewer, created_at);
--> statement-breakpoint
CREATE INDEX idx_inquiries_status ON inquiries(status, created_at);
--> statement-breakpoint
CREATE TABLE inquiry_offers (
  id TEXT PRIMARY KEY,
  inquiry_id TEXT NOT NULL,
  merchant_id TEXT NOT NULL,
  sku_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'available', 'partial', 'out', 'timeout', 'held', 'hold_expired', 'picked', 'cancelled')),
  reply_qty INTEGER,
  reply_alt_mat TEXT NOT NULL DEFAULT '',
  prep_min INTEGER,
  price_quote TEXT NOT NULL DEFAULT '',
  hold_until INTEGER,
  pickup_code TEXT,
  reply_note TEXT NOT NULL DEFAULT '',
  sent_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  replied_at INTEGER,
  picked_at INTEGER
);
--> statement-breakpoint
CREATE INDEX idx_offers_merchant ON inquiry_offers(merchant_id, sent_at);
--> statement-breakpoint
CREATE INDEX idx_offers_inquiry ON inquiry_offers(inquiry_id);
--> statement-breakpoint
CREATE INDEX idx_offers_wait ON inquiry_offers(status, expires_at);
--> statement-breakpoint
CREATE INDEX idx_offers_hold ON inquiry_offers(status, hold_until);
