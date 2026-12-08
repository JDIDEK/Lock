CREATE TABLE `account` (
	`account_id` integer PRIMARY KEY NOT NULL,
	`persona_name` text,
	`avatar_url` text,
	`added_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ingest_job` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`account_id` integer NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_run_at` integer NOT NULL,
	`last_error` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ingest_job_kind_chk" CHECK(kind in ('history', 'bulk_players', 'bulk_self', 'detail')),
	CONSTRAINT "ingest_job_state_chk" CHECK(state in ('pending', 'running', 'done', 'failed'))
);
--> statement-breakpoint
CREATE INDEX `ingest_job_ready_idx` ON `ingest_job` (`state`,`next_run_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `ingest_job_kind_key_uq` ON `ingest_job` (`kind`,`key`);--> statement-breakpoint
CREATE TABLE `ingest_reject` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`reason` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ingest_reject_account_idx` ON `ingest_reject` (`account_id`);--> statement-breakpoint
CREATE TABLE `match` (
	`match_id` integer PRIMARY KEY NOT NULL,
	`start_time` integer NOT NULL,
	`duration_s` integer NOT NULL,
	`match_mode` integer NOT NULL,
	`game_mode` integer NOT NULL,
	`winning_team` integer,
	`average_badge` integer,
	`average_badge_team0` integer,
	`average_badge_team1` integer,
	`not_scored` integer,
	`low_pri_pool` integer,
	`bans_known` integer DEFAULT false NOT NULL,
	`has_players` integer DEFAULT false NOT NULL,
	`has_detail` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `match_start_time_idx` ON `match` (`start_time`);--> statement-breakpoint
CREATE TABLE `match_ban` (
	`match_id` integer NOT NULL,
	`hero_id` integer NOT NULL,
	PRIMARY KEY(`match_id`, `hero_id`),
	FOREIGN KEY (`match_id`) REFERENCES `match`(`match_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `match_player` (
	`match_id` integer NOT NULL,
	`player_slot` integer NOT NULL,
	`account_id` integer,
	`team` integer NOT NULL,
	`hero_id` integer NOT NULL,
	`pregame_hero_id` integer,
	`kills` integer NOT NULL,
	`deaths` integer NOT NULL,
	`assists` integer NOT NULL,
	`net_worth` integer NOT NULL,
	`last_hits` integer NOT NULL,
	`denies` integer NOT NULL,
	`level` integer,
	`assigned_lane` integer,
	`abandon_time_s` integer,
	PRIMARY KEY(`match_id`, `player_slot`),
	FOREIGN KEY (`match_id`) REFERENCES `match`(`match_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `match_player_hero_idx` ON `match_player` (`hero_id`);--> statement-breakpoint
CREATE INDEX `match_player_account_idx` ON `match_player` (`account_id`);--> statement-breakpoint
CREATE TABLE `my_death` (
	`account_id` integer NOT NULL,
	`match_id` integer NOT NULL,
	`seq` integer NOT NULL,
	`game_time_s` integer NOT NULL,
	`killer_slot` integer,
	`time_to_kill_s` real,
	`death_duration_s` integer,
	`death_x` real,
	`death_y` real,
	PRIMARY KEY(`account_id`, `match_id`, `seq`)
);
--> statement-breakpoint
CREATE TABLE `my_final_stats` (
	`account_id` integer NOT NULL,
	`match_id` integer NOT NULL,
	`stats` text NOT NULL,
	PRIMARY KEY(`account_id`, `match_id`)
);
--> statement-breakpoint
CREATE TABLE `my_item` (
	`account_id` integer NOT NULL,
	`match_id` integer NOT NULL,
	`seq` integer NOT NULL,
	`item_id` integer NOT NULL,
	`upgrade_id` integer NOT NULL,
	`game_time_s` integer NOT NULL,
	`sold_time_s` integer,
	`net_worth_at_buy` integer,
	`imbued_ability_id` integer,
	PRIMARY KEY(`account_id`, `match_id`, `seq`)
);
--> statement-breakpoint
CREATE INDEX `my_item_item_idx` ON `my_item` (`item_id`);--> statement-breakpoint
CREATE TABLE `my_match` (
	`account_id` integer NOT NULL,
	`match_id` integer NOT NULL,
	`start_time` integer NOT NULL,
	`hero_id` integer NOT NULL,
	`team` integer NOT NULL,
	`outcome` text NOT NULL,
	`outcome_source` text NOT NULL,
	`badge` integer,
	`ranked_delta` integer,
	`calibration_left` integer,
	`used_demotion_protection` integer,
	`kills` integer NOT NULL,
	`deaths` integer NOT NULL,
	`assists` integer NOT NULL,
	`net_worth` integer NOT NULL,
	`last_hits` integer NOT NULL,
	`denies` integer NOT NULL,
	`hero_level` integer,
	`abandoned_time_s` integer,
	PRIMARY KEY(`account_id`, `match_id`),
	FOREIGN KEY (`account_id`) REFERENCES `account`(`account_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`match_id`) REFERENCES `match`(`match_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "my_match_outcome_chk" CHECK(outcome in ('win', 'loss', 'abandon', 'penalized', 'party_penalized', 'not_scored', 'invalid')),
	CONSTRAINT "my_match_outcome_source_chk" CHECK(outcome_source in ('api', 'derive'))
);
--> statement-breakpoint
CREATE INDEX `my_match_account_time_idx` ON `my_match` (`account_id`,`start_time`);--> statement-breakpoint
CREATE TABLE `ref_cache` (
	`route` text NOT NULL,
	`params` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`body` text NOT NULL,
	PRIMARY KEY(`route`, `params`)
);
