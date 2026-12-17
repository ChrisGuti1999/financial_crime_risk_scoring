CREATE SCHEMA IF NOT EXISTS portfolio;
CREATE TABLE IF NOT EXISTS portfolio.validation (
    id integer PRIMARY KEY,
    amount double precision NOT NULL CHECK (amount >= 0),
    payment_format text NOT NULL,
    velocity integer NOT NULL CHECK (velocity >= 0),
    score double precision NOT NULL CHECK (score BETWEEN 0 AND 1),
    label smallint NOT NULL CHECK (label IN (0,1)),
    rank integer UNIQUE NOT NULL CHECK (rank > 0)
);
CREATE TABLE IF NOT EXISTS portfolio.metrics (
    version text PRIMARY KEY,
    report jsonb NOT NULL
);
GRANT USAGE ON SCHEMA portfolio TO portfolio_reader;
GRANT SELECT ON portfolio.validation, portfolio.metrics TO portfolio_reader;
