"""Standard-library inference for the Notebook 04 binary logistic model."""
import json
import math
from pathlib import Path
from struct import Struct

MODELS = Path(__file__).resolve().parents[1] / "models"
FLOAT = Struct("f")


def f32(value):
    return FLOAT.unpack(FLOAT.pack(value))[0]


class Predictor:
    def __init__(self, learner, formats):
        params = learner["learner_model_param"]
        booster = learner["gradient_booster"]
        if (learner["objective"]["name"] != "binary:logistic"
                or booster["name"] != "gbtree"
                or int(params["num_feature"]) != 2 + len(formats)):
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
                tree["split_indices"], map(f32, tree["split_conditions"]),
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
        margin = self.bias
        for tree in self.trees:
            index = 0
            while True:
                left, right, feature, value = tree[index]
                if left == -1:
                    margin = f32(margin + value)
                    break
                index = left if row[feature] < value else right
        return f32(1 / f32(1 + f32(math.exp(-margin))))
