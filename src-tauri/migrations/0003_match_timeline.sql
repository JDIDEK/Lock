CREATE TABLE `coach_goal` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`metric` text NOT NULL,
	`hero_id` integer,
	`baseline_pct` real NOT NULL,
	`baseline_n` integer NOT NULL,
	`created_at` integer NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`account_id`) REFERENCES `account`(`account_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `coach_goal_account_idx` ON `coach_goal` (`account_id`);--> statement-breakpoint
CREATE TABLE `match_timeline` (
	`match_id` integer PRIMARY KEY NOT NULL,
	`body` text NOT NULL,
	`lead_540` integer,
	`lead_900` integer,
	`lead_1200` integer,
	FOREIGN KEY (`match_id`) REFERENCES `match`(`match_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Avant la v0.3, le mode démo écrivait ses références fictives sous les mêmes clés que
-- les vraies, et un mois terminé n'était jamais relu. Ce cache se retélécharge seul.
DELETE FROM `ref_cache`;
--> statement-breakpoint
-- Ancien profil de démonstration : son identifiant est celui d'un vrai compte Steam.
-- Il est effacé (données fictives) ; la démo se relance d'un clic avec un autre identifiant.
DELETE FROM `my_item` WHERE account_id = 900000001 AND match_id BETWEEN 99000000 AND 99000083;
--> statement-breakpoint
DELETE FROM `my_final_stats` WHERE account_id = 900000001 AND match_id BETWEEN 99000000 AND 99000083;
--> statement-breakpoint
DELETE FROM `my_death` WHERE account_id = 900000001 AND match_id BETWEEN 99000000 AND 99000083;
--> statement-breakpoint
DELETE FROM `match` WHERE match_id BETWEEN 99000000 AND 99000083
  AND match_id IN (SELECT match_id FROM my_match WHERE account_id = 900000001);
--> statement-breakpoint
DELETE FROM `account` WHERE account_id = 900000001 AND persona_name = 'LockIQ Demo';
