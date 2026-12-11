CREATE TABLE `addresses` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`line1` text NOT NULL,
	`line2` text,
	`city` text NOT NULL,
	`state` text NOT NULL,
	`zip` text NOT NULL,
	`home_type` text DEFAULT 'Home' NOT NULL,
	`is_current` integer DEFAULT true NOT NULL,
	`source` text NOT NULL,
	`verification` text,
	`dpv_match_code` text,
	`vacant` integer DEFAULT false NOT NULL,
	`no_stat` integer DEFAULT false NOT NULL,
	`verified_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `addresses_household_current_idx` ON `addresses` (`household_id`,`is_current`);--> statement-breakpoint
CREATE TABLE `cards_sent` (
	`household_id` text NOT NULL,
	`year` integer NOT NULL,
	`note` text,
	PRIMARY KEY(`household_id`, `year`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `confirmation_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`year` integer NOT NULL,
	`sent_at` integer,
	`reminded_at` integer,
	`responded_at` integer,
	`response` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `confirmation_requests_household_year_idx` ON `confirmation_requests` (`household_id`,`year`);--> statement-breakpoint
CREATE TABLE `households` (
	`id` text PRIMARY KEY NOT NULL,
	`card_name` text NOT NULL,
	`contact_of` text,
	`relationship` text,
	`first_name` text,
	`last_name` text,
	`first_name2` text,
	`last_name2` text,
	`email` text,
	`phone` text,
	`status` text DEFAULT 'Active' NOT NULL,
	`notes` text,
	`last_confirmed_year` integer,
	`confirm_token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `households_confirmToken_unique` ON `households` (`confirm_token`);