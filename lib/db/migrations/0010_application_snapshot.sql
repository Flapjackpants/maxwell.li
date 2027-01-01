CREATE TABLE `application_snapshot` (
	`id` integer PRIMARY KEY NOT NULL,
	`stats_json` text NOT NULL,
	`as_of` text NOT NULL
);
