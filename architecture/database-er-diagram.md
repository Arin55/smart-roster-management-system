# Database Architecture & ER Diagram

The database contains **15 normalized PostgreSQL tables** defined in [`supabase/migrations/001_initial_schema.sql`](../supabase/migrations/001_initial_schema.sql) with primary keys, foreign keys, check constraints, unique partial indexes, `updated_at` triggers, and Row Level Security (RLS) policies.

## 4. Database ER Diagram

```mermaid
erDiagram
  PODS ||--o{ EMPLOYEES : "contains"
  EMPLOYEES ||--o| PODS : "leads"
  EMPLOYEES ||--o| PROFILES : "links_to"
  EMPLOYEES ||--o{ EMPLOYEES : "reports_to"
  PODS ||--o{ BRANDS : "manages"

  EMPLOYEES ||--o{ EMPLOYEE_ASSIGNMENTS : "assigned"
  BRANDS ||--o{ EMPLOYEE_ASSIGNMENTS : "staffed_by"
  PROCESSES ||--o{ EMPLOYEE_ASSIGNMENTS : "executed_in"

  BRANDS ||--o{ OPERATING_RULES : "defines"
  PROCESSES ||--o{ OPERATING_RULES : "governed_by"

  EMPLOYEES ||--o{ EMPLOYEE_AVAILABILITY : "declares"
  EMPLOYEES ||--o{ LEAVES : "requests"
  PROFILES ||--o{ LEAVES : "reviews"

  ROSTER ||--o{ ROSTER_ASSIGNMENTS : "contains"
  EMPLOYEES ||--o{ ROSTER_ASSIGNMENTS : "scheduled_for"
  BRANDS ||--o{ ROSTER_ASSIGNMENTS : "covers"
  PROCESSES ||--o{ ROSTER_ASSIGNMENTS : "performs"

  ROSTER ||--o{ SCHEDULING_CONFLICTS : "flags"
  BRANDS ||--o{ SCHEDULING_CONFLICTS : "affected_brand"
  PROCESSES ||--o{ SCHEDULING_CONFLICTS : "affected_process"
  EMPLOYEES ||--o{ SCHEDULING_CONFLICTS : "affected_employee"

  ROSTER ||--o{ ROSTER_APPROVALS : "approved_by"
  PODS ||--o{ ROSTER_APPROVALS : "pod_review"
  PROFILES ||--o{ ROSTER_APPROVALS : "approver"
  PROFILES ||--o{ ACTIVITY_LOGS : "performs"

  PODS {
    uuid id PK
    text name UK
    text code UK
    uuid lead_employee_id FK
    boolean is_active
  }
  EMPLOYEES {
    uuid id PK
    text employee_code UK
    text full_name
    text email UK
    uuid pod_id FK
    uuid pod_lead_id FK
    text role
    text status
    smallint preferred_weekly_off_day
    int max_brands
    text shift_slot
    numeric leave_balance
    numeric comp_off_balance
  }
  PROFILES {
    uuid id PK
    text email UK
    text full_name
    text role
    uuid employee_id FK
    boolean is_active
  }
  BRANDS {
    uuid id PK
    text name UK
    text code UK
    text staffing_model
    text default_calendar_mode
    int min_daily_staffing
    uuid pod_id FK
    boolean is_active
  }
  PROCESSES {
    uuid id PK
    text name UK
    text code UK
    text default_calendar_mode
    int default_min_staffing
    boolean is_system
    boolean is_active
  }
  EMPLOYEE_ASSIGNMENTS {
    uuid id PK
    uuid employee_id FK
    uuid brand_id FK
    uuid process_id FK
    boolean is_primary
    int allocation_pct
    text shift_slot
    date start_date
    date end_date
    text status
  }
  OPERATING_RULES {
    uuid id PK
    uuid brand_id FK
    uuid process_id FK
    text calendar_mode
    int min_staffing
    int sunday_min_staffing
    int holiday_min_staffing
    jsonb day_overrides
    boolean is_active
  }
  EMPLOYEE_AVAILABILITY {
    uuid id PK
    uuid employee_id FK
    date date
    boolean is_available
    text reason
  }
  LEAVES {
    uuid id PK
    uuid employee_id FK
    text leave_type
    date start_date
    date end_date
    numeric total_days
    text status
    uuid reviewed_by FK
  }
  PUBLIC_HOLIDAYS {
    uuid id PK
    text name
    date holiday_date
    boolean is_national
    uuid[] brand_ids
  }
  ROSTER {
    uuid id PK
    smallint month
    int year
    text title
    text status
    numeric coverage_pct
    int conflict_count
    jsonb summary
  }
  ROSTER_ASSIGNMENTS {
    uuid id PK
    uuid roster_id FK
    date work_date
    uuid employee_id FK
    uuid brand_id FK
    uuid process_id FK
    text status
    text shift_slot
    boolean is_override
    boolean is_backup
    uuid replaced_employee_id FK
  }
  SCHEDULING_CONFLICTS {
    uuid id PK
    uuid roster_id FK
    text conflict_code
    text type
    text severity
    date conflict_date
    uuid brand_id FK
    uuid process_id FK
    uuid employee_id FK
    boolean is_mandatory
    text status
  }
  ROSTER_APPROVALS {
    uuid id PK
    uuid roster_id FK
    uuid pod_id FK
    uuid approver_id FK
    text role
    text status
  }
  ACTIVITY_LOGS {
    uuid id PK
    uuid actor_id FK
    text actor_name
    text action
    text entity_type
    text entity_id
    jsonb details
  }
```
