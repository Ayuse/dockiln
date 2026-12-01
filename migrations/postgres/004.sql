CREATE TABLE auth_budget(bucket TEXT NOT NULL, minute BIGINT NOT NULL, count BIGINT NOT NULL, PRIMARY KEY(bucket,minute));
