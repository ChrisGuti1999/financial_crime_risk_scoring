-- One timeline per bank/account. All timestamps have minute precision.
WITH payments AS (
    SELECT row_id, "Timestamp" AS ts,
           "From Bank" || ':' || "Account" AS sender,
           "To Bank" || ':' || "Account.1" AS recipient,
           "Payment Currency" = 'US Dollar' AS paid_usd,
           "Amount Paid" AS paid,
           CASE WHEN "Receiving Currency" = 'US Dollar' THEN "Amount Received" END AS received_usd
    FROM transactions
    WHERE "Timestamp" < '2022-09-09'
),
events AS (
    SELECT row_id, ts, sender AS account, recipient AS other, true AS outgoing,
           paid_usd, CASE WHEN paid_usd THEN paid END AS usd
    FROM payments
    UNION ALL
    SELECT row_id, ts, recipient, sender, false, false, received_usd
    FROM payments WHERE sender <> recipient
),
history AS (
    SELECT row_id, ts, outgoing, paid_usd, usd,
        count(*) FILTER (WHERE outgoing) OVER hour_window AS outgoing_1h,
        count(*) FILTER (WHERE outgoing) OVER day_window AS outgoing_24h,
        count(DISTINCT other) FILTER (WHERE outgoing AND other <> account) OVER day_window AS recipients_24h,
        count(*) FILTER (WHERE NOT outgoing) OVER day_window AS incoming_24h,
        count(DISTINCT other) FILTER (WHERE NOT outgoing) OVER day_window AS senders_24h,
        date_diff('minute', max(ts) FILTER (WHERE NOT outgoing) OVER past, ts)::DOUBLE AS incoming_gap_min,
        count(*) FILTER (WHERE outgoing AND other <> account) OVER day_window AS external_out,
        avg(usd) FILTER (WHERE outgoing) OVER day_window AS mean_paid_24h,
        sum(usd) FILTER (WHERE outgoing AND other <> account) OVER day_window AS paid_out,
        sum(usd) FILTER (WHERE NOT outgoing) OVER day_window AS paid_in
    FROM events
    WINDOW
        hour_window AS (PARTITION BY account ORDER BY ts RANGE BETWEEN INTERVAL 1 HOUR PRECEDING AND INTERVAL 1 MINUTE PRECEDING),
        day_window AS (PARTITION BY account ORDER BY ts RANGE BETWEEN INTERVAL 24 HOUR PRECEDING AND INTERVAL 1 MINUTE PRECEDING),
        past AS (PARTITION BY account ORDER BY ts RANGE BETWEEN UNBOUNDED PRECEDING AND INTERVAL 1 MINUTE PRECEDING)
)
SELECT row_id, outgoing_1h, outgoing_24h, recipients_24h, incoming_24h, senders_24h,
       incoming_gap_min, incoming_24h / nullif(external_out, 0) AS count_ratio,
       mean_paid_24h, usd - mean_paid_24h AS amount_deviation,
       coalesce(paid_in, 0) / nullif(paid_out, 0) AS usd_ratio
FROM history
WHERE outgoing AND paid_usd AND ts >= '2022-09-02'
