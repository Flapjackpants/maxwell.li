CREATE TABLE `uno_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`username` text NOT NULL,
	`discord_id` text,
	`password_hash` text,
	`elo` integer DEFAULT 800 NOT NULL,
	`peak_elo` integer DEFAULT 800 NOT NULL,
	`games` integer DEFAULT 0 NOT NULL,
	`wins` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uno_accounts_username_unique` ON `uno_accounts` (`username` COLLATE NOCASE);
--> statement-breakpoint
CREATE UNIQUE INDEX `uno_accounts_discord_id_unique` ON `uno_accounts` (`discord_id`);
