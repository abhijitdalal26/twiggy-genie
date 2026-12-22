-- Twiggy Commerce schema.
--
-- Money is stored as whole rupees (INTEGER). The supplied dataset prices are
-- whole rupees, and rounding at every step of a rupees-only pipeline keeps the
-- numbers a customer sees identical to the numbers we charge.
--
-- Every cart and every order carries a user_id: per-user isolation is enforced
-- in the queries, not only in the API layer (see services/*.ts).

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT,                              -- null for eval-created users
  name          TEXT,
  address_line  TEXT NOT NULL,
  city          TEXT NOT NULL,
  lat           DOUBLE PRECISION NOT NULL,
  lng           DOUBLE PRECISION NOT NULL,
  diet          TEXT NOT NULL DEFAULT 'nonveg',    -- veg | eggetarian | nonveg | jain
  allergens     TEXT[] NOT NULL DEFAULT '{}',
  budget        INTEGER,                           -- default per-order budget, rupees
  is_eval       BOOLEAN NOT NULL DEFAULT FALSE,    -- created through POST /api/eval/token
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Browser sessions (httpOnly cookie holds the raw token, we store a hash).
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bearer tokens used by MCP clients. Same shape as sessions: hash at rest.
CREATE TABLE IF NOT EXISTS api_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restaurants (
  id          TEXT PRIMARY KEY,                    -- R001..R120, kept as supplied
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  cuisine     TEXT NOT NULL,
  description TEXT NOT NULL,
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL,
  rating      NUMERIC(2,1) NOT NULL,
  open_hours  TEXT NOT NULL,
  is_open     BOOLEAN NOT NULL,
  price_band  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dishes (
  id            TEXT PRIMARY KEY,                  -- D0001..D3000, kept as supplied
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  veg_type      TEXT NOT NULL,                     -- veg | egg | nonveg
  jain_friendly BOOLEAN NOT NULL,
  spice_level   INTEGER NOT NULL,                  -- 1..5
  allergens     TEXT[] NOT NULL DEFAULT '{}',
  price         INTEGER NOT NULL,
  prep_minutes  INTEGER NOT NULL,
  rating        NUMERIC(2,1) NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes (restaurant_id);

-- One open cart per user at a time (enforced in carts.ts, not by a unique
-- index, because a user keeps a history of ordered carts).
CREATE TABLE IF NOT EXISTS carts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'open',         -- open | ordered | abandoned
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS carts_user_status_idx ON carts (user_id, status);

CREATE TABLE IF NOT EXISTS cart_items (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id    UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id    TEXT NOT NULL REFERENCES dishes(id),
  qty        INTEGER NOT NULL CHECK (qty > 0),
  unit_price INTEGER NOT NULL,                     -- snapshot: menu price can change
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cart_items_cart_idx ON cart_items (cart_id);

-- A confirmation is what preview_order issues and place_order consumes.
-- It lives in the database, not in the model's context, so a prompt cannot
-- fabricate one and a stale one cannot be replayed.
CREATE TABLE IF NOT EXISTS confirmations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash     TEXT NOT NULL,                     -- fingerprint of the priced cart
  total         INTEGER NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  used_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_turn  INTEGER                            -- how many customer messages existed when this preview was shown
);
ALTER TABLE confirmations ADD COLUMN IF NOT EXISTS created_turn INTEGER;

CREATE TABLE IF NOT EXISTS orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id    TEXT NOT NULL REFERENCES restaurants(id),
  status           TEXT NOT NULL,                  -- PLACED|ACCEPTED|PREPARING|OUT_FOR_DELIVERY|DELIVERED|CANCELLED
  subtotal         INTEGER NOT NULL,
  delivery_fee     INTEGER NOT NULL,
  tax              INTEGER NOT NULL,
  total            INTEGER NOT NULL,
  address_line     TEXT NOT NULL,
  eta_minutes      INTEGER NOT NULL,
  confirmation_id  UUID NOT NULL REFERENCES confirmations(id),
  placed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id    TEXT NOT NULL,
  name       TEXT NOT NULL,                        -- snapshot of the dish name
  qty        INTEGER NOT NULL,
  unit_price INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

-- Every status the simulator moves an order through, with the time it happened.
CREATE TABLE IF NOT EXISTS order_events (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status   TEXT NOT NULL,
  at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events (order_id, at);
