# Scheduling Engine & Conflict Detection Flowcharts

## 11. Scheduling Algorithm Flowchart (Deterministic MCF Greedy + Repair)

```mermaid
flowchart TD
  Start(["Start: generateMonthlyRoster(month, year)"]) --> Load["Index active employees, brands, processes,\noperating rules, approved leaves, comp-offs,\nunavailability & public holidays"]
  Load --> DayLoop{"Next date\nin month?"}
  DayLoop -->|"No"| Validate["Final validateRoster() pass\n(never emit silent invalid roster)"]
  DayLoop -->|"Yes"| Demand["Compute required staffing for each\nactive (brand, process) operating rule"]
  Demand --> SortMCF["Sort slots Most-Constrained-First:\n1. Lowest slack (candidates - required)\n2. Single-resource brands first\n3. Calendar strictness (365 > daily > Mon-Sat)\n4. Deterministic code tie-break"]
  SortMCF --> Pass1A["Pass 1A: Assign highest-ranked eligible\nemployee NOT on preferred weekly off\n(primary + fairness + consec-days score)"]
  Pass1A --> CheckMet{"Required\nstaffing met?"}
  CheckMet -->|"No"| Pass1B["Pass 1B: Mandatory coverage override\n(assign eligible employee on preferred off;\nflag preference_violation warning)"]
  CheckMet -->|"Yes"| NextSlot["Next slot"]
  Pass1B --> CheckMet2{"Still short?"}
  CheckMet2 -->|"Yes"| QueueRepair["Queue for Pass 2 Repair"]
  CheckMet2 -->|"No"| NextSlot
  QueueRepair --> NextSlot
  NextSlot --> Repair["Pass 2 (Repair): Search same-pod float\nor Pod Lead trained on same process\nwith compatible shift slot & capacity"]
  Repair --> RestPass["Pass 3: Assign remaining employees to\nleave / comp_off / unavailable /\npublic_holiday / weekly_off"]
  RestPass --> DayLoop
  Validate --> Output(["Return assignments[], conflicts[],\ncoveragePct & summary"])
```

## 12. Conflict Detection Flowchart

```mermaid
flowchart TD
  In(["Input: RosterAssignment[] + DB Snapshot"]) --> LoopRules["For each active (brand, process) rule\nand each date in month"]
  LoopRules --> Req["getRequiredStaffing(rule, date, holidays)"]
  Req --> Compare{"working < required?"}
  Compare -->|"working == 0"| Crit1["CRITICAL (Mandatory):\nbrand_no_coverage"]
  Compare -->|"0 < working < req"| High1["HIGH (Mandatory):\nprocess_understaffed"]
  Compare -->|"ok"| EmpChecks["For each working (employee, date)"]

  Crit1 --> EmpChecks
  High1 --> EmpChecks

  EmpChecks --> C1{"Approved leave\nor comp-off?"}
  C1 -->|"Yes"| Crit2["CRITICAL (Mandatory):\nleave_conflict"]
  C1 -->|"No"| C2{"Marked\nunavailable?"}
  C2 -->|"Yes"| Crit3["CRITICAL (Mandatory):\nunavailability_conflict"]
  C2 -->|"No"| C3{"Non-operating day\nunder rule?"}
  C3 -->|"Yes"| Med1["MEDIUM (Mandatory):\nholiday_rule_conflict"]
  C3 -->|"No"| C4{"Incompatible slots\nor > max_brands?"}
  C4 -->|"Yes"| High2["HIGH (Mandatory):\noverlapping_assignment"]
  C4 -->|"No"| C5{"On preferred\nweekly off?"}
  C5 -->|"Yes"| Med2["MEDIUM (Preference):\nweekly_off_conflict"]
  C5 -->|"No"| Ok["Valid assignment"]
```
