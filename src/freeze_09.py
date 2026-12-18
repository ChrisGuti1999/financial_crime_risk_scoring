"""Freeze Notebook 08B's decision using only the development snapshot."""
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from src.experiments import load_data
from src.train import build_model, ROOT

FOLDER = ROOT / "results" / "frozen_09"
CORE = ["Amount Paid", "outgoing_txn_count_24h", "time_since_last_outgoing_txn_minutes"]
MODELS = {
    "Final 12": CORE + ["outgoing_1h", "recipients_24h", "incoming_24h", "senders_24h",
                        "count_ratio", "incoming_gap_min", "mean_paid_24h", "usd_ratio"],
    "Challenger 7": CORE + ["outgoing_1h", "recipients_24h", "mean_paid_24h"],
    "Model C": CORE[:2],
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def freeze():
    FOLDER.mkdir(exist_ok=False)
    train = pd.concat(load_data())
    assert train.Timestamp.max() < pd.Timestamp("2022-09-09")
    manifest = dict(final="Final 12", train_rows=len(train), train_end_exclusive="2022-09-09",
                    test_days=["2022-09-09", "2022-09-10"], stress_from="2022-09-11",
                    primary="Mean daily average precision", budgets_per_day=[239, 500, 1803],
                    tie_seed=42, xgboost=xgb.__version__, models={})
    for name, features in MODELS.items():
        model = build_model(features)
        if name != "Model C":
            model.set_params(classifier__max_depth=4, classifier__n_estimators=200)
        columns = features + ["Payment Format"]
        model.fit(train[columns], train["Is Laundering"])
        path = FOLDER / (name.replace(" ", "_") + ".json")
        model[1].save_model(path)
        formats = model[0].named_transformers_["cat"].categories_[0].tolist()
        info = dict(numeric=features, formats=formats, file=path.name, sha256=digest(path))
        manifest["models"][name] = info
        sample = train.iloc[::100]
        np.testing.assert_allclose(score(sample, info), model.predict_proba(sample[columns])[:, 1], atol=1e-7)
    (FOLDER / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(manifest["train_rows"], "development rows. Frozen models verified.")


def score(frame, info):
    path = FOLDER / info["file"]
    if digest(path) != info["sha256"]:
        raise ValueError("Frozen model checksum mismatch")
    clf = xgb.XGBClassifier(n_jobs=4)
    clf.load_model(path)
    # Match the training encoder's column order and ignore unknown formats.
    flags = [frame["Payment Format"].eq(f).to_numpy() for f in info["formats"]]
    x = np.column_stack([frame[info["numeric"]].to_numpy(dtype=float), *flags])
    return clf.predict_proba(x)[:, 1]


if __name__ == "__main__":
    freeze()
