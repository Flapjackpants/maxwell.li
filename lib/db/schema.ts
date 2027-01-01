import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  discordId: text("discord_id").notNull().unique(),
  username: text("username").notNull(),
  avatarUrl: text("avatar_url"),
  isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const listings = sqliteTable("listings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  price: integer("price").notNull(),
  priceUnit: text("price_unit").notNull().default("stack"),
  pricePerCount: integer("price_per_count").notNull().default(1),
  imageUrl: text("image_url").notNull().default(""),
  inStock: integer("in_stock", { mode: "boolean" }).notNull().default(true),
  specialOffer: integer("special_offer", { mode: "boolean" })
    .notNull()
    .default(false),
  maxPurchaseQuantity: integer("max_purchase_quantity"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  status: text("status").notNull().default("order_queued"),
  fulfillmentType: text("fulfillment_type").notNull(),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  deliveryX: integer("delivery_x"),
  deliveryY: integer("delivery_y"),
  deliveryZ: integer("delivery_z"),
  deliveryDimension: text("delivery_dimension"),
  pickupLocation: text("pickup_location"),
  estimatedReadyTime: text("estimated_ready_time"),
  total: integer("total").notNull(),
  dmFailed: integer("dm_failed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id),
  listingId: integer("listing_id").references(() => listings.id, {
    onDelete: "set null",
  }),
  name: text("name").notNull(),
  price: integer("price").notNull(),
  priceUnit: text("price_unit").notNull().default("stack"),
  pricePerCount: integer("price_per_count").notNull().default(1),
  quantity: integer("quantity").notNull(),
});

/** Unused since /dashboard was removed. Kept so drizzle-kit does not drop the table and its data. */
export const dashboardSettings = sqliteTable("dashboard_settings", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id),
  modulesJson: text("modules_json").notNull().default("{}"),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** Encrypted OAuth tokens. /youtube reads the "google" row; other providers are left over from /dashboard. */
export const dashboardOauthTokens = sqliteTable("dashboard_oauth_tokens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  provider: text("provider").notNull(),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc"),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  scopes: text("scopes"),
  metaJson: text("meta_json").notNull().default("{}"),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** Global shop configuration / store open toggle. Single row with id = 1. */
export const shopSettings = sqliteTable("shop_settings", {
  id: integer("id").primaryKey(),
  storeOpen: integer("store_open", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** Global retro visitor count. Single row with id = 1. */
export const retroVisitorCount = sqliteTable("retro_visitor_count", {
  id: integer("id").primaryKey(),
  count: integer("count").notNull().default(0),
});

/** Retro blog posts. Body is markdown; media is embedded by pasted URL. */
export const blogPosts = sqliteTable("blog_posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  visibility: text("visibility").notNull().default("public"),
  locationLabel: text("location_label"),
  timeZone: text("time_zone"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** Unused since /apply was removed. Kept so drizzle-kit does not drop the table and its data. */
export const applicationSnapshot = sqliteTable("application_snapshot", {
  id: integer("id").primaryKey(),
  statsJson: text("stats_json").notNull(),
  asOf: text("as_of").notNull(), // "YYYY-MM-DD"
});

/** UNO players. Separate from `users`, which are shop customers from the Discord server. */
export const unoAccounts = sqliteTable(
  "uno_accounts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    username: text("username").notNull(),
    discordId: text("discord_id"),
    passwordHash: text("password_hash"),
    elo: integer("elo").notNull().default(800),
    peakElo: integer("peak_elo").notNull().default(800),
    games: integer("games").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    uniqueIndex("uno_accounts_username_unique").on(sql`${table.username} COLLATE NOCASE`),
    uniqueIndex("uno_accounts_discord_id_unique").on(table.discordId),
  ],
);
