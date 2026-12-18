"""Build the local deployment snapshot from Notebook 09's two test days."""
import json
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

from src.freeze_09 import FOLDER, score
from src.experiments import metrics
from src.predict import Predictor

OUT = FOLDER.parent / "release"


def prepare(test):
    OUT.mkdir(exist_ok=True)
    spec = json.loads((FOLDER / "manifest.json").read_text())
    final = spec["models"]["Final 12"]
    numeric, formats = final["numeric"], final["formats"]
    names = numeric + ["Payment Format"]
    assert len(test) == 322621 and test.label.sum() == 368
    impl = Predictor.final()
    booster = xgb.Booster(params={"nthread": 4})
    booster.load_model(FOLDER / final["file"])
    daily, explanations = [], []
    importance = np.zeros(len(names))
    for day, frame in test.groupby(test.Timestamp.dt.date):
        print(day, len(frame), flush=True)
        y = frame.label.to_numpy()
        tie = np.random.default_rng(42).permutation(len(y))
        df = frame[names].reset_index(drop=True).copy()
        df.insert(0, "day", str(day))
        df.insert(1, "id", np.arange(len(frame)) + (1000000 if day.day == 10 else 0) + 1)
        for name, info in spec["models"].items():
            scores = score(frame, info)
            df[name] = scores
            m = metrics(y, scores, tie)
            daily.append(dict(day=str(day), name=name, ap=float(m["AP"]), roc_auc=float(m["ROC-AUC"]),
                              **{f"hits{k}": int(m[f"Cases@{k}"]) for k in spec["budgets_per_day"]}))
        df["rank"] = np.lexsort((tie, -df["Final 12"].to_numpy())).argsort() + 1
        enc = np.column_stack([df[numeric].to_numpy(dtype=float)] +
                              [df["Payment Format"].eq(f).to_numpy() for f in formats]).astype("float32")
        shap = booster.predict(xgb.DMatrix(enc, nthread=4), pred_contribs=True)
        grouped = np.column_stack((shap[:, :len(numeric)], shap[:, len(numeric):-1].sum(axis=1)))
        reconstructed = 1 / (1 + np.exp(-shap[:, -1] - grouped.sum(axis=1)))
        np.testing.assert_allclose(reconstructed, df["Final 12"], atol=1e-5)
        importance += np.abs(grouped).sum(axis=0, dtype=float)
        for i in np.flatnonzero(df["rank"] <= 239):
            explanations.append([int(df.id[i]), json.dumps(dict(zip(names, grouped[i].tolist())))])
        # Compare every served score including missing-value branches.
        predicted = np.fromiter((impl.evaluate([None if v != v else v for v in row])
                                 for row in enc.tolist()), dtype=float)
        error = np.max(abs(predicted - df["Final 12"]))
        print("Maximum inference error", error, flush=True)
        assert error < 1e-6
        df.to_csv(OUT / f"{day}.csv", index=False, header=False)
    pd.DataFrame(explanations).to_csv(OUT / "shap.csv", index=False, header=False)
    models = []
    for name in spec["models"]:
        days = [d for d in daily if d["name"] == name]
        models.append(dict(name=name, **{k: sum(d[k] for d in days) / 2 for k in ["ap", "roc_auc"]},
                           **{k: sum(d[k] for d in days) for k in ["hits239","hits500","hits1803"]}))
    assert [m["hits239"] for m in models] == [130,119,67]
    assert len(explanations) == 478
    report = dict(validation_count=len(test), positives=int(test.label.sum()), payment_formats=formats,
                  daily=daily, models=models, importance=dict(zip(names, importance / len(test))))
    (OUT / "metrics.json").write_text(json.dumps(report, indent=2))
    print(models)
