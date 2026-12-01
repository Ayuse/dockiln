CREATE TABLE staged_outputs(id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), storage TEXT NOT NULL, ready INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX staged_job ON staged_outputs(job,ready);
