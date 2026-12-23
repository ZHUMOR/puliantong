CREATE TABLE trips (id TEXT PRIMARY KEY, version INTEGER NOT NULL, cutoff INTEGER NOT NULL, payload TEXT NOT NULL, owners TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX trips_deadline ON trips(cutoff);
--> statement-breakpoint
CREATE TABLE trip_quotes (id TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE trip_usage (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, used INTEGER NOT NULL);
