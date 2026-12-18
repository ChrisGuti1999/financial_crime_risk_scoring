CREATE TABLE portfolio.test09 (
    day date NOT NULL, id integer PRIMARY KEY, amount double precision NOT NULL,
    velocity integer NOT NULL, outgoing_gap double precision, outgoing_1h integer,
    recipients integer, incoming integer, senders integer, count_ratio double precision,
    incoming_gap double precision, mean_paid double precision, usd_ratio double precision,
    payment_format text NOT NULL, score double precision NOT NULL CHECK(score BETWEEN 0 AND 1),
    challenger double precision NOT NULL, baseline double precision NOT NULL,
    rank integer NOT NULL CHECK(rank > 0), UNIQUE(day, rank)
);
CREATE TABLE portfolio.shap09 (
    id integer PRIMARY KEY REFERENCES portfolio.test09, contributions jsonb NOT NULL
);
GRANT SELECT ON portfolio.test09, portfolio.shap09 TO portfolio_reader;
