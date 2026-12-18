"""Standard-library inference for the frozen binary logistic models."""
import json
import math
from pathlib import Path
from struct import Struct

MODELS = Path(__file__).resolve().parents[1] / "models"
FLOAT = Struct("f")


def f32(value):
    return FLOAT.unpack(FLOAT.pack(value))[0]


class Predictor:
    def __init__(self, learner, formats, numeric=None):
        self.numeric = numeric or ["Amount Paid", "outgoing_txn_count_24h"]
        params = learner["learner_model_param"]
        booster = learner["gradient_booster"]
        if (learner["objective"]["name"] != "binary:logistic"
                or booster["name"] != "gbtree"
                or int(params["num_feature"]) != len(self.numeric) + len(formats)):
            raise ValueError("Unsupported model or input dimension")
        self.formats = formats
        probability = f32(float(params["base_score"].strip("[]")))
        self.bias = f32(-math.log(f32(f32(1 / probability) - 1)))
        self.trees = []
        for tree in booster["model"]["trees"]:
            if any(tree["split_type"]):
                raise ValueError("Categorical trees are unsupported")
            self.trees.append(list(zip(
                tree["left_children"], tree["right_children"],
                tree["split_indices"], tree["default_left"], map(f32, tree["split_conditions"]),
                strict=True,
            )))

    @classmethod
    def load(cls):
        metadata = json.loads((MODELS / "metadata.json").read_text())
        model = json.loads((MODELS / "model.json").read_text())
        return cls(model["learner"], metadata["payment_formats"])

    def score(self, amount, payment_format, velocity):
        # XGBoost compares float32 values and accumulates one leaf per tree.
        row = [f32(amount), f32(velocity)] + [name == payment_format for name in self.formats]
        return self.evaluate(row)

    def evaluate(self, row):
        margin = self.bias
        for tree in self.trees:
            index = 0
            while True:
                left, right, feature, default_left, value = tree[index]
                if left == -1:
                    margin = f32(margin + value)
                    break
                go_left = default_left if row[feature] is None else row[feature] < value
                index = left if go_left else right
        return f32(1 / f32(1 + f32(math.exp(-margin))))

    @classmethod
    def final(cls):
        import hashlib
        folder = MODELS.parent / "results" / "frozen_09"
        manifest = json.loads((folder / "manifest.json").read_text())
        info = manifest["models"][manifest["final"]]
        raw = (folder / info["file"]).read_bytes()
        if hashlib.sha256(raw).hexdigest() != info["sha256"]:
            raise ValueError("Model checksum mismatch")
        return cls(json.loads(raw)["learner"], info["formats"], info["numeric"])
