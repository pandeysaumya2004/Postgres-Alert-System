# PostgreSQL Alerting System

A PostgreSQL-based alerting system that connects directly to a **live PostgreSQL database**, continuously monitors business data, evaluates predefined conditions, and triggers alerts when specified thresholds or business rules are met.

The system uses configurable alert definitions and identify important changes in live business data through a polling-based mechanism.

---

## 🚀 Features

- **Live PostgreSQL Connection** – Connects directly to an active PostgreSQL database.
- **Automated Monitoring** – Periodically checks configured alert conditions.
- **Threshold-Based Conditions** – Supports operators such as `>`, `<`, `>=`, `<=`, `=`, and `!=`.
- **Multiple Alert Types** – Multiple business metrics can be monitored simultaneously.
- **Fault Isolation** – Failure of one alert does not stop other alerts from being evaluated.
- **Extensible Architecture** – New alerts and conditions can be added easily.

---

## 🏗️ How It Works

The system follows this workflow:

```text
                Live PostgreSQL Database
                         │
                         ▼
                  Alert Scheduler
                         │
                         ▼
                 Load Alert Rules
                         │
                         ▼
                  Get KPI / Value
                         │
                         ▼
                Evaluate Condition
                         │
                 ┌───────┴───────┐
                 │               │
              FALSE             TRUE
                 │               │
                 ▼               ▼
              Skip Alert     Trigger Alert
