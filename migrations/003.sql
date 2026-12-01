ALTER TABLE jobs ADD COLUMN format TEXT NOT NULL DEFAULT 'pdf';
ALTER TABLE jobs ADD COLUMN request_key TEXT;
ALTER TABLE jobs ADD COLUMN request_hash TEXT;
CREATE UNIQUE INDEX jobs_request_key ON jobs(tenant,request_key) WHERE request_key IS NOT NULL;
CREATE TABLE destinations(tenant TEXT PRIMARY KEY REFERENCES tenants(id), config TEXT NOT NULL);
