-- Do not silently expand existing OAuth grants or their refresh sessions.
ALTER TABLE mcp_oauth_grants ADD COLUMN bank_access INTEGER NOT NULL DEFAULT 0 CHECK(bank_access IN (0,1));
ALTER TABLE mcp_oauth_sessions ADD COLUMN bank_access INTEGER NOT NULL DEFAULT 0 CHECK(bank_access IN (0,1));
