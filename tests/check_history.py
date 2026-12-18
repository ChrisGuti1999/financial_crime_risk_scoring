"""Run python tests/check_history.py from the repository root with the raw CSV."""
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd


def check(payments, sample):
    # Keep all events involving the sampled originators, including non-USD history.
    sender = payments["From Bank"].astype(str) + ":" + payments["Account"]
    receiver = payments["To Bank"].astype(str) + ":" + payments["Account.1"]
    accounts = sender.loc[sample].unique()
    rows = payments[sender.isin(accounts) | receiver.isin(accounts)].copy()
    rows["sender"], rows["receiver"] = sender, receiver
    transactions = rows.rename_axis("row_id").reset_index()
    actual = duckdb.sql(Path("src/behaviour.sql").read_text()).df().set_index("row_id")
    sent = rows.groupby("sender")
    received = rows[rows.sender != rows.receiver].groupby("receiver")
    empty = rows.iloc[:0]

    for i in sample:
        account = sender[i]
        t = rows.at[i, "Timestamp"]
        start = t - pd.Timedelta(days=1)
        out = sent.get_group(account)
        out = out[(out.Timestamp >= start) & (out.Timestamp < t)]
        external = out[out.receiver != account]
        inc = received.get_group(account) if account in received.groups else empty
        earlier = inc[inc.Timestamp < t]
        inc = earlier[earlier.Timestamp >= start]
        gap = (t - earlier.Timestamp.max()).total_seconds() / 60
        mean = out.loc[out["Payment Currency"] == "US Dollar", "Amount Paid"].mean()
        paid = external.loc[external["Payment Currency"] == "US Dollar", "Amount Paid"].sum()
        amount_in = inc.loc[inc["Receiving Currency"] == "US Dollar", "Amount Received"].sum()
        expected = [
            (out.Timestamp >= t - pd.Timedelta(hours=1)).sum(), len(out),
            external.receiver.nunique(), len(inc), inc.sender.nunique(), gap,
            len(inc) / len(external) if len(external) else np.nan,
            mean, rows.at[i, "Amount Paid"] - mean, amount_in / paid if paid else np.nan,
        ]
        np.testing.assert_allclose(actual.loc[i].to_numpy(dtype=float, na_value=np.nan),
                                   expected, rtol=1e-8, atol=1e-7, err_msg=f"row {i}")
    print(len(sample), "rows matched")


if __name__ == "__main__":
    df = pd.read_csv("data/raw/HI-Small_Trans.csv", dtype={"Account": "string", "Account.1": "string"})
    df["Timestamp"] = pd.to_datetime(df["Timestamp"], format="%Y/%m/%d %H:%M")
    df = df[df.Timestamp < "2022-09-09"]
    candidates = df[(df.Timestamp >= "2022-09-02") & (df["Payment Currency"] == "US Dollar")]
    check(df, candidates.sample(1000, random_state=42).index)

    # Same account text at different banks, exact boundaries, self-payment and ties.
    fixture = pd.DataFrame([
        ["2022-09-01 12:00", 1, "A", 2, "A", 20, "US Dollar", 20, "US Dollar"],
        ["2022-09-02 11:00", 1, "A", 2, "A", 10, "Euro", 10, "Euro"],
        ["2022-09-02 11:10", 1, "A", 1, "A", 4, "US Dollar", 4, "US Dollar"],
        ["2022-09-02 11:50", 2, "A", 1, "A", 8, "US Dollar", 7, "Euro"],
        ["2022-09-02 12:00", 2, "A", 1, "A", 99, "US Dollar", 99, "US Dollar"],
        ["2022-09-02 12:00", 1, "A", 3, "C", 15, "US Dollar", 15, "US Dollar"],
        ["2022-09-02 12:00", 3, "C", 1, "A", 15, "US Dollar", 15, "US Dollar"],
    ], columns=["Timestamp","From Bank","Account","To Bank","Account.1","Amount Received",
                "Receiving Currency","Amount Paid","Payment Currency"])
    fixture["Timestamp"] = pd.to_datetime(fixture["Timestamp"])
    check(fixture, [4, 5, 6])
