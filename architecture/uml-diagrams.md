# UML Diagrams

## 7. UML Use Case Diagram

```mermaid
flowchart LR
  subgraph Actors
    Admin(("Admin"))
    Ops(("Ops Manager"))
    Lead(("Pod Lead"))
    Emp(("Employee"))
  end

  subgraph System["Smart Roster Management System"]
    UC1(["Manage Users & System Settings"])
    UC2(["CRUD Employees, Brands, Pods, Processes"])
    UC3(["Configure Operating Rules & Holidays"])
    UC4(["Generate & Publish Monthly Roster"])
    UC5(["Edit Roster Cell & Revalidate"])
    UC6(["Analyze Impact & Approve Backup"])
    UC7(["Approve / Reject Pod Leaves"])
    UC8(["Review Pod Roster"])
    UC9(["View Personal Roster"])
    UC10(["Apply for Leave / Comp-Off"])
    UC11(["Export CSV / Excel Reports"])
  end

  Admin --> UC1
  Admin --> UC2
  Admin --> UC3
  Admin --> UC4
  Admin --> UC11

  Ops --> UC2
  Ops --> UC3
  Ops --> UC4
  Ops --> UC5
  Ops --> UC6
  Ops --> UC7
  Ops --> UC11

  Lead --> UC7
  Lead --> UC8
  Lead --> UC5
  Lead --> UC11

  Emp --> UC9
  Emp --> UC10
```

## 8. UML Class Diagram (Domain & Engine)

```mermaid
classDiagram
  class Employee {
    +string id
    +string employee_code
    +string full_name
    +string pod_id
    +UserRole role
    +int preferred_weekly_off_day
    +int max_brands
    +string shift_slot
    +number leave_balance
    +number comp_off_balance
  }
  class Brand {
    +string id
    +string name
    +string code
    +string staffing_model
    +CalendarMode default_calendar_mode
    +int min_daily_staffing
  }
  class Process {
    +string id
    +string name
    +string code
    +CalendarMode default_calendar_mode
    +int default_min_staffing
  }
  class OperatingRule {
    +string brand_id
    +string process_id
    +CalendarMode calendar_mode
    +int min_staffing
    +int sunday_min_staffing
    +int holiday_min_staffing
  }
  class RosterGenerator {
    +generateMonthlyRoster(params) GeneratedRosterOutput
    -rankCandidate(ea) number
    -shiftsCompatible(existing, slot) boolean
  }
  class CoverageValidator {
    +validateRoster(params) ValidationResult
    +doesRuleOperateOnDate(rule, date, holidays) boolean
    +getRequiredStaffing(rule, date, holidays) number
  }
  class BackupRecommender {
    +recommendBackups(params) BackupRecommendation[]
    +analyzeUnavailabilityImpact(params) UnavailabilityImpact
  }

  Brand "1" --> "*" OperatingRule
  Process "1" --> "*" OperatingRule
  RosterGenerator ..> CoverageValidator : invokes
  RosterGenerator ..> OperatingRule : reads
  RosterGenerator ..> Employee : schedules
  BackupRecommender ..> CoverageValidator : computes gap
```

## 9. UML Sequence Diagram — Monthly Roster Generation

```mermaid
sequenceDiagram
  actor Ops as Operations Manager
  participant UI as /roster Page
  participant API as POST /api/roster/generate
  participant Auth as requireRole()
  participant Svc as generateAndPersistRoster()
  participant Gen as generateMonthlyRoster()
  participant Val as validateRoster()
  participant DB as Supabase / Local Store

  Ops->>UI: Select month/year & click Generate
  UI->>API: POST { month, year }
  API->>Auth: Verify session & role (admin | ops_manager)
  Auth-->>API: Authorized
  API->>DB: loadDb() snapshot
  API->>Svc: Execute generation
  Svc->>Gen: Run MCF greedy + repair pass
  Gen->>Val: Validate all rules, leaves, shifts & prefs
  Val-->>Gen: conflicts[], coveragePct, brandCoverage[]
  Gen-->>Svc: GeneratedRosterOutput
  Svc->>DB: Delete old draft rows & upsert assignments + conflicts
  Svc->>DB: Insert ROSTER_GENERATED activity log
  Svc-->>API: { roster, coveragePct, conflictCount }
  API-->>UI: 200 OK JSON
  UI-->>Ops: Toast summary & refreshed matrix + conflicts tab
```

## 10. Authentication Flow Diagram

```mermaid
sequenceDiagram
  actor User
  participant Login as /login Page
  participant API as POST /api/auth/login
  participant Supa as Supabase Auth
  participant Local as PBKDF2 + HMAC Session
  participant Guard as API Route Guard

  User->>Login: Submit email & password
  Login->>API: POST credentials
  alt Supabase Configured
    API->>Supa: signInWithPassword(email, password)
    Supa-->>API: Verified user + SSR cookies
  else Local Persistent Mode
    API->>Local: Verify PBKDF2-SHA256 hash (timingSafeEqual)
    Local-->>API: Set HttpOnly HMAC-SHA256 cookie (srms_session)
  end
  API-->>Login: 200 OK { user, role }
  Login-->>User: Redirect to /dashboard

  User->>Guard: Request protected /api/* endpoint
  Guard->>Guard: Verify cookie / Supabase JWT + check allowedRoles
  Guard-->>User: 200 Data OR 401 Unauthenticated OR 403 Forbidden
```
