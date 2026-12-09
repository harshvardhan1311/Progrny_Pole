# Isolated frozen-head candidate experiment

**Experimental only; not promoted. Synthetic and same-dataset results are not field accuracy.**

Production head: `8637ea1dbaa72bdb7738b85fce98b9c9a2493583a2caeeb80b1bb2777e1b8c80` (unchanged).
Frozen backbone: `0e8ddb26731e6360489afa3f6c1bb62495ed48fdc21244aad9abb6aeea3879d7`.
Split canonical SHA256: `9415f2b301f8e25b22dae011d86dc2555b79a5eef9279dc41dfa8751b65a10f3`; file SHA256: `23fe15e123f2d4f00d36e0e799fa0e2acee77910199468466c7a8d15fafe21ae`.
1057 unique images; seed 7; 741 train / 158 validation / 158 test. No dataset, split, class or classifier-weight change.
Candidate: `8bb4412a68a4fefd0019869575a8fc4203b723fa2b847c2dcfdce7b7668c15a6`; 240267 bytes; private `ml/candidate/head.json` only.

## Validation-only selection

minimum validation all-class ECE; ties: NLL, distance to old T, smaller T; retain old unless ECE improves by >1e-12
4801 grid temperatures 0.200..5.000 step 0.001 plus original T; 15 uniform bins, (lower, upper].
Baseline T=1.0606, ECE=0.04832711, NLL=0.24687764.
Selected T=0.962, ECE=0.03080515, NLL=0.24850857.

maximum validation negatives-vs-rice AUROC among rice-only cosine and fixed-shrinkage diagonal Mahalanobis; exact tie retains cosine
Original cosine with all five centroids is included as a diagnostic reference; eligible cosine and diagonal methods exclude negatives from rice prototypes.
Diagonal .1 shrinkage is fixed, toward train-rice per-dimension pooled variance; ddof=0; variance floor=max(1e-6,1e-4*mean(pooled variance)). Score is minimum class mean standardized squared distance.
Candidate OOD threshold: validation rice 98th percentile, linear quantile, strict score > threshold flags; no threshold clamp.

| Validation OOD method | AUROC | Threshold | Rice falsely flagged | Negatives flagged |
|---|---:|---:|---:|---:|
| existing_cosine_all_classes | 0.985833 | 0.28323594 | 3/129 (2.3256%) | 75.8621% |
| cosine_rice_only | 1.000000 | 0.28323585 | 3/129 (2.3256%) | 100.0000% |
| diagonal_mahalanobis_rice | 1.000000 | 2.89077226 | 3/129 (2.3256%) | 100.0000% |

Selected method: **cosine_rice_only**.
validation all-class confidence-only including negatives; smallest .30:.01:.95 floor achieving >=.95 accuracy and >=max(20,int(.25*n)) accepted; fallback best accuracy then coverage
Selected confidence floor: 0.67.
These validation estimates are selection-biased; no test or perturbation outcomes choose settings. Known not-leaf negatives do not establish detection of unsupported crops or field OOD.

## Independently reloaded rounded head

| Split / head | n | Accuracy | Macro F1 | ECE | Full-policy coverage | Accepted accuracy |
|---|---:|---:|---:|---:|---:|---:|
| val / baseline | 158 | 0.911392 | 0.917746 | 0.048327 | 0.734177 (116) | 0.939655 |
| val / candidate | 158 | 0.911392 | 0.917746 | 0.030805 | 0.715190 (113) | 0.938053 |
| test / baseline | 158 | 0.924051 | 0.928713 | 0.058191 | 0.778481 (123) | 0.926829 |
| test / candidate | 158 | 0.924051 | 0.928713 | 0.044027 | 0.746835 (118) | 0.932203 |

Reliability bins (including empty bins) are in `evaluation.json`, validation and test, baseline and candidate. Inherited head.metrics are baseline-only; authoritative candidate measurements are in evaluation.json.
Full policy excludes predicted not-leaf, confidence below floor, or OOD above threshold. Baseline reproduces the original all-class cosine policy.

## Risk / coverage

Confidence-only curves explicitly disable abstention and include all five classes, or restrict the population by true disease codes 3/4/7 (exclude healthy and negatives). Disease-only is retrospective subgroup measurement, not a deployable truth filter.
Full-policy curves cannot override base abstention. Coverage denominator is the named population; requested counts ceil(target*n). Unattainable 80%/90% points are null, not extrapolated.
AURC convention: right-rectangle mean of cumulative error rates at k=1..eligible n. Conditional AURC normalizes eligible n; population partial area normalizes total n and does not invent the missing coverage area.

| Head / population / ranking | Population / eligible n | Max coverage | Conditional AURC | Risk @80 | Risk @90 |
|---|---:|---:|---:|---:|---:|
| baseline / all_classes_confidence_only | 158 / 158 | 1.000000 | 0.013111 | 0.023622 (n=127) | 0.062937 (n=143) |
| baseline / true_disease_only_confidence_only | 106 / 106 | 1.000000 | 0.027059 | 0.082353 (n=85) | 0.093750 (n=96) |
| baseline / all_classes_full_policy | 158 / 123 | 0.778481 | 0.016882 | unachievable | unachievable |
| baseline / true_disease_only_full_policy | 106 / 102 | 0.962264 | 0.024087 | 0.082353 (n=85) | 0.093750 (n=96) |
| candidate / all_classes_confidence_only | 158 / 158 | 1.000000 | 0.013115 | 0.023622 (n=127) | 0.062937 (n=143) |
| candidate / true_disease_only_confidence_only | 106 / 106 | 1.000000 | 0.027073 | 0.082353 (n=85) | 0.093750 (n=96) |
| candidate / all_classes_full_policy | 158 / 118 | 0.746835 | 0.014253 | unachievable | unachievable |
| candidate / true_disease_only_full_policy | 106 / 97 | 0.915094 | 0.020556 | 0.082353 (n=85) | 0.083333 (n=96) |

## Deterministic robustness (measurement only)

Six PIL synthetic transformations on the exact held-out test source images, before the existing RGB center crop/bilinear 224/ImageNet preprocessing. Clean features are freshly inferred, not just copied from cache. No transformations become training or selection data.
Status: complete. CPU ONNX Runtime; model input shape [1, 3, 224, 224], actual batch 1. Runtime 46.3s.
| Condition / head | n | Accuracy | Coverage | Accepted accuracy | ECE |
|---|---:|---:|---:|---:|---:|
| clean / baseline | 158 | 0.924051 | 0.778481 (123) | 0.926829 | 0.058191 |
| clean / candidate | 158 | 0.924051 | 0.746835 (118) | 0.932203 | 0.044027 |
| brightness_0.7 / baseline | 158 | 0.917722 | 0.708861 (112) | 0.955357 | 0.044211 |
| brightness_0.7 / candidate | 158 | 0.917722 | 0.670886 (106) | 0.962264 | 0.051120 |
| brightness_1.3 / baseline | 158 | 0.886076 | 0.734177 (116) | 0.913793 | 0.058808 |
| brightness_1.3 / candidate | 158 | 0.886076 | 0.708861 (112) | 0.928571 | 0.070959 |
| contrast_0.7 / baseline | 158 | 0.905063 | 0.734177 (116) | 0.931034 | 0.044899 |
| contrast_0.7 / candidate | 158 | 0.905063 | 0.683544 (108) | 0.953704 | 0.053245 |
| gaussian_blur_1.5 / baseline | 158 | 0.797468 | 0.702532 (111) | 0.810811 | 0.085215 |
| gaussian_blur_1.5 / candidate | 158 | 0.797468 | 0.658228 (104) | 0.836538 | 0.085898 |
| jpeg_quality_40 / baseline | 158 | 0.867089 | 0.759494 (120) | 0.866667 | 0.050361 |
| jpeg_quality_40 / candidate | 158 | 0.867089 | 0.727848 (115) | 0.886957 | 0.054181 |
| low_light_gamma_1.8 / baseline | 158 | 0.892405 | 0.708861 (112) | 0.919643 | 0.031338 |
| low_light_gamma_1.8 / candidate | 158 | 0.892405 | 0.696203 (110) | 0.918182 | 0.039993 |

Synthetic corruptions are not field photographs and do not establish field improvement. Public source split can contain near-duplicates/related parent images despite exact-byte dedup. Decoder/orientation and numerical runtime differences remain possible. No browser runtime or UI changes, no public model promotion, no field-accuracy claim.

## Interpretation and verification

Calibration improved clean validation/test ECE, not raw classification accuracy. Candidate ECE was **worse than baseline on every one of the six synthetic perturbations**. Blur reduced both heads' accuracy to 0.797468. Lower candidate policy coverage explains most accepted-accuracy gains; gamma accepted accuracy slightly decreased. This is a trade-off experiment, not evidence to promote automatically.

Actual command results (all exit status 0): `python ml/candidate_test.py` (12 tests), `python -m unittest discover -s ml -p '*test.py'` (16 tests), `npx vitest run src/lib/ml/quality.test.ts` (12 tests), `npm test` (224 tests / 18 files), `npx tsc --noEmit`, selection, independent evaluation, robustness, and a second selection run. The second run reproduced the candidate head SHA256 byte-for-byte. The existing Vite CJS deprecation warning remains; no test failure was hidden.

Final hash audit confirmed production head, frozen backbone, feature cache, split file, original report, and original model card unchanged. Fresh clean ONNX features matched the cache exactly (maximum absolute difference 0.0). All seven robustness conditions finished with n=158; 1106 source-image forward passes, fixed batch 1, 46.3 seconds.

The additive `assessImageQuality` helper is measurement-only and not integrated into UI or inference. It uses byte-space Rec.709 luma, population luma standard deviation, and interior four-neighbor Laplacian variance. Unvalidated hint thresholds are mean luma <45, contrast <18, sharpness <80; priority is dim, low-contrast, blurry, good. Passing the heuristic does not establish image suitability.
