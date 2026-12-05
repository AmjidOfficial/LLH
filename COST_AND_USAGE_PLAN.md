# Legacy Leather House 360 — Cost and Usage Plan

Date: 2026-12-03
Currency of record: USD (Google invoices in USD); PKR figures, when shown, are planning conversions only.
Status: **no paid resource has been enabled yet.** Every number in §3 is an estimate for planning, not a quote. Firebase prices change; confirm with the Google Cloud pricing calculator at provisioning time and re-baseline after the first invoice.

---

## 1. Billing model

- Firebase **Blaze** (pay-as-you-go) is mandatory for Cloud Functions and Storage beyond the free tier. Email/Password Authentication is enabled on the current Spark project (verified 2026-12-04); Cloud Firestore Native has a free tier (`freeTier: true` on the created database). Cloud SQL/SQL Connect and App Hosting line items are void under the 2026-12-04 Firestore decision.
- Billing account: one per organisation, with project `legacy-leathers` (prod) attached; a staging project may be added later. There is no other project.
- Budgets and alerts are configured **before** the first paid resource is created:
  - alert at 50%, 90%, 100% of the monthly budget;
  - email to the owner + technical lead;
  - a second, lower "staging" budget.
- Enabling Blaze, creating Cloud SQL, and raising any quota are approval-gated (brief §44).

---

## 2. Cost drivers

| Driver | Billing basis | Why it matters here |
|---|---|---|
| Cloud SQL for PostgreSQL | vCPU + RAM per hour + SSD storage + backups + egress | **Dominant fixed cost**; always-on |
| SQL Connect | operation volume / connection (confirm current model at provisioning) | grows with dashboards and POS polling |
| App Hosting | Cloud Build minutes + Cloud Run instance time + egress | SSR storefront, admin, POS |
| Cloud Functions Gen 2 | invocations + GB-seconds + egress | POS/sales/pricing call volume |
| Cloud Storage | GB stored + operations + egress | product media; private files |
| Hosting | GB stored + transfer | static assets/PWA |
| Firebase Auth | free to 50k MAU (email/password); SMS billed | staff + customers |
| FCM / Crashlytics / Remote Config / GA4 | free | — |
| App Check (reCAPTCHA Enterprise) | assessments beyond free tier | bot protection |
| Logging/Monitoring | ingestion beyond free allotment | keep logs structured and lean |

---

## 3. Planning scenarios (estimates, us-central1-class pricing)

Assumptions: one retail location at launch, ≤ 50 staff accounts, ≤ 20k monthly storefront sessions, catalogue ≤ 2,000 variants, POS offline queue small. Prices rounded; taxes excluded.

| Scenario | Configuration | Estimated monthly USD |
|---|---|---|
| **Dev** | Emulator Suite only | **0** |
| **Staging** | Cloud SQL 1 vCPU / 3.75 GB, 10 GB SSD, daily backups; App Hosting max 2 instances; Functions min 0; Storage ≤ 5 GB | **60 – 95** |
| **Production, launch year** | Cloud SQL 1 vCPU / 3.75 GB (2 vCPU optional), 20 GB SSD, PITR; App Hosting max 3 instances; Functions modest; Storage 10–20 GB; low egress | **80 – 160** |
| **Production, growth** | Cloud SQL 2 vCPU / 7.5 GB; higher Function and egress volume; media library growth | **200 – 450** |
| **Peak/seasonal** | temporary instance scale-up + campaign traffic | +30 – 80 during campaign weeks |

Notes:

- The Cloud SQL instance alone is roughly **$50 – 65/month** at the 1 vCPU tier and **$100 – 130/month** at 2 vCPU, before storage/backup/egress. This is the number to watch; everything else is comparatively small at launch volumes.
- Staging can be reduced by stopping or downsizing the instance when idle (verify stop/start support in the chosen region) — target **≤ $40/month** idle staging.
- SMS MFA and SMS notifications are usage-billed per message and are excluded above.
- A custom domain adds no Firebase charge; TLS is managed.

---

## 4. Controls to implement with Phase 1

1. **Budgets**: prod and staging budgets with 50/90/100% alerts; billing export to BigQuery optional for weekly review.
2. **Quotas**: cap Cloud Functions max instances, App Hosting max instances, and Cloud SQL storage auto-growth alert.
3. **Instance sizing**: start at the 1 vCPU tier; scale only with evidence (CPU > 60% sustained, p95 query latency breach).
4. **Staging hygiene**: stop/downsize when idle; no production data copies (small synthetic seed).
5. **Query discipline**: server-side pagination everywhere; dashboard aggregates via views; no `SELECT *` on large tables; index review each phase; realtime subscriptions limited to the brief §34 list.
6. **Media discipline**: resize/compress at upload (max width by use case), immutable caching, avoid duplicate originals, lifecycle rule for orphaned uploads after review.
7. **Functions discipline**: min instances 0 except POS critical path if latency demands otherwise; small dependency bundles; batch notifications.
8. **Logging discipline**: structured logs, exclude health checks, 30-day retention for app logs (audit logs live in SQL, not Logging).
9. **Monthly review**: invoice vs budget, top 5 line items, SQL operation counts, Storage growth; recorded in `PROJECT_STATUS.md`.

---

## 5. Cost acceptance gates

| Gate | Requirement before proceeding |
|---|---|
| Enable Blaze | owner approval + budgets/alerts configured |
| Create Cloud SQL (staging) | estimate reviewed; staging budget set |
| Create Cloud SQL (prod) | staging cost observed for ≥ 2 weeks; sizing confirmed |
| App Hosting production | build/instance estimate reviewed; max instances capped |
| App Check enforcement | reCAPTCHA Enterprise tier and quota confirmed |
| Phase 6 mobile | FCM free; App Distribution free; CI build minutes budgeted |
| Phase 7 launch | 3-month runway estimate approved by owner |

---

## 6. What is explicitly *not* assumed

- The platform is **not free**. A realistic floor for a working dev + staging + small production footprint is on the order of **USD 150 – 250/month**, dominated by two Cloud SQL instances.
- No claim is made about the current billing plan or existing spend — that could not be verified (Firebase CLI credentials expired). See `PROJECT_AUDIT.md` §J.
- No prepaid commitment, reseller discount or region-specific price is assumed.
