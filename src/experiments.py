"""Local validation helpers for Notebooks 05–08."""
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, roc_auc_score

from .train import build_model

ACCOUNT = "originating_account_id"
LABEL = "Is Laundering"


def metrics(y, scores, tie):
    ranked = y[np.lexsort((tie, -scores))]
    return {"AP": average_precision_score(y, scores), "ROC-AUC": roc_auc_score(y, scores),
            **{f"Cases@{k}": ranked[:k].sum() for k in (239, 500, 1803)}}


def account_check(train, val, base, feature, predict, tie):
    y = val[LABEL].to_numpy()
    accounts = val[ACCOUNT].to_numpy()
    variants = {"C": base, "C + feature": base + [feature]}
    scores = {key: predict(train, val, cols) for key, cols in variants.items()}

    def contribution(s):
        # All rows tied at a score share the same threshold precision.
        positives = s[y == 1]
        precision = np.array([y[s >= t].mean() for t in positives])
        return pd.Series(precision / len(positives), index=accounts[y == 1]).groupby(level=0).sum()

    gain = contribution(scores["C + feature"]) - contribution(scores["C"])
    leader = gain.idxmax()
    keep = accounts != leader
    print(f"Account {leader}: {sum(~keep)} rows, {y[~keep].sum()} positives, "
          f"{gain.max():.5f} of {gain.sum():.5f} net AP gain ({gain.max()/gain.sum():.1%}).")
    print(f"Positive contributions from {(gain > 0).sum()} of {len(gain)} accounts with labels.")
    rows = {}
    for key, cols in variants.items():
        rows["All / " + key] = metrics(y, scores[key], tie)
        reduced = predict(train[train[ACCOUNT] != leader], val[keep], cols)
        rows["Excluded / " + key] = metrics(y[keep], reduced, tie[keep])
    assert np.isclose(gain.sum(), rows["All / C + feature"]["AP"] - rows["All / C"]["AP"])
    print(pd.DataFrame.from_dict(rows, orient="index").round(5).to_string())


def load_data():
    path = Path(__file__).resolve().parents[1] / "results/phase_two.parquet"
    if not path.exists():
        raise FileNotFoundError("Run Notebook 05 first to create the local feature snapshot.")
    data = duckdb.read_parquet(str(path)).df()
    train = data[data.Timestamp < "2022-09-08"]
    val = data[data.Timestamp >= "2022-09-08"]
    assert len(train) == 975764 and len(val) == 180251 and val.Timestamp.max() < pd.Timestamp("2022-09-09")
    return train, val


def score_model(train, val, numeric, **params):
    columns = numeric + ["Payment Format"]
    model = build_model(numeric)
    model.named_steps["classifier"].set_params(**params)
    model.fit(train[columns], train[LABEL])
    return model.predict_proba(val[columns])[:, 1]
