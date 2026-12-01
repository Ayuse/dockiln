CREATE TABLE public_budget(bucket TEXT NOT NULL, hour BIGINT NOT NULL, count BIGINT NOT NULL, PRIMARY KEY(bucket,hour));
CREATE TABLE migration_requests(id TEXT PRIMARY KEY, email TEXT NOT NULL, note TEXT NOT NULL, created BIGINT NOT NULL);
