# Data Flow Diagrams

## 5. Data Flow Diagram — Level 0 (Context Diagram)

```mermaid
flowchart LR
  Admin["Admin"] -->|"Users, System Config, Org Data"| SRMS(("Smart Roster\nManagement System"))
  Ops["Operations Manager"] -->|"Brands, Rules, Leaves,\nGenerate / Publish Roster"| SRMS
  Lead["Pod Lead"] -->|"Pod Roster Review,\nLeave Approval"| SRMS
  Emp["Employee"] -->|"Leave Requests,\nAvailability Updates"| SRMS

  SRMS -->|"Analytics Dashboard,\nAudit Logs"| Admin
  SRMS -->|"Monthly Roster, Conflicts,\nBackup Recommendations, Exports"| Ops
  SRMS -->|"Pod Schedule, Pod Leave Queue"| Lead
  SRMS -->|"Personal Roster, Weekly Offs,\nLeave Status"| Emp
```

## 6. Data Flow Diagram — Level 1 (Core Operational Processes)

```mermaid
flowchart TB
  User["Authenticated User"] --> P1["1.0 Auth & RBAC"]
  P1 --> D1[("profiles")]

  User --> P2["2.0 Org & Rule Config"]
  P2 --> D2[("pods, employees, brands,\nprocesses, employee_assignments,\noperating_rules, public_holidays")]

  User --> P3["3.0 Leave & Availability Mgmt"]
  P3 --> D3[("leaves,\nemployee_availability")]
  P3 -->|"On Approval / Unavail."| P5

  User --> P4["4.0 Roster Generator\n(MCF Greedy + Repair)"]
  D2 --> P4
  D3 --> P4
  P4 --> D4[("roster, roster_assignments")]
  P4 --> P5["5.0 Conflict Validator"]

  P5 --> D5[("scheduling_conflicts")]
  D4 --> P5
  D2 --> P5
  D3 --> P5

  User --> P6["6.0 Backup Recommender\n& Change Mgmt"]
  D2 --> P6
  D3 --> P6
  D4 --> P6
  P6 -->|"Approved Backup"| D4
  P6 --> P5

  D4 --> P7["7.0 Reporting & Export\n(CSV / XLSX / Print)"]
  D5 --> P7
  P7 --> User
```
