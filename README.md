# Financial Crime Risk Scoring

[Open the live portfolio](https://financial-crime-risk-scoring.vercel.app) · [Release instructions](#reproduce-the-portfolio)

An applied machine learning project for transaction-level anti-money laundering (AML) risk scoring using synthetic financial transaction data.

The objective is to improve the prioritisation of potentially suspicious transactions under constrained investigation capacity. The project explores supervised classification, point-in-time behavioural feature engineering, model evaluation, robustness and explainability, with an emphasis on translating predictive performance into operationally meaningful metrics.

## Final held-out evaluation

The **12-feature XGBoost model** was selected before test scoring. On 5–8 September the seven-feature challenger found five more positives at a fixed budget, but had lower mean average precision (AP). No smaller model matched both measures. All three specifications were refitted on the same 1,156,015 development rows through 8 September and frozen. The public demo serves the frozen 12-feature model.

[Notebook 09](notebooks/09_final_evaluation.ipynb) evaluated 322,621 synthetic USD transactions with 368 labelled positives on 9–10 September 2022. AP and ROC-AUC are equal-weight daily means. Captures sum two daily review queues.

| Model | Mean AP | Mean ROC-AUC | 239/day | 500/day | 1,803/day |
|---|---:|---:|---:|---:|---:|
| **Final · 12 features** | **0.26613** | **0.96944** | **130** | **158** | **203** |
| Challenger · 7 features | 0.23013 | 0.96669 | 119 | 149 | 189 |
| Refitted Model C | 0.07153 | 0.96309 | 67 | 105 | 169 |

At 239 reviews per day the final model captured 55 positives on 9 September and 75 on 10 September. That gives **27.20% precision and 35.33% recall** across 478 reviews. Ties could shift the total by one. All 478 reviews were ACH, leaving all 46 non-ACH positives undetected. Of 130 captured positives, 44 followed only non-USD outgoing payments in the previous day.

The separate stress period had 244 positives among 416 payments. The final model achieved ROC-AUC 0.56494 and captured 151 positives in 239 reviews, below refitted C's 156. This sharp deterioration limits generalisation claims.

[Model files and checksums](results/frozen_09/manifest.json) preserve the decision. Run Notebook 09 with the raw CSV, the Notebook 05 snapshot and these frozen files. For a fresh reproduction in a separate checkout without the frozen directory, run `python -m src.freeze_09` first. Do not use these test outcomes to tune subsequent versions.

## Proposed results table

All models used the same 180,251 synthetic USD validation transactions on 8 September 2022. AP is average precision. Cases@K counts labelled positive transactions among the first K reviews out of 189 positives. The [live demo](https://financial-crime-risk-scoring.vercel.app) uses the final model. This table covers development only. The final test is reported separately above.

| Model | AP | ROC-AUC | Cases@239 | Cases@500 | Cases@1,803 |
|---|---:|---:|---:|---:|---:|
| C · development benchmark | 0.05622 | 0.95944 | 30 | 49 | 74 |
| C + outgoing recency | 0.08491 | 0.97232 | 39 | 63 | 87 |
| C + mean USD amount | 0.17706 | 0.96669 | 49 | 64 | 84 |
| C + amount deviation | 0.16437 | 0.96489 | 48 | 65 | 82 |
| Full · all ten additions | 0.20539 | 0.97607 | 59 | 69 | 106 |
| Full without deviation · weight 1 | 0.22466 | 0.97611 | 57 | 73 | 107 |
| Without deviation · weight 5 | 0.22393 | 0.97771 | 57 | 73 | 112 |
| Without deviation · weight 31.44 | 0.20613 | 0.97650 | 54 | 69 | 108 |
| Without deviation · weight 988.62 | 0.11342 | 0.97237 | 46 | 59 | 93 |
| Without deviation · weight 1, depth 4, 200 trees | 0.24263 | 0.97572 | 62 | 74 | 109 |

<details>
<summary>All 30 Notebook 05 comparisons</summary>

Single adds one feature to C. Through adds features cumulatively in the order of the single runs. Without removes one feature from Full. The same inputs appear twice for the final cumulative step and Full without the USD ratio.

| Model | AP | ROC-AUC | Cases@239 | Cases@500 | Cases@1,803 |
|---|---:|---:|---:|---:|---:|
| C | 0.05622 | 0.95944 | 30 | 49 | 74 |
| Single: recency | 0.08491 | 0.97232 | 39 | 63 | 87 |
| Single: outgoing_1h | 0.06159 | 0.96808 | 30 | 52 | 81 |
| Single: recipients_24h | 0.05879 | 0.96058 | 33 | 49 | 76 |
| Single: incoming_24h | 0.06463 | 0.96102 | 33 | 47 | 79 |
| Single: senders_24h | 0.05540 | 0.96053 | 30 | 46 | 78 |
| Single: count_ratio | 0.05507 | 0.96121 | 33 | 45 | 74 |
| Single: incoming_gap_min | 0.06938 | 0.96016 | 32 | 46 | 75 |
| Single: mean_paid_24h | 0.17706 | 0.96669 | 49 | 64 | 84 |
| Single: amount_deviation | 0.16437 | 0.96489 | 48 | 65 | 82 |
| Single: usd_ratio | 0.06261 | 0.96536 | 34 | 53 | 75 |
| Through: outgoing_1h | 0.08544 | 0.97264 | 41 | 60 | 87 |
| Through: recipients_24h | 0.08896 | 0.97347 | 44 | 63 | 86 |
| Through: incoming_24h | 0.09843 | 0.97401 | 42 | 59 | 98 |
| Through: senders_24h | 0.09628 | 0.97434 | 42 | 60 | 98 |
| Through: count_ratio | 0.09511 | 0.97384 | 39 | 59 | 99 |
| Through: incoming_gap_min | 0.10025 | 0.97306 | 37 | 57 | 100 |
| Through: mean_paid_24h | 0.22093 | 0.97590 | 54 | 65 | 106 |
| Through: amount_deviation | 0.20825 | 0.97578 | 51 | 66 | 106 |
| Full | 0.20539 | 0.97607 | 59 | 69 | 106 |
| Without: time_since_last_outgoing_txn_minutes | 0.17162 | 0.97336 | 50 | 71 | 106 |
| Without: outgoing_1h | 0.20852 | 0.97615 | 58 | 69 | 107 |
| Without: recipients_24h | 0.20741 | 0.97658 | 57 | 69 | 107 |
| Without: incoming_24h | 0.20379 | 0.97590 | 56 | 69 | 108 |
| Without: senders_24h | 0.21178 | 0.97635 | 58 | 70 | 106 |
| Without: count_ratio | 0.20902 | 0.97661 | 55 | 70 | 109 |
| Without: incoming_gap_min | 0.20344 | 0.97603 | 57 | 70 | 104 |
| Without: mean_paid_24h | 0.20357 | 0.97585 | 56 | 71 | 104 |
| Without: amount_deviation | 0.22466 | 0.97611 | 57 | 73 | 107 |
| Without: usd_ratio | 0.20825 | 0.97578 | 51 | 66 | 106 |

</details>

### What explains the improvement?

- **Account concentration.** The largest account contribution to the AP gain was 4.2% for the historical mean and 4.7% for deviation. After excluding each leading originator from training and validation and refitting, C plus mean still captured 48 positives and C plus deviation captured 47, versus 30 for C in both comparisons.
- **Currency history.** A binary indicator for any USD payment in the prior 24 hours reached AP 0.16677. C plus mean captured 22 of the 24 positives with exclusively non-USD outgoing history at 239 reviews, versus zero for C. This pattern may be specific to the synthetic data.
- **Model selection.** The unweighted model led on AP in the class-weight study. Six depth and tree-count configurations were compared on 7 September. The winner captured 62 positives on 8 September at 239 reviews. All 62 were ACH payments.
- **Limitations.** Repeated comparisons on development data can favour this sample. The candidate beat C on AP on each of four development days. These days do not substitute for an independent test.

Run Notebook 05 before 06–08 to regenerate the ignored local training and validation snapshot. Training and inference files for the live demo remain separate from these experiments.

### Currency history, payment format and SHAP

[Notebook 08A](notebooks/08a_currency_ach_shap.ipynb) compares four retrained models and explains all 180,251 validation scores with TreeSHAP. Removing the USD mean and flow ratio reduced captures at 239 reviews from 62 to 37. A single flag for prior outgoing payments exclusively in other currencies recovered 58. This pattern is concentrated in synthetic ACH payments.

### What SHAP tells us

For the tuned candidate on 8 September, mean absolute SHAP values measure how strongly each feature influenced the model's score.

- **Payment format** had the largest average influence across all transactions and in the top 239 alerts.
- **Outgoing recency** was the second most influential feature overall.
- **Historical monetary behaviour** mattered more among the highest-ranked transactions. The previous 24-hour mean USD payment rose from fourth overall to second in the top 239.
- **Unique incoming counterparties** had the smallest average influence. Notebook 08B tests whether removing this feature affects detection.

Removing payment format reduced captures from 62 to 52 and still found no non-ACH positives at 239 reviews. The first non-ACH positive ranked 7,894 in the candidate queue.

### Model simplification and detection coverage

[Notebook 08B](notebooks/08b_model_simplification_and_coverage.ipynb) refits each model before each development day from 5 to 8 September. Each model receives 239 reviews per day, or 956 in total.

| Model | Inputs including payment format | Mean daily AP | Positives captured |
|---|---:|---:|---:|
| 08A candidate | 12 | 0.22371 | 229 |
| Without unique sender count | 11 | 0.22590 | 227 |
| Outgoing activity only | 7 | 0.21467 | 234 |
| Compact currency flag | 5 | 0.19936 | 214 |

The seven-input model found five more positives, while dropping sender count gave the highest mean AP. No smaller model matched 08A on both measures, so 08A was selected before held-out evaluation.

Reserving 12, 24 or 48 reviews per day for non-ACH payments captured zero non-ACH positives and reduced total captures to 224, 220 and 211 respectively. The model still needs better non-ACH detection. On 8 September, 145 of 177 false positives lacked prior USD history, but only four had outgoing activity exclusively in other currencies.

[Feature SQL](src/behaviour.sql) runs locally in DuckDB. Run `python tests/check_history.py` with the original CSV to check the windows against pandas. Notebook 05 writes the comparison to `results/ablation_05.csv` and includes the full results inline.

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

The USD validation population remains unchanged at 180,251 transactions and 189 laundering labels (0.1049%). Preprocessing is fitted only on the relevant training population and applied to validation without refitting. Notebook 09 refits through 8 September before evaluating the test and stress partitions separately.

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
| [05 — Advanced behavioural features](notebooks/05_advanced_behavioural_features.ipynb) | Ablation, account contribution and currency history |
| [06 — Class imbalance](notebooks/06_class_imbalance.ipynb) | Four positive class weights |
| [07 — Hyperparameter optimisation](notebooks/07_hyperparameter_optimisation.ipynb) | Chronological depth and tree-count search |
| [08 — Model generalisation](notebooks/08_model_generalisation.ipynb) | Walk-forward, unseen-account, payment format and tie checks |
| [08A — Currency history, ACH and SHAP](notebooks/08a_currency_ach_shap.ipynb) | Currency and format ablation, global and local TreeSHAP explanations |
| [08B — Model simplification and detection coverage](notebooks/08b_model_simplification_and_coverage.ipynb) | Feature reduction, format rankings, review allocation and false positives |
| [09 — Final evaluation](notebooks/09_final_evaluation.ipynb) | Frozen models, daily budgets, coverage and stress evaluation |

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
- **Exploratory evaluation:** early feature selection was informed by full-dataset EDA, and validation has been reused for model development. The chronological test covers just two days. Stronger evidence requires an independent dataset.
- **Historical coverage:** the dataset covers a short observation period. The first 24 hours are excluded from behavioural model fitting, and the feature assumes transaction history within the observed dataset is available at scoring time. Minute-level timestamp ties are conservatively excluded.
- **Segment coverage:** earlier models concentrated their top-ranked predictions on ACH; coverage and performance across payment formats should be assessed further for expanded models.
- **Account concentration:** extreme transaction velocity is driven by one account. Targeted robustness checks reduce this concern but do not replace systematic unseen-account evaluation.
- **Ranking ties:** tied predictions can affect observed capture counts; Notebook 4 quantifies this sensitivity at the investigation cutoff.
- **Temporal distribution shift:** the late-period USD stress-test partition contains only 416 transactions, including 244 laundering labels, and is not representative of the main transaction population.
- **Limited features and calibration:** the original Model C uses one historical feature. Notebook 05 candidates still need stability checks. Probability calibration and production operational performance have not been established.

This project is intended for research and learning, not for production AML decision-making.

## Roadmap

- [x] Exploratory data analysis
- [x] Logistic regression and XGBoost baseline models
- [x] Multi-feature XGBoost and categorical preprocessing
- [x] Feature ablation and fixed-budget evaluation
- [x] Point-in-time transaction velocity and independent feature checks
- [x] Historical warm-up and account concentration robustness experiments
- [x] XGBoost feature importance, local/global SHAP and dependence plots
- [x] Additional behavioural features: recency, short-term velocity, counterparty diversity, incoming activity and currency-comparable monetary history
- [x] Incremental behavioural feature ablation
- [x] Class imbalance experiments
- [x] Hyperparameter optimisation
- [x] Model generalisation, unseen-account and segment-level diagnostics
- [x] Currency-history and ACH sensitivity checks with candidate TreeSHAP explanations
- [ ] Reusable feature engineering, training and inference modules
- [x] Model simplification, review allocation and format coverage
- [x] Frozen-model chronological test and stress-test evaluation
- [x] Package Model C and deploy the portfolio on Vercel with Neon

## Reproduce the portfolio

The portfolio uses the two held-out days and the three frozen models. The simulator opens on a synthetic ACH payment ranked 22nd on 9 September. Select an example or browse either day's queue. Edits automatically rescore the same payment with all three frozen models. Each uses only its own inputs, and the explanation uses grouped TreeSHAP contributions from the final model. The sliders can adjust related counts, gaps and ratios to keep a scenario feasible. The matrix highlights edited inputs. Capacity uses measured daily budgets of 239, 500 or 1,803 on the original rankings. Changing minutes per review changes analyst hours only. Historical counts, time gaps and ratios must agree. Aggregates cannot establish every detail of the underlying history. Simulations leave the original queue unchanged. Scores indicate review priority and are uncalibrated. The prediction endpoint does not save submitted inputs. Use synthetic examples only.

1. Install both requirements files on Python 3.12, supply the original CSV and run Notebook 05 followed by Notebook 09 with the committed frozen models.
2. In the Notebook 09 kernel, run `from database.prepare import prepare` and then `prepare(test)`. This exports a local, ignored snapshot, verifies score parity and computes grouped TreeSHAP explanations for the top 239 payments each day and global importance for all test payments.
3. On a new Neon database, create a login named `portfolio_reader` without administrative privileges and apply `database/schema.sql`. Set the direct owner connection locally as `ADMIN_DATABASE_URL`. From the repository root, run `python database/publish.py` once to create the test tables and load the snapshot atomically. Unset the owner variable. The legacy Model C tables remain available for rollback.
4. Configure the pooled reader URL as the production secret `DATABASE_URL` on Vercel. Deploy the repository root with `vercel deploy --prod --scope chris-guti`. Never upload the raw CSV or local snapshots.
5. Run `python tests/test_portfolio.py https://financial-crime-risk-scoring.vercel.app`. On macOS Python installations missing their CA bundle, prefix the command with `SSL_CERT_FILE=/etc/ssl/cert.pem`.

## Release checks and rollback

- Before release, record the current production ID from `vercel inspect financial-crime-risk-scoring.vercel.app --scope chris-guti`. On 18 December 2026 the known production target before Signal was `dpl_Hi8kFJ6wYamj7cmPChrRzdSCqZD7`. Refresh this ID if production changes.
- Run `python -m unittest discover -s tests -p 'test_readiness.py'` and the smoke suite above. Check both dates, queue navigation, an invalid history, a successful simulation and reset. At 239, 500 and 1,803 daily reviews expect 130, 158 and 203 detections. Confirm that missing metrics hide the comparison.
- The application limits requests to 60 per IP per minute per warm Python process, with HTTP 429 and a retry interval. Cold starts and parallel instances have independent counters. Review Vercel Firewall and usage alerts before high-traffic promotion. This limit does not cap costs.
- If a release breaks scoring, queue access or the metrics comparison, restore the recorded deployment with `vercel rollback <previous-production-id> --scope chris-guti`. Check `vercel rollback status financial-crime-risk-scoring --scope chris-guti`, inspect the production alias again, then run the smoke tests from the restored revision. Signal requires no database migration. Leave the existing Neon tables and reader secret intact. A rollback cannot repair a database outage.
- See [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback) for deployment eligibility and resuming releases.

## References

- [IBM AML Data repository](https://github.com/IBM/AML-Data)
- [Realistic Synthetic Financial Transactions for Anti-Money Laundering Models](https://arxiv.org/abs/2306.16424) — Altman et al.
