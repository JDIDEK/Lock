ALTER TABLE `account` ADD `last_sync_at` integer;--> statement-breakpoint
-- Installations existantes : reprend la dernière passe historique réussie (ms → s).
UPDATE `account` SET `last_sync_at` = (
	SELECT max(`updated_at`) / 1000 FROM `ingest_job`
	WHERE `ingest_job`.`account_id` = `account`.`account_id`
		AND `kind` = 'history' AND `state` = 'done'
);
