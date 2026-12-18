"""Run from project root with python -m src.train (local dependencies only)."""
import json

import numpy as np
import pandas as pd
import xgboost
from sklearn.compose import ColumnTransformer
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from xgboost import XGBClassifier

from .predict import MODELS, Predictor

ROOT = MODELS.parent
FEATURES = ["Amount Paid", "Payment Format", "outgoing_txn_count_24h"]


def velocity(df):
    """Input sorted by originating account and time. Count [t-24h, t)."""
    ids = df["originating_account_id"].to_numpy()
    times = df["Timestamp"].to_numpy(dtype="datetime64[ns]")
    boundaries = np.r_[0, np.flatnonzero(ids[1:] != ids[:-1]) + 1, len(df)]
    counts = np.empty(len(df), dtype=np.int32)
    for start, end in zip(boundaries[:-1], boundaries[1:]):
        t = times[start:end]
        counts[start:end] = t.searchsorted(t) - t.searchsorted(t - np.timedelta64(24, "h"))
    return counts


def partitions(path):
    df = pd.read_csv(path, dtype={"Account": "string"}, usecols=[
        "Timestamp", "From Bank", "Account", "Amount Paid", "Payment Currency",
        "Payment Format", "Is Laundering",
    ])
    df["Timestamp"] = pd.to_datetime(df["Timestamp"], format="%Y/%m/%d %H:%M")
    df["originating_account_id"] = df.groupby(["From Bank", "Account"], sort=False).ngroup()
    df = df.sort_values(["originating_account_id", "Timestamp"]).reset_index(drop=True)
    df["outgoing_txn_count_24h"] = velocity(df)
    time = df["Timestamp"]
    usd = df["Payment Currency"] == "US Dollar"
    warmup = time.min() + pd.Timedelta(hours=24)
    return (df[usd & (time >= warmup) & (time < "2022-09-08")],
            df[usd & (time >= "2022-09-08") & (time < "2022-09-09")])


def build_model(numeric_features):
    return Pipeline([
        ("preprocessor", ColumnTransformer([
            ("num", "passthrough", numeric_features),
            ("cat", OneHotEncoder(sparse_output=False, handle_unknown="ignore"), ["Payment Format"]),
        ])),
        ("classifier", XGBClassifier(
            n_estimators=100, max_depth=3, learning_rate=0.1,
            objective="binary:logistic", tree_method="hist",
            eval_metric="aucpr", random_state=42, n_jobs=4,
        )),
    ])


def main():
    train, val = partitions(ROOT / "data/raw/HI-Small_Trans.csv")
    pipeline = build_model(["Amount Paid", "outgoing_txn_count_24h"])
    pipeline.fit(train[FEATURES], train["Is Laundering"])
    scores = pipeline.predict_proba(val[FEATURES])[:, 1]
    y = val["Is Laundering"].to_numpy()
    order = np.lexsort((np.random.default_rng(42).permutation(len(val)), -scores))
    ranks = np.empty(len(val), dtype=int)
    ranks[order] = np.arange(1, len(val) + 1)
    formats = pipeline[0].named_transformers_["cat"].categories_[0].tolist()
    raw = pipeline[1].get_booster().save_raw(raw_format="json")
    predictor = Predictor(json.loads(raw)["learner"], formats)
    predicted = np.fromiter(
        (predictor.score(*row) for row in val[FEATURES].itertuples(index=False, name=None)),
        dtype=np.float32,
    )
    error = float(np.max(np.abs(predicted - scores)))
    print("Maximum absolute error:", error)
    np.testing.assert_allclose(predicted, scores, atol=1e-6, rtol=0)
    metadata = {
        "version": "notebook-04-c", "xgboost": xgboost.__version__,
        "payment_formats": formats, "features": pipeline[0].get_feature_names_out().tolist(),
        "training_rows": len(train), "validation_rows": len(val),
        "validation_positives": int(y.sum()), "roc_auc": float(roc_auc_score(y, scores)),
        "average_precision": float(average_precision_score(y, scores)),
        "cases_captured": {str(k): int(y[order[:k]].sum()) for k in [239, 1803]},
        "max_absolute_error": error,
    }
    print(metadata)
    MODELS.mkdir(exist_ok=True)
    (MODELS / "model.json").write_bytes(raw)
    (MODELS / "metadata.json").write_text(json.dumps(metadata, indent=2) + "\n")
    output = val[FEATURES].copy()
    output.columns = ["amount", "payment_format", "velocity"]
    output.insert(0, "id", np.arange(1, len(val) + 1))
    output["score"], output["label"], output["rank"] = scores, y, ranks
    (ROOT / "results").mkdir(exist_ok=True)
    output.to_csv(ROOT / "results/validation.csv", index=False)


if __name__ == "__main__":
    main()
