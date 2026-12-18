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
        self.covers = []
        for tree in booster["model"]["trees"]:
            if any(tree["split_type"]):
                raise ValueError("Categorical trees are unsupported")
            self.covers.append(list(map(f32, tree["sum_hessian"])))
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
        return cls.frozen()

    @classmethod
    def frozen(cls, name=None):
        import hashlib
        folder = MODELS.parent / "results" / "frozen_09"
        manifest = json.loads((folder / "manifest.json").read_text())
        info = manifest["models"][name or manifest["final"]]
        raw = (folder / info["file"]).read_bytes()
        if hashlib.sha256(raw).hexdigest() != info["sha256"]:
            raise ValueError("Model checksum mismatch")
        return cls(json.loads(raw)["learner"], info["formats"], info["numeric"])

    def encode(self, data):
        """Use the feature order and format vocabulary frozen with this model."""
        row = [None if data[k] is None else f32(data[k]) for k in self.numeric]
        return row + [name == data["Payment Format"] for name in self.formats]

    def explain(self, row):
        """Path-dependent TreeSHAP, exact subset calculation for our shallow trees.

        Each path maps a feature to (probability if unknown, branch match if known).
        Repeated splits on the same feature act as a single player. At each leaf,
        expand the expected leaf weight as a multilinear function of known inputs.
        A term requiring k inputs gives each of them 1/k of that term (Shapley).
        The constant term goes to the baseline. With depth four, at most 16 terms
        per leaf are needed, independent of the total number of model inputs.
        """
        contributions = [0.0] * len(row)
        baseline = self.bias
        path = {}

        def visit(node):
            nonlocal baseline
            left, right, feature, default_left, value = tree[node]
            if left == -1:
                terms = [((), value)]
                for key, (unknown, known) in path.items():
                    # Factor for this feature: unknown + is_known * (known - unknown).
                    terms = [(keys + (key,), v * (known - unknown)) for keys, v in terms] + [
                        (keys, v * unknown) for keys, v in terms
                    ]
                for keys, v in terms:
                    if keys:
                        share = v / len(keys)
                        for key in keys:
                            contributions[key] += share
                    else:
                        baseline += v
                return

            go_left = default_left if row[feature] is None else row[feature] < value
            previous = path.get(feature)
            prior, matched = previous or (1.0, True)
            for child in (left, right):
                path[feature] = (prior * cover[child] / cover[node],
                                 matched and (child == left) == go_left)
                visit(child)
            if previous is None:
                del path[feature]
            else:
                path[feature] = previous

        for tree, cover in zip(self.trees, self.covers, strict=True):
            visit(0)
        grouped = dict(zip(self.numeric, contributions))
        grouped["Payment Format"] = sum(contributions[len(self.numeric):])
        return {"score": self.evaluate(row), "shap": grouped, "bias": baseline}
