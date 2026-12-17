# Financial Crime Risk Scoring

[Open the live portfolio](https://financial-crime-risk-scoring.vercel.app) · [Release instructions](#reproduce-the-portfolio)

An applied machine learning project for transaction-level anti-money laundering (AML) risk scoring using synthetic financial transaction data.

The objective is to improve the prioritisation of potentially suspicious transactions under constrained investigation capacity. The project explores supervised classification, point-in-time behavioural feature engineering, model evaluation, robustness and explainability, with an emphasis on translating predictive performance into operationally meaningful metrics.

**Project status:** Work in progress — the first behavioural feature and associated robustness and explainability experiments are complete. Additional behavioural features, class imbalance experiments and hyperparameter optimisation are planned. All reported model performance is from chronological validation experiments; final held-out test evaluation is pending.

## Key Findings

- XGBoost outperformed logistic regression on the initial ACH USD transaction population using transaction amount alone.
- Adding payment format substantially improved ranking performance across the expanded USD population.
- Adding 24-hour outgoing transaction velocity increased Average Precision from **0.0309 to 0.0562 (+81.9%)** and ROC-AUC from **0.9071 to 0.9594**, relative to a baseline retrained on the same population.
- At a fixed budget of 239 investigations, the behavioural model captured **30 labelled laundering transactions versus 15** for the baseline. At the top 1% budget (1,803 investigations), both captured 74.
- The expanded model reduced cutoff ties from 558 to 19 transactions; its 74 captures at this budget were independent of tie-breaking.
- The improvement at smaller investigation budgets persisted after excluding the single extreme-velocity account from both training and validation.
- SHAP analysis revealed non-monotonic velocity contributions and patterns consistent with interactions between velocity and payment format.

## Dataset

The project uses the [IBM Transactions for Anti-Money Laundering (AML) dataset](https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml), specifically the `HI-Small_Trans.csv` file.

| Dataset characteristic | Value |
|---|---:|
| Total transactions | 5,078,345 |
| Laundering labels | 5,177 |
| Overall laundering prevalence | 0.1019% |
| USD transactions | 1,895,172 |
| USD laundering labels | 1,912 |

The target variable is `Is Laundering`, with 1 indicating a transaction labelled as laundering and 0 otherwise. The data is entirely synthetic and covers multiple payment formats and currencies. The modelling population is restricted to transactions with USD as the payment currency, but account activity is computed across all currencies.

Initial exploratory analysis showed that ACH accounts for 11.83% of all transactions but 86.59% of laundering labels. Within ACH USD transactions, the relationship between transaction amount and laundering risk was non-monotonic, motivating the comparison of logistic regression with gradient-boosted decision trees.

## Methodology

1. **Exploratory data analysis:** target distribution, payment format prevalence, transaction amount distributions, decile analysis and lift.
2. **Baseline modelling:** compare logistic regression and XGBoost using transaction amount alone on ACH USD transactions.
3. **Multivariate modelling:** expand to all USD payment formats; encode categorical features using `OneHotEncoder` and `ColumnTransformer` within a scikit-learn pipeline.
4. **Controlled ablation:** isolate the incremental value of amount, payment format and transaction velocity while holding model configuration and evaluation populations fixed within each experiment.
5. **Point-in-time behavioural feature engineering:** compute historical account activity using chronological transaction histories across all currencies, with independent reference checks and explicit treatment of incomplete historical coverage.
6. **Operational evaluation and robustness:** investigate tied scores, alert overlap, capacity sensitivity and dependence on an extreme-velocity account, including retraining with that account excluded.
7. **Model explainability:** inspect decision trees, compare gain and split-frequency importance, and use local SHAP, global SHAP and feature dependence plots.

### Chronological partitioning

Transactions are split by timestamp rather than randomly, to better reflect the forward-looking nature of transaction risk scoring.

| Partition | Date range (2022) | Purpose |
|---|---|---|
| Feature warm-up (Notebook 4 onwards) | 1 September | Establish observable historical activity |
| Training | Before 8 September (Notebooks 2–3); 2–7 September (Notebook 4) | Fit preprocessing and models |
| Validation | 8 September | Compare models and features |
| Test | 9–10 September | Final chronological evaluation |
| Stress test | 11 September onwards | Diagnose performance on a highly shifted late-period population |

The USD training population before the warm-up adjustment contains 1,391,884 transactions and 1,111 laundering labels. Notebook 4 excludes the first 24 hours from model fitting, leaving 975,764 training transactions and 986 laundering labels. These initial transactions are still retained in the historical activity used to construct behavioural features.

The USD validation population remains unchanged at 180,251 transactions and 189 laundering labels (0.1049%). Preprocessing is fitted only on the relevant training population and applied to validation without refitting. Test and stress-test partitions have been identified but not used for reported model performance comparisons.

### Point-in-time behavioural feature engineering

The first behavioural feature, `outgoing_txn_count_24h`, counts outgoing transactions from the same originating bank-account pair over the interval `[t - 24 hours, t)`, where `t` is the timestamp of the transaction being scored.

- Account identity uses the combination of `From Bank` and `Account`; the engineered identifier is not a model input.
- Histories are constructed across all payment currencies and formats before restricting the modelling population to USD.
- Transactions are sorted by account and timestamp. NumPy account boundaries and `searchsorted()` provide efficient window counting across more than five million records.
- The current transaction and all other transactions with the same timestamp are excluded, because the minute-level timestamps do not establish their ordering. Transactions exactly 24 hours earlier are included.
- An independent Boolean-filtering reference implementation checks the optimised feature on 20 sampled transactions, supplemented by manual inspection of an account with simultaneous and cross-currency transactions.
- The first 24 hours of the dataset are treated as a warm-up period to avoid fitting on incompletely observed 24-hour windows.

Training-only exploratory analysis showed that zero-velocity transactions with full 24-hour historical coverage had approximately 6.1 times the laundering prevalence of transactions with non-zero velocity. All training observations with velocity above 100 originated from a single account (internal ID 103), motivating explicit account-concentration diagnostics.

### Evaluation framework

Given the extreme class imbalance, model accuracy alone is not an informative measure of performance. The project evaluates:

- **ROC-AUC:** discrimination between positive and negative transactions across score thresholds.
- **Average Precision (AP):** quality of the positive-class ranking, particularly relevant to rare-event detection.
- **Precision and Recall at the top 1%:** proportion of selected transactions labelled as laundering, and proportion of all laundering transactions captured.
- **Cases captured at fixed investigation budgets:** operational effectiveness when review capacity is held constant.
- **Tied predictions:** sensitivity of capture metrics to transactions sharing the investigation cutoff score, including expected and theoretical minimum/maximum captures under tie-breaking.
- **Alert overlap:** shared and model-exclusive alerts and labelled laundering transactions.
- **Account concentration:** performance with an influential account excluded from evaluation, and separately from both training and evaluation.

Notebook 4 uses reproducible, label-independent random tie-breaking (`np.random.default_rng(42)` and `np.lexsort`) with identical transaction-level priorities across models.

## Validation Results

All captures below refer to individual transactions labelled as laundering in the synthetic dataset, rather than distinct customers or criminal cases.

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

Adding Payment Format increased Average Precision approximately 7.5-fold and captured 60 additional laundering transactions without increasing the investigation workload within this experiment.

At the original fixed investigation budget of 239 transactions, the amount-only, payment-format-only and combined models captured 0, 2 and 13 laundering transactions respectively. The combined model matched the observed capture count of the historical ACH-only XGBoost experiment at the same absolute budget, although the modelling populations and configurations differ. All 1,803 transactions selected by the combined model at the top 1% threshold were ACH, highlighting the need to assess payment-segment coverage.

### Experiment 3 — Point-in-time transaction velocity

Three XGBoost models were trained on the same warm-up-adjusted training population and evaluated on the same USD validation population. Hyperparameters were held fixed within the experiment.

| Metric | A — Amount + Format | B — Velocity only | C — Amount + Format + Velocity |
|---|---:|---:|---:|
| ROC-AUC | 0.9071 | 0.7453 | **0.9594** |
| Average Precision | 0.0309 | 0.0034 | **0.0562** |
| Transactions reviewed (top 1%) | 1,803 | 1,803 | 1,803 |
| Laundering transactions captured | 74 | 13 | 74 |
| Precision@1% | 4.10% | 0.72% | 4.10% |
| Recall@1% | 39.15% | 6.88% | 39.15% |

Adding transaction velocity increased Average Precision by approximately 81.9% and ROC-AUC by 0.0523. Velocity alone provided limited ranking granularity, but contributed substantial incremental ranking information when combined with transaction amount and payment format.

The baseline was retrained after removing the warm-up period. Experiment 3's baseline, rather than the historical Notebook 3 model, is the appropriate comparator for isolating the new feature's contribution.

#### Investigation capacity sensitivity

| Investigation budget | Model A captures | Model C captures | Additional captures |
|---:|---:|---:|---:|
| 100 | 4 | **17** | +13 |
| 239 | 15 | **30** | +15 |
| 500 | 30 | **49** | +19 |
| 1,000 | 54 | **63** | +9 |
| 1,803 | 74 | 74 | 0 |
| 3,000 | 88 | **90** | +2 |
| 5,000 | 109 | **115** | +6 |
| 10,000 | 143 | **149** | +6 |

The expanded model delivered its strongest relative improvements at smaller investigation budgets. It captured 30 laundering transactions with 239 investigations, compared with 500 investigations for the baseline at the tested capacities — a 52.2% lower review workload for the same observed capture count. At the top 1% budget, both models captured the same number of labelled positives.

#### Tied predictions and alert overlap

| Metric at 1,803 alerts | Model A | Model C |
|---|---:|---:|
| Transactions tied at cutoff | 558 | **19** |
| Laundering transactions strictly above cutoff | 58 | **74** |
| Laundering transactions tied at cutoff | 17 | **0** |
| Expected captures under uniform random tie-breaking | 73.14 | 74.00 |
| Theoretical capture range | 58–75 | **74–74** |

The expanded model reduced the number of transactions tied at the cutoff by 96.6%. All 74 captured laundering transactions were strictly above its cutoff, making this capture count insensitive to tie-breaking at that budget.

Of the 1,803 alerts selected by each model, 1,334 were shared (73.99% overlap), including 68 laundering transactions. Each model captured six additional, distinct laundering transactions that the other missed. The union contained 2,272 alerts and 80 laundering transactions, so combining their outputs would exceed the original investigation budget.

#### Account concentration and retraining robustness

One originating account (internal ID 103) accounted for every training observation with a 24-hour velocity above 100. It represented 18,661 validation transactions and 24 laundering labels. Neither Model A nor Model C selected transactions from this account at capacities of 239, 500 or 1,803. Excluding it from validation left capture counts unchanged at all three budgets.

To assess whether training on this account was necessary for the observed improvement, both models were also retrained and evaluated with its originating transactions excluded.

| Metric (retrained, excluding account 103) | Model A | Model C |
|---|---:|---:|
| ROC-AUC | 0.9733 | **0.9760** |
| Average Precision | 0.0351 | **0.0622** |
| Cases@239 | 13 | **33** |
| Cases@500 | 32 | **48** |
| Cases@1803 | **72** | 71 |

The incremental benefit at smaller investigation budgets persisted. This provides evidence that the feature's usefulness is not solely dependent on one extreme-velocity account, but does not establish generalisation to entirely unseen accounts or real-world populations.

## Model Explainability

### Transaction-level models (Notebook 3)

- **Feature ablation:** isolates the incremental predictive value of transaction amount and payment format.
- **XGBoost feature importance:** ACH was the highest-ranking feature by normalised average gain (85.48%), while Amount Paid appeared most frequently in tree splits (353 splits versus 56 for ACH).
- **Local SHAP:** a waterfall plot decomposes an individual prediction into feature contributions relative to a reference output. The reconstructed log-odds and probability were checked against the original model output.
- **Global SHAP:** a beeswarm plot of 5,000 randomly sampled validation transactions illustrates how feature values increase or decrease model scores.

### Behavioural model (Notebook 4)

| Feature | Normalised average gain | Split count |
|---|---:|---:|
| Payment Format — ACH | 79.52% | 49 |
| Amount Paid | 10.12% | 314 |
| Outgoing transactions in previous 24h | 8.33% | 246 |

The behavioural feature ranked third by normalised average gain and second by mean absolute SHAP value in a sample of 5,000 validation transactions.

- **Local SHAP:** for a labelled laundering transaction selected by the expanded model but missed by the baseline, the predicted probability increased from 2.3982% to 8.2223%. Its zero outgoing transaction count contributed approximately +0.56 log-odds in the expanded model. This contribution does not by itself explain the entire difference between the two fitted models.
- **Global SHAP:** ACH remained the dominant feature, with transaction velocity ranking ahead of Amount Paid by mean absolute SHAP magnitude in the sampled population.
- **SHAP dependence analysis:** the velocity contribution was non-monotonic. Zero velocity generally contributed positively for ACH transactions and negatively for non-ACH transactions in the sample; moderate velocity generally contributed negatively, while extreme velocity contributed positively. These patterns suggest interactions with other features, particularly payment format, but do not establish causality.

Feature importance and SHAP contributions describe model behaviour, not causal effects, calibrated laundering probabilities or proof of money laundering.

## Repository Structure

| Notebook | Description |
|---|---|
| [01 — Exploratory Data Analysis](notebooks/01_exploratory_data_analysis.ipynb) | Dataset composition, class imbalance, payment formats and transaction amount lift |
| [02 — Baseline Modelling](notebooks/02_baseline_modelling.ipynb) | Logistic regression, XGBoost, investigation capacity, tied predictions and boosting rounds |
| [03 — Feature Engineering](notebooks/03_feature_engineering.ipynb) | Multivariate XGBoost, feature ablation, segment analysis and SHAP explainability |
| [04 — Behavioural Features](notebooks/04_behavioural_features.ipynb) | Point-in-time transaction velocity, capacity analysis, robustness and SHAP dependence plots |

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
   python -m pip install -r requirements-dev.txt -r requirements.txt
   ```

3. Download `HI-Small_Trans.csv` from the linked IBM dataset and place it in:

   ```text
   data/raw/HI-Small_Trans.csv
   ```

   The raw dataset is intentionally excluded from version control.

4. Open the notebooks in VS Code or a compatible Jupyter environment, select the project virtual environment as the kernel, and execute them in numerical order. The notebooks expect their working directory to be `notebooks/`.

## Limitations

- **Synthetic data:** observed patterns may reflect the data generation process and should not be assumed to generalise to real-world AML populations.
- **Exploratory evaluation:** early feature selection was informed by full-dataset EDA, and validation has been reused for model development. Final chronological test scoring is pending; a genuinely independent dataset would be needed for stronger evidence of generalisation.
- **Historical coverage:** the dataset covers a short observation period. The first 24 hours are excluded from behavioural model fitting, and the feature assumes transaction history within the observed dataset is available at scoring time. Minute-level timestamp ties are conservatively excluded.
- **Segment coverage:** earlier models concentrated their top-ranked predictions on ACH; coverage and performance across payment formats should be assessed further for expanded models.
- **Account concentration:** extreme transaction velocity is driven by one account. Targeted robustness checks reduce this concern but do not replace systematic unseen-account evaluation.
- **Ranking ties:** tied predictions can affect observed capture counts; Notebook 4 quantifies this sensitivity at the investigation cutoff.
- **Temporal distribution shift:** the late-period USD stress-test partition contains only 416 transactions, including 244 laundering labels, and is not representative of the main transaction population.
- **Limited features and calibration:** the current behavioural model contains only one historical feature. Counterparty, incoming-activity and monetary-history features remain to be developed. Probability calibration and production operational performance have not been established.

This project is intended for research and learning, not for production AML decision-making.

## Roadmap

- [x] Exploratory data analysis
- [x] Logistic regression and XGBoost baseline models
- [x] Multi-feature XGBoost and categorical preprocessing
- [x] Feature ablation and fixed-budget evaluation
- [x] Point-in-time transaction velocity and independent feature checks
- [x] Historical warm-up and account concentration robustness experiments
- [x] XGBoost feature importance, local/global SHAP and dependence plots
- [ ] Additional behavioural features: recency, short-term velocity, counterparty diversity, incoming activity and currency-comparable monetary history
- [ ] Incremental behavioural feature ablation
- [ ] Class imbalance experiments
- [ ] Hyperparameter optimisation
- [ ] Model generalisation, unseen-account and segment-level diagnostics
- [ ] Reusable feature engineering, training and inference modules
- [ ] Frozen-model chronological test and stress-test evaluation
- [x] Package Model C and deploy the portfolio on Vercel with Neon

## Reproduce the portfolio

The page in `public/` calls Python functions in `api/`. Neon stores the ranked validation snapshot and metrics. The prediction endpoint evaluates the exported trees locally in the function and does not save submitted inputs. Only synthetic examples should be entered.

1. Use Python 3.12 and install both requirements files. With the original CSV in `data/raw/`, run `python -m src.train` from the project root. This generates the model files and the ignored validation CSV. Training checks the lightweight scorer against all validation rows at absolute tolerance 1e-6.
2. For a new Neon database, provision a login named `portfolio_reader` without administrative privileges. Set `ADMIN_DATABASE_URL` locally to the direct owner connection for the target database. Run `python database/load.py` only when replacing the validation snapshot. It applies the schema and validates counts and metrics before committing. Unset the owner URL afterwards.
3. Set the pooled reader connection as the sensitive production variable `DATABASE_URL` in Vercel. Keep the owner connection off Vercel. Use the repository root and the settings in `vercel.json`. Deploy with `vercel deploy --prod --scope chris-guti` from the linked checkout.
4. Run `python tests/test_portfolio.py https://financial-crime-risk-scoring.vercel.app`. On macOS Python installations missing their CA bundle, prefix this command with `SSL_CERT_FILE=/etc/ssl/cert.pem`.

This release uses a fixed Notebook 04 snapshot. A different model or dataset requires updating the loader checks, page counts, tests and metadata together.

## References

- [IBM AML Data repository](https://github.com/IBM/AML-Data)
- [Realistic Synthetic Financial Transactions for Anti-Money Laundering Models](https://arxiv.org/abs/2306.16424) — Altman et al.
