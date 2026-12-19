-- An existing ledger keeps its history and starts with no linked banks.
CREATE TABLE bank_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  name TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 24),
  initial_minor INTEGER NOT NULL CHECK (typeof(initial_minor)='integer' AND initial_minor BETWEEN 0 AND 999999999999),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE(account_id, id),
  UNIQUE(account_id, name)
);

ALTER TABLE ledger_entries ADD COLUMN bank_id TEXT REFERENCES bank_accounts(id) ON DELETE RESTRICT;
ALTER TABLE ledger_entries ADD COLUMN income_source TEXT NOT NULL DEFAULT '';
ALTER TABLE ledger_entries ADD COLUMN recorded_at_ms INTEGER;
CREATE INDEX ledger_bank ON ledger_entries(account_id,bank_id,occurred_at_ms) WHERE bank_id IS NOT NULL;

-- Until confirmation a pending item follows its rule's bank. Once posted,
-- the entry is authoritative, including any subsequent edits or deletion.
ALTER TABLE recurring_plans ADD COLUMN bank_id TEXT REFERENCES bank_accounts(id) ON DELETE RESTRICT
  CHECK (bank_id IS NULL OR auto_post=0);
ALTER TABLE recurring_plans ADD COLUMN income_source TEXT NOT NULL DEFAULT '';
CREATE INDEX plan_bank ON recurring_plans(account_id,bank_id) WHERE bank_id IS NOT NULL;

-- A transfer is a single record, never two independently mutable ledger entries.
-- For adjustments preserve the observed before/after values even after backdated edits.
CREATE TABLE bank_operations (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  bank_id TEXT NOT NULL,
  other_id TEXT,
  occurred_at_ms INTEGER NOT NULL,
  delta_minor INTEGER NOT NULL CHECK (typeof(delta_minor)='integer' AND delta_minor<>0),
  before_minor INTEGER,
  after_minor INTEGER,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note)<=60),
  PRIMARY KEY(account_id,id),
  FOREIGN KEY(account_id,bank_id) REFERENCES bank_accounts(account_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(account_id,other_id) REFERENCES bank_accounts(account_id,id) ON DELETE RESTRICT,
  CHECK ((other_id IS NOT NULL AND other_id<>bank_id AND delta_minor<0
          AND before_minor IS NULL AND after_minor IS NULL)
      OR (other_id IS NULL AND typeof(before_minor)='integer' AND typeof(after_minor)='integer'
          AND after_minor>=0 AND after_minor-before_minor=delta_minor))
);
CREATE INDEX bank_operations_from ON bank_operations(account_id,bank_id);
CREATE INDEX bank_operations_to ON bank_operations(account_id,other_id) WHERE other_id IS NOT NULL;

-- One signed stream feeds both balance and history. Reassigning, editing or
-- deleting an entry therefore needs no compensating writes to a balance cache.
CREATE VIEW bank_movements AS
  SELECT account_id,bank_id,id,kind,occurred_at_ms,recorded_at_ms,
    CASE kind WHEN 'income' THEN amount_minor ELSE -amount_minor END AS delta_minor,
    NULL AS other_id, NULL AS before_minor, NULL AS after_minor, description AS note,
    income_source,tag_id
  FROM ledger_entries WHERE bank_id IS NOT NULL
  UNION ALL
  SELECT account_id,bank_id,id,CASE WHEN other_id IS NULL THEN 'adjust' ELSE 'transfer' END,
    occurred_at_ms,occurred_at_ms,delta_minor,other_id,before_minor,after_minor,note,'',NULL
  FROM bank_operations
  UNION ALL
  SELECT account_id,other_id,id,'transfer',occurred_at_ms,occurred_at_ms,-delta_minor,
    bank_id,NULL,NULL,note,'',NULL FROM bank_operations WHERE other_id IS NOT NULL;

-- Updated timestamps are metadata only. The guards also prevent cross-ledger
-- links from SQL importers that bypass the Worker.
CREATE TRIGGER bank_entry_insert AFTER INSERT ON ledger_entries WHEN NEW.bank_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'invalid bank') WHERE NOT EXISTS (
    SELECT 1 FROM bank_accounts WHERE account_id=NEW.account_id AND id=NEW.bank_id);
  UPDATE bank_accounts SET updated_at_ms=MAX(updated_at_ms,COALESCE(NEW.recorded_at_ms,NEW.occurred_at_ms))
    WHERE account_id=NEW.account_id AND id=NEW.bank_id;
END;
CREATE TRIGGER bank_entry_change AFTER UPDATE ON ledger_entries WHEN NEW.bank_id IS NOT NULL OR OLD.bank_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'invalid bank') WHERE NEW.bank_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM bank_accounts WHERE account_id=NEW.account_id AND id=NEW.bank_id);
  UPDATE bank_accounts SET updated_at_ms=MAX(updated_at_ms,CAST(unixepoch('subsec')*1000 AS INTEGER))
    WHERE account_id=NEW.account_id AND id IN (NEW.bank_id,OLD.bank_id);
END;
CREATE TRIGGER bank_entry_delete AFTER DELETE ON ledger_entries WHEN OLD.bank_id IS NOT NULL
BEGIN
  UPDATE bank_accounts SET updated_at_ms=MAX(updated_at_ms,CAST(unixepoch('subsec')*1000 AS INTEGER))
    WHERE account_id=OLD.account_id AND id=OLD.bank_id;
END;
CREATE TRIGGER bank_plan_insert BEFORE INSERT ON recurring_plans WHEN NEW.bank_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'invalid bank') WHERE NOT EXISTS (
    SELECT 1 FROM bank_accounts WHERE account_id=NEW.account_id AND id=NEW.bank_id);
END;
CREATE TRIGGER bank_plan_change BEFORE UPDATE OF bank_id,account_id ON recurring_plans WHEN NEW.bank_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'invalid bank') WHERE NOT EXISTS (
    SELECT 1 FROM bank_accounts WHERE account_id=NEW.account_id AND id=NEW.bank_id);
END;
CREATE TRIGGER bank_operation_insert AFTER INSERT ON bank_operations
BEGIN
  UPDATE bank_accounts SET updated_at_ms=MAX(updated_at_ms,NEW.occurred_at_ms)
    WHERE account_id=NEW.account_id AND id IN (NEW.bank_id,NEW.other_id);
END;
