CREATE TABLE workspace_identities (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  tenant TEXT NOT NULL UNIQUE REFERENCES tenants(id),
  PRIMARY KEY (issuer, subject)
);
