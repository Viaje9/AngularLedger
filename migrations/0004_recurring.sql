-- Monthly rules are separate from the ledger. Only confirmed occurrences create entries.
CREATE TABLE recurring_plans (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  tag_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  mode TEXT NOT NULL CHECK (mode IN ('fixed','variable','installment')),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor BETWEEN 0 AND 9007199254740991),
  start_date TEXT NOT NULL,
  terms INTEGER NOT NULL,
  auto_post INTEGER NOT NULL CHECK (auto_post IN (0,1)),
  auto_from TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  next_date TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(account_id,id),
  FOREIGN KEY(account_id,tag_id,kind) REFERENCES tags(account_id,id,kind) ON DELETE RESTRICT,
  CHECK (mode='variable' OR amount_minor>0),
  CHECK (mode!='variable' OR auto_post=0),
  CHECK ((mode='installment' AND kind='expense' AND terms BETWEEN 2 AND 120
          AND amount_minor%100=0 AND amount_minor>=100*terms)
      OR (mode!='installment' AND terms=0))
);
CREATE INDEX recurring_due ON recurring_plans(active,next_date,account_id);

CREATE TABLE recurring_occurrences (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  period INTEGER NOT NULL CHECK (period>0),
  due_date TEXT NOT NULL,
  occurred_at_ms INTEGER NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  tag_id TEXT NOT NULL,
  estimate_minor INTEGER NOT NULL CHECK (estimate_minor>=0),
  auto_post INTEGER NOT NULL CHECK (auto_post IN (0,1)),
  status TEXT NOT NULL CHECK (status IN ('pending','posted','skipped')),
  post_batch TEXT,
  PRIMARY KEY(account_id,id),
  UNIQUE(account_id,plan_id,period),
  FOREIGN KEY(account_id,plan_id) REFERENCES recurring_plans(account_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(account_id,tag_id,kind) REFERENCES tags(account_id,id,kind) ON DELETE RESTRICT,
  CHECK ((status='posted')=(post_batch IS NOT NULL))
);
CREATE INDEX recurring_inbox ON recurring_occurrences(account_id,status,due_date);
CREATE INDEX recurring_month ON recurring_occurrences(account_id,due_date);
CREATE INDEX recurring_post ON recurring_occurrences(post_batch) WHERE post_batch IS NOT NULL;

-- One operational checkpoint, updated only by the scheduled handler.
CREATE TABLE recurring_job_status (
  id INTEGER PRIMARY KEY CHECK (id=1),
  scheduled_at_ms INTEGER NOT NULL,
  completed_at_ms INTEGER NOT NULL
);
