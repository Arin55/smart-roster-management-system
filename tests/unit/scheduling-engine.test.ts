import { describe, expect, it } from "vitest";
import { buildSeedSnapshot } from "@/lib/db/seed-data";
import { generateMonthlyRoster } from "@/algorithms/roster-generator";
import { validateRoster, getRequiredStaffing } from "@/algorithms/coverage-validator";
import { analyzeUnavailabilityImpact, recommendBackups } from "@/algorithms/backup-recommender";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSessionToken, verifySessionToken } from "@/lib/auth/session";

describe("Smart Roster Scheduling Engine & Validation", () => {
  it("Scenario 1: deterministically generates a full monthly roster for 32 employees", () => {
    const snap = buildSeedSnapshot();
    expect(snap.employees.length).toBeGreaterThanOrEqual(30);
    expect(snap.brands.length).toBeGreaterThanOrEqual(10);
    expect(snap.pods.length).toBeGreaterThanOrEqual(4);
    expect(snap.processes.length).toBeGreaterThanOrEqual(4);

    // 80% single-resource ratio check (12/15 = 80%)
    const singleCount = snap.brands.filter((b) => b.staffing_model === "single_resource").length;
    expect(singleCount / snap.brands.length).toBeCloseTo(0.8, 2);

    const run1 = generateMonthlyRoster({
      rosterId: "test-r1",
      month: 12,
      year: 2026,
      snapshot: snap,
    });
    const run2 = generateMonthlyRoster({
      rosterId: "test-r1",
      month: 12,
      year: 2026,
      snapshot: snap,
    });

    // Deterministic output: exact same coverage, conflict count, and assignment count
    expect(run1.validation.coveragePct).toBe(run2.validation.coveragePct);
    expect(run1.conflicts.length).toBe(run2.conflicts.length);
    expect(run1.assignments.length).toBe(run2.assignments.length);
    expect(run1.validation.coveragePct).toBeGreaterThan(90);

    // Verify no employee is assigned working on approved leave
    const leaveConflicts = run1.conflicts.filter((c) => c.type === "leave_conflict");
    expect(leaveConflicts.length).toBe(0);
  });

  it("Scenario 2: single-resource brand employee unavailability triggers critical gap & backup recommendations", () => {
    const snap = buildSeedSnapshot();
    const generated = generateMonthlyRoster({
      rosterId: "test-r2",
      month: 12,
      year: 2026,
      snapshot: snap,
    });

    const aarav = snap.employees.find((e) => e.employee_code === "EMP-002")!;
    const solis = snap.brands.find((b) => b.code === "SOL")!;
    const ndr = snap.processes.find((p) => p.code === "NDR")!;

    // 2A: Confirm the engine auto-repaired Solis NDR on 2026-12-16 with an eligible backup (no silent failure)
    const repairedBackup = generated.assignments.find(
      (a) =>
        a.work_date === "2026-12-16" &&
        a.brand_id === solis.id &&
        a.process_id === ndr.id &&
        a.status === "working" &&
        a.is_backup
    );
    expect(repairedBackup).toBeDefined();

    // 2B: Simulate removing coverage on 2026-12-16 (no backup approved yet) -> must raise CRITICAL brand_no_coverage
    const withoutBackup = generated.assignments.filter(
      (a) => !(a.work_date === "2026-12-16" && a.brand_id === solis.id && a.process_id === ndr.id)
    );
    const postVal = validateRoster({
      rosterId: "test-r2",
      month: 12,
      year: 2026,
      assignments: withoutBackup,
      snapshot: snap,
    });
    const solisNdrConflict = postVal.conflicts.find(
      (c) =>
        c.conflict_date === "2026-12-16" &&
        c.brand_id === solis.id &&
        c.process_id === ndr.id &&
        c.severity === "critical" &&
        c.type === "brand_no_coverage"
    );
    expect(solisNdrConflict).toBeDefined();

    // 2C: Backup recommender ranks compatible NDR-trained employees
    const backups = recommendBackups({
      date: "2026-12-16",
      brandId: solis.id,
      processId: ndr.id,
      excludeEmployeeId: aarav.id,
      rosterAssignments: withoutBackup,
      snapshot: snap,
    });
    expect(backups.length).toBeGreaterThan(0);
    expect(backups[0].is_available_on_date).toBe(true);
    expect(backups[0].score).toBeGreaterThan(0);
  });

  it("Scenario 3: one employee from a 3-person multi-resource brand takes leave", () => {
    const snap = buildSeedSnapshot();
    const sneha = snap.employees.find((e) => e.employee_code === "EMP-005")!; // Aura Botanics CS
    const generated = generateMonthlyRoster({
      rosterId: "test-r3",
      month: 12,
      year: 2026,
      snapshot: snap,
    });

    const impact = analyzeUnavailabilityImpact({
      employeeId: sneha.id,
      date: "2026-12-10",
      rosterAssignments: generated.assignments,
      snapshot: snap,
    });
    expect(impact.affectedSlots.length).toBeGreaterThanOrEqual(1);
    // Remaining Aura team / float backup should be recommended
    expect(impact.affectedSlots[0].recommendations.length).toBeGreaterThan(0);
  });

  it("Scenario 4: detects process requiring minimum 2 employees when only 1 is available", () => {
    const snap = buildSeedSnapshot();
    const aura = snap.brands.find((b) => b.code === "AUR")!;
    const cs = snap.processes.find((p) => p.code === "CS")!;

    // Restrict Aura CS assignments to a single working employee on 2026-12-08
    const sneha = snap.employees.find((e) => e.employee_code === "EMP-005")!;
    const minimalAssignments = [
      {
        id: "manual-1",
        roster_id: "test-r4",
        work_date: "2026-12-08",
        employee_id: sneha.id,
        brand_id: aura.id,
        process_id: cs.id,
        status: "working" as const,
        shift_slot: "morning" as const,
        is_override: false,
        is_backup: false,
        replaced_employee_id: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
    ];

    const val = validateRoster({
      rosterId: "test-r4",
      month: 12,
      year: 2026,
      assignments: minimalAssignments,
      snapshot: snap,
    });

    const understaffed = val.conflicts.find(
      (c) =>
        c.conflict_date === "2026-12-08" &&
        c.brand_id === aura.id &&
        c.process_id === cs.id &&
        c.type === "process_understaffed"
    );
    expect(understaffed).toBeDefined();
    expect(understaffed?.severity).toBe("high");
    expect(understaffed?.is_mandatory).toBe(true);
  });

  it("Scenario 5: detects employee with incompatible overlapping shift assignments", () => {
    const snap = buildSeedSnapshot();
    const emp = snap.employees.find((e) => e.employee_code === "EMP-008")!;
    const aura = snap.brands.find((b) => b.code === "AUR")!;
    const solis = snap.brands.find((b) => b.code === "SOL")!;
    const cs = snap.processes.find((p) => p.code === "CS")!;

    const assignments = [
      {
        id: "ov-1",
        roster_id: "test-r5",
        work_date: "2026-12-09",
        employee_id: emp.id,
        brand_id: aura.id,
        process_id: cs.id,
        status: "working" as const,
        shift_slot: "morning" as const,
        is_override: false,
        is_backup: false,
        replaced_employee_id: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "ov-2",
        roster_id: "test-r5",
        work_date: "2026-12-09",
        employee_id: emp.id,
        brand_id: solis.id,
        process_id: cs.id,
        status: "working" as const,
        shift_slot: "evening" as const,
        is_override: false,
        is_backup: false,
        replaced_employee_id: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
    ];

    const val = validateRoster({
      rosterId: "test-r5",
      month: 12,
      year: 2026,
      assignments,
      snapshot: snap,
    });

    const overlap = val.conflicts.find(
      (c) =>
        c.conflict_date === "2026-12-09" &&
        c.employee_id === emp.id &&
        c.type === "overlapping_assignment"
    );
    expect(overlap).toBeDefined();
    expect(overlap?.severity).toBe("high");
  });

  it("validates public holiday rules separately for 365-day vs excl-holiday calendars", () => {
    const snap = buildSeedSnapshot();
    const solis = snap.brands.find((b) => b.code === "SOL")!;
    const cs = snap.processes.find((p) => p.code === "CS")!;
    const acc = snap.processes.find((p) => p.code === "ACC")!;

    const solisCS = snap.operating_rules.find((r) => r.brand_id === solis.id && r.process_id === cs.id)!;
    const solisACC = snap.operating_rules.find((r) => r.brand_id === solis.id && r.process_id === acc.id)!;

    // 2026-12-25 is Christmas Day (national holiday)
    expect(getRequiredStaffing(solisCS, "2026-12-25", snap.public_holidays)).toBe(1); // 365_days operates!
    expect(getRequiredStaffing(solisACC, "2026-12-25", snap.public_holidays)).toBe(0); // daily_excl_holidays off!
  });

  it("validates password hashing and signed HMAC session tokens", () => {
    const hash = hashPassword("Ops@123");
    expect(verifyPassword("Ops@123", hash)).toBe(true);
    expect(verifyPassword("WrongPass", hash)).toBe(false);

    const token = createSessionToken({
      userId: "u-1",
      email: "ops@datastraw.demo",
      fullName: "Ops Manager",
      role: "operations_manager",
      employeeId: null,
      authMode: "local",
    });
    const decoded = verifySessionToken(token);
    expect(decoded?.role).toBe("operations_manager");
    expect(verifySessionToken(token + "tamper")).toBeNull();
  });
});
