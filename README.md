# Financial Crime Risk Scoring

An applied machine learning project for transaction-level anti-money laundering (AML) risk scoring using synthetic financial transaction data.

The objective is to improve the prioritisation of potentially suspicious transactions under constrained investigation capacity. The project explores supervised classification, feature engineering, model evaluation and explainability, with an emphasis on translating predictive performance into operationally meaningful metrics.

**Project status:** Work in progress — behavioural feature engineering is the next stage. All reported model results are from chronological validation experiments; the final test evaluation is pending.

## Dataset

The project uses the [IBM Transactions for Anti-Money Laundering (AML) dataset](https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml), specifically the `HI-Small_Trans.csv` file.

| Dataset characteristic | Value |
|---|---:|
| Total transactions | 5,078,345 |
| Laundering labels | 5,177 |
| Overall laundering prevalence | 0.1019% |
| USD transactions | 1,895,172 |
| USD laundering labels | 1,912 |

The target variable is `Is Laundering`, with 1 indicating a transaction labelled as laundering and 0 otherwise. The data is entirely synthetic; the source dataset covers multiple payment formats and currencies.

Initial exploratory analysis showed that ACH accounts for 11.83% of all transactions but 86.59% of laundering labels. Within ACH USD transactions, the relationship between transaction amount and laundering risk was non-monotonic, motivating the comparison of logistic regression with gradient-boosted decision trees.

## Methodology

1. **Exploratory data analysis:** target distribution, payment format prevalence, transaction amount distributions, decile analysis and lift.
2. **Baseline modelling:** compare logistic regression and XGBoost using transaction amount alone on ACH USD transactions.
3. **Feature engineering:** expand to all USD payment formats; encode categorical features using `OneHotEncoder` and `ColumnTransformer` within a scikit-learn pipeline.
4. **Controlled ablation:** compare amount-only, payment-format-only and combined-feature XGBoost models.
5. **Model explainability:** inspect decision trees, compare gain and split-frequency importance, and use local and global SHAP explanations.

### Chronological partitioning

Transactions are split by timestamp rather than randomly, to better reflect the forward-looking nature of transaction risk scoring.

| Partition | Date range | Purpose |
|---|---|---|
| Training | Before 8 September 2022 | Fit preprocessing and models |
| Validation | 8 September 2022 | Compare models and features |
| Test | 9–10 September 2022 | Final chronological evaluation |
| Stress test | 11 September 2022 onwards | Diagnose performance on a highly shifted late-period population |

The USD modelling population contains 1,391,884 training transactions and 180,251 validation transactions, with 189 laundering labels in validation. The same date boundaries are reused across experiments. Preprocessing is fitted on training data and applied to validation data without refitting.

### Evaluation framework

Given the extreme class imbalance, model accuracy alone is not an informative measure of performance. The project evaluates:

- **ROC-AUC:** discrimination between positive and negative transactions across score thresholds.
- **Average Precision (AP):** quality of the positive-class ranking, particularly relevant to rare-event detection.
- **Precision and Recall at the top 1%:** proportion of selected transactions labelled as laundering, and proportion of all laundering transactions captured.
- **Cases captured at a fixed investigation budget:** operational effectiveness when review capacity is held constant.
- **Tied predictions:** sensitivity of capture metrics to transactions sharing the investigation cutoff score.

## Validation Results

### Experiment 1 — ACH USD baseline modelling

Both classifiers use `Amount Paid` as their only predictive feature. The validation population comprises 23,822 transactions and 165 laundering labels.

| Metric | Logistic Regression | XGBoost |
|---|---:|---:|
| ROC-AUC | 0.7062 | **0.8222** |
| Average Precision | 0.0112 | **0.0356** |
| Transactions reviewed (top 1%) | 239 | 239 |
| Laundering transactions captured | 2 | **13** |
| Precision@1% | 0.84% | **5.44%** |
| Recall@1% | 1.21% | **7.88%** |

XGBoost captured more laundering transactions than logistic regression at the same review capacity. The boosting-round experiment also demonstrated that the number of trees that maximises Average Precision does not necessarily maximise Recall@1%, and that tied predictions can affect the latter metric.

### Experiment 2 — Multivariate XGBoost across USD payment formats

This experiment compares models fitted on the same expanded USD population, using identical XGBoost hyperparameters. The two original input features in the combined model are transformed into one numeric feature and seven one-hot encoded payment-format indicators.

| Metric | Amount Paid | Amount Paid + Payment Format |
|---|---:|---:|
| ROC-AUC | 0.7856 | **0.9037** |
| Average Precision | 0.004155 | **0.031076** |
| Transactions reviewed (top 1%) | 1,803 | 1,803 |
| Laundering transactions captured | 13 | **73** |
| Precision@1% | 0.72% | **4.05%** |
| Recall@1% | 6.88% | **38.62%** |

Adding Payment Format increased Average Precision approximately 7.5-fold and captured 60 additional laundering transactions without increasing the investigation workload **within this experiment**.

### Fixed investigation capacity

A percentage-based budget increases as the transaction population grows. To separate predictive gains from increased review capacity, all three USD models were also compared at the original budget of 239 transactions.

| Model | Transactions reviewed | Cases captured | Precision |
|---|---:|---:|---:|
| Amount Paid only | 239 | 0 | 0.00% |
| Payment Format only | 239 | 2 | 0.84% |
| Amount Paid + Payment Format | 239 | **13** | **5.44%** |

The combined model matched the observed 13 captures of the historical ACH-only XGBoost experiment at the same absolute review budget. The historical experiment used a different modelling population and configuration, so this is not a direct controlled comparison between the two notebooks.

All 1,803 transactions selected by the combined model at the top 1% threshold were ACH. This highlights an important distinction between strong aggregate performance and coverage across different payment segments.

## Model Explainability

- **Feature ablation:** isolates the incremental predictive value of the transaction amount and payment format.
- **XGBoost feature importance:** ACH was the highest-ranking feature by normalised average gain importance (85.48%), while Amount Paid appeared most frequently in tree splits (353 splits versus 56 for ACH).
- **Local SHAP:** a waterfall plot decomposes an individual model prediction into feature contributions relative to a reference output. The reconstructed log-odds and predicted probability were verified against the original model output.
- **Global SHAP:** a beeswarm plot of 5,000 randomly sampled validation transactions illustrates how feature values increase or decrease model scores across the population.

The explainability analysis is consistent with the ablation results: ACH membership is a dominant risk-ranking signal, while transaction amount enables finer distinctions within payment segments. Feature importance and SHAP contributions describe model behaviour, not causal effects or proof of money laundering.

## Repository Structure

| Notebook | Description |
|---|---|
| [01 — Exploratory Data Analysis](notebooks/01_exploratory_data_analysis.ipynb) | Dataset composition, class imbalance, payment formats and transaction amount lift |
| [02 — Baseline Modelling](notebooks/02_baseline_modelling.ipynb) | Logistic regression, XGBoost, investigation capacity, tied predictions and boosting rounds |
| [03 — Feature Engineering](notebooks/03_feature_engineering.ipynb) | Multivariate XGBoost, feature ablation, segment analysis and SHAP explainability |
| [04 — Behavioural Features](notebooks/04_behavioural_features.ipynb) | Account-level transaction history and velocity features (in progress) |

## Getting Started

The notebooks were developed with Python 3.12.10.

1. Clone the repository:

   ```bash
   git clone https://github.com/ChrisGuti1999/financial_crime_risk_scoring.git
   cd financial_crime_risk_scoring
   ```

2. Create and activate a virtual environment (macOS/Linux):

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   python -m pip install pandas numpy matplotlib seaborn scikit-learn xgboost shap ipykernel
   ```

3. Download `HI-Small_Trans.csv` from the linked IBM dataset and place it in:

   ```text
   data/raw/HI-Small_Trans.csv
   ```

   The raw dataset is intentionally excluded from version control.

4. Open the notebooks in VS Code or a compatible Jupyter environment, select the project virtual environment as the kernel, and execute them in numerical order. The notebooks expect their working directory to be `notebooks/`.

## Limitations

- **Synthetic data:** the observed patterns may reflect the data generation process and should not be assumed to generalise to real-world AML populations.
- **Exploratory evaluation:** feature selection was informed by exploratory analysis of the full dataset. Final chronological test scoring is pending, and a genuinely independent validation dataset would be needed for stronger evidence of generalisation.
- **Segment coverage:** the current combined model concentrates its top-ranked predictions on ACH transactions and misses labelled laundering transactions in other payment formats at the evaluated threshold.
- **Ranking ties:** identical predicted scores near investigation cutoffs make observed capture counts dependent on tie-breaking; reported counts should be interpreted accordingly.
- **Temporal distribution shift:** the late-period USD stress-test partition contains only 416 transactions, including 244 laundering labels, and is not representative of the main transaction population.
- **Limited features:** the current models use transaction-level attributes only, without account history or network behaviour.

This project is intended for research and learning, not for production AML decision-making.

## Roadmap

- [x] Exploratory data analysis
- [x] Logistic regression and XGBoost baseline models
- [x] Multi-feature XGBoost and categorical preprocessing
- [x] Feature ablation and fixed-budget evaluation
- [x] XGBoost feature importance and SHAP explainability
- [ ] Point-in-time behavioural feature engineering
- [ ] Class imbalance experiments
- [ ] Hyperparameter optimisation
- [ ] Further segment-level diagnostics and bias assessment
- [ ] Final chronological test and stress-test evaluation
- [ ] Model packaging and deployment

## References

- [IBM AML Data repository](https://github.com/IBM/AML-Data)
- [Realistic Synthetic Financial Transactions for Anti-Money Laundering Models](https://arxiv.org/abs/2306.16424) — Altman et al.
