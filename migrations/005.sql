ALTER TABLE keys ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE templates ADD COLUMN slug TEXT;
CREATE UNIQUE INDEX workspace_template_slug ON templates(tenant,slug) WHERE slug IS NOT NULL;
ALTER TABLE jobs ADD COLUMN sandbox INTEGER NOT NULL DEFAULT 0;
ALTER TABLE jobs ADD COLUMN expires_at INTEGER;
CREATE INDEX jobs_expiry ON jobs(expires_at) WHERE expires_at IS NOT NULL;
CREATE TABLE request_logs(id TEXT PRIMARY KEY,tenant TEXT NOT NULL REFERENCES tenants(id),method TEXT NOT NULL,route TEXT NOT NULL,status INTEGER NOT NULL,duration INTEGER NOT NULL,created INTEGER NOT NULL);
CREATE INDEX request_logs_workspace ON request_logs(tenant,created);
CREATE TABLE billing_customers(tenant TEXT PRIMARY KEY REFERENCES tenants(id),customer TEXT UNIQUE NOT NULL);
