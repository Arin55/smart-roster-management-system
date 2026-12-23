import type {
  ActivityLog,
  Brand,
  DatabaseSnapshot,
  Employee,
  EmployeeAssignment,
  EmployeeAvailability,
  LeaveRequest,
  LocalUserCredential,
  OperatingRule,
  Pod,
  Process,
  Profile,
  PublicHoliday,
} from "@/types/domain";
import { hashPassword } from "@/lib/auth/password";

// Deterministic UUID helper so seed IDs are valid PostgreSQL UUIDs and stable across reloads
function uid(namespace: string, num: number): string {
  const prefix = {
    pod: "10000000-0000-4000-8000",
    emp: "20000000-0000-4000-8000",
    brd: "30000000-0000-4000-8000",
    prc: "40000000-0000-4000-8000",
    asg: "50000000-0000-4000-8000",
    rul: "60000000-0000-4000-8000",
    avl: "70000000-0000-4000-8000",
    lve: "80000000-0000-4000-8000",
    hol: "90000000-0000-4000-8000",
    prf: "a0000000-0000-4000-8000",
    log: "b0000000-0000-4000-8000",
  }[namespace] ?? "f0000000-0000-4000-8000";
  return `${prefix}-${String(num).padStart(12, "0")}`;
}

export const DEMO_ACCOUNTS = [
  {
    email: "admin@datastraw.demo",
    password: "Admin@123",
    role: "admin" as const,
    label: "Admin",
    description: "Full access, user & system config",
  },
  {
    email: "ops@datastraw.demo",
    password: "Ops@123",
    role: "operations_manager" as const,
    label: "Operations Manager",
    description: "Manage org, leaves, generate & publish rosters",
  },
  {
    email: "ananya.sharma@datastraw.demo",
    password: "Lead@123",
    role: "pod_lead" as const,
    label: "Pod Lead (Pod Alpha)",
    description: "Review pod roster & approve pod leaves",
  },
  {
    email: "aarav.mehta@datastraw.demo",
    password: "Emp@123",
    role: "employee" as const,
    label: "Employee (Solis Skincare)",
    description: "View personal roster & apply for leave",
  },
];

export function buildSeedSnapshot(): DatabaseSnapshot {
  const now = "2026-12-01T09:00:00.000Z";

  // ---------------------------------------------------------------------------
  // 1. Processes (4 core configurable processes)
  // ---------------------------------------------------------------------------
  const processes: Process[] = [
    {
      id: uid("prc", 1),
      name: "Customer Support",
      code: "CS",
      description: "Omnichannel ticket, chat, email, and voice support for D2C orders.",
      default_calendar_mode: "365_days",
      default_min_staffing: 1,
      is_system: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("prc", 2),
      name: "Abandoned Cart Conversion",
      code: "ACC",
      description: "Proactive outreach to recover high-intent abandoned checkouts.",
      default_calendar_mode: "daily_excl_holidays",
      default_min_staffing: 1,
      is_system: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("prc", 3),
      name: "Retention",
      code: "RET",
      description: "Post-purchase engagement, loyalty win-back, and subscription renewals.",
      default_calendar_mode: "excl_sunday_holidays",
      default_min_staffing: 1,
      is_system: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("prc", 4),
      name: "Non-Delivery Report",
      code: "NDR",
      description: "Courier exception handling, address verification, and RTO reduction.",
      default_calendar_mode: "daily_excl_holidays",
      default_min_staffing: 1,
      is_system: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
  ];

  const [CS, ACC, RET, NDR] = processes;

  // ---------------------------------------------------------------------------
  // 2. Pods (4 operational pods)
  // ---------------------------------------------------------------------------
  const pods: Pod[] = [
    {
      id: uid("pod", 1),
      name: "Pod Alpha",
      code: "ALPHA",
      description: "Wellness, Skincare & Personal Care D2C portfolio.",
      lead_employee_id: uid("emp", 1),
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("pod", 2),
      name: "Pod Beta",
      code: "BETA",
      description: "Fashion, Apparel & Footwear D2C portfolio.",
      lead_employee_id: uid("emp", 9),
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("pod", 3),
      name: "Pod Gamma",
      code: "GAMMA",
      description: "Home, Appliances & Consumer Audio D2C portfolio.",
      lead_employee_id: uid("emp", 17),
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("pod", 4),
      name: "Pod Delta",
      code: "DELTA",
      description: "Food, Beverage, Coffee & Specialty D2C portfolio.",
      lead_employee_id: uid("emp", 25),
      is_active: true,
      created_at: now,
      updated_at: now,
    },
  ];

  const [POD_A, POD_B, POD_C, POD_D] = pods;

  // ---------------------------------------------------------------------------
  // 3. Employees (32 realistic employees across 4 pods, varied weekly offs)
  // ---------------------------------------------------------------------------
  const empSeed: Array<{
    n: number;
    name: string;
    email: string;
    phone: string;
    pod: Pod;
    leadNum: number | null;
    role: Employee["role"];
    off: number;
    secOff: number | null;
    slot: Employee["shift_slot"];
    join: string;
    maxBrands?: number;
    compOff?: number;
    notes?: string;
  }> = [
    // Pod Alpha (1..8)
    { n: 1, name: "Ananya Sharma", email: "ananya.sharma@datastraw.demo", phone: "+91-98201-10001", pod: POD_A, leadNum: null, role: "pod_lead", off: 0, secOff: null, slot: "general", join: "2024-03-11", maxBrands: 4, notes: "Pod Alpha Lead; backup certified across CS & RET." },
    { n: 2, name: "Aarav Mehta", email: "aarav.mehta@datastraw.demo", phone: "+91-98201-10002", pod: POD_A, leadNum: 1, role: "employee", off: 2, secOff: null, slot: "morning", join: "2024-07-01", notes: "Dedicated specialist for Solis Skincare (all processes)." },
    { n: 3, name: "Diya Kulkarni", email: "diya.kulkarni@datastraw.demo", phone: "+91-98201-10003", pod: POD_A, leadNum: 1, role: "employee", off: 0, secOff: null, slot: "general", join: "2024-08-19", notes: "Dedicated specialist for Velvet Hair Co." },
    { n: 4, name: "Kabir Joshi", email: "kabir.joshi@datastraw.demo", phone: "+91-98201-10004", pod: POD_A, leadNum: 1, role: "employee", off: 3, secOff: null, slot: "afternoon", join: "2024-09-02", compOff: 2, notes: "Dedicated specialist for Mindful Herbs." },
    { n: 5, name: "Sneha Patel", email: "sneha.patel@datastraw.demo", phone: "+91-98201-10005", pod: POD_A, leadNum: 1, role: "employee", off: 1, secOff: null, slot: "morning", join: "2024-05-15", notes: "Aura Botanics CS lead." },
    { n: 6, name: "Arjun Rao", email: "arjun.rao@datastraw.demo", phone: "+91-98201-10006", pod: POD_A, leadNum: 1, role: "employee", off: 4, secOff: null, slot: "afternoon", join: "2024-06-10", notes: "Aura Botanics CS & NDR overlap." },
    { n: 7, name: "Meera Iyer", email: "meera.iyer@datastraw.demo", phone: "+91-98201-10007", pod: POD_A, leadNum: 1, role: "employee", off: 0, secOff: null, slot: "general", join: "2025-01-06", notes: "Aura Botanics ACC & Retention." },
    { n: 8, name: "Siddharth Bose", email: "siddharth.bose@datastraw.demo", phone: "+91-98201-10008", pod: POD_A, leadNum: 1, role: "employee", off: 5, secOff: null, slot: "general", join: "2025-02-17", maxBrands: 4, compOff: 1, notes: "Pod Alpha float backup (CS, ACC, NDR)." },

    // Pod Beta (9..16)
    { n: 9, name: "Rohan Verma", email: "rohan.verma@datastraw.demo", phone: "+91-98201-10009", pod: POD_B, leadNum: null, role: "pod_lead", off: 0, secOff: null, slot: "general", join: "2024-02-05", maxBrands: 4, notes: "Pod Beta Lead; Fashion ops escalation point." },
    { n: 10, name: "Ishita Gupta", email: "ishita.gupta@datastraw.demo", phone: "+91-98201-10010", pod: POD_B, leadNum: 9, role: "employee", off: 2, secOff: null, slot: "general", join: "2024-07-15", notes: "Dedicated specialist for KnitCraft Studio." },
    { n: 11, name: "Dev Malhotra", email: "dev.malhotra@datastraw.demo", phone: "+91-98201-10011", pod: POD_B, leadNum: 9, role: "employee", off: 0, secOff: null, slot: "general", join: "2024-10-01", notes: "Dedicated specialist for Stride Footwear." },
    { n: 12, name: "Tanvi Deshmukh", email: "tanvi.deshmukh@datastraw.demo", phone: "+91-98201-10012", pod: POD_B, leadNum: 9, role: "employee", off: 3, secOff: null, slot: "afternoon", join: "2024-11-11", compOff: 1, notes: "Dedicated specialist for Drape Ethnic (365 CS)." },
    { n: 13, name: "Karan Chopra", email: "karan.chopra@datastraw.demo", phone: "+91-98201-10013", pod: POD_B, leadNum: 9, role: "employee", off: 1, secOff: null, slot: "morning", join: "2024-04-22", notes: "Urban Loom CS primary." },
    { n: 14, name: "Neha Saxena", email: "neha.saxena@datastraw.demo", phone: "+91-98201-10014", pod: POD_B, leadNum: 9, role: "employee", off: 4, secOff: null, slot: "afternoon", join: "2024-08-05", notes: "Urban Loom CS & ACC specialist." },
    { n: 15, name: "Aditya Menon", email: "aditya.menon@datastraw.demo", phone: "+91-98201-10015", pod: POD_B, leadNum: 9, role: "employee", off: 6, secOff: null, slot: "general", join: "2025-01-20", notes: "Urban Loom NDR & Retention specialist." },
    { n: 16, name: "Riya Banerjee", email: "riya.banerjee@datastraw.demo", phone: "+91-98201-10016", pod: POD_B, leadNum: 9, role: "employee", off: 5, secOff: null, slot: "general", join: "2025-03-03", maxBrands: 4, notes: "Pod Beta float backup (CS, ACC, NDR)." },

    // Pod Gamma (17..24)
    { n: 17, name: "Priya Nair", email: "priya.nair@datastraw.demo", phone: "+91-98201-10017", pod: POD_C, leadNum: null, role: "pod_lead", off: 0, secOff: null, slot: "general", join: "2024-01-15", maxBrands: 4, notes: "Pod Gamma Lead; hardware & warranty escalation." },
    { n: 18, name: "Nikhil Reddy", email: "nikhil.reddy@datastraw.demo", phone: "+91-98201-10018", pod: POD_C, leadNum: 17, role: "employee", off: 2, secOff: null, slot: "general", join: "2024-06-03", notes: "Dedicated specialist for BrewMate Appliances." },
    { n: 19, name: "Pooja Krishnan", email: "pooja.krishnan@datastraw.demo", phone: "+91-98201-10019", pod: POD_C, leadNum: 17, role: "employee", off: 0, secOff: null, slot: "general", join: "2024-09-16", notes: "Dedicated specialist for Luma Lighting." },
    { n: 20, name: "Harshvardhan Jain", email: "harsh.jain@datastraw.demo", phone: "+91-98201-10020", pod: POD_C, leadNum: 17, role: "employee", off: 0, secOff: null, slot: "general", join: "2024-10-21", notes: "Dedicated specialist for GreenDesk Ergonomics." },
    { n: 21, name: "Aishwarya Kapoor", email: "aishwarya.kapoor@datastraw.demo", phone: "+91-98201-10021", pod: POD_C, leadNum: 17, role: "employee", off: 1, secOff: null, slot: "morning", join: "2024-05-06", notes: "VoltCraft Audio CS + NDR." },
    { n: 22, name: "Varun Pillai", email: "varun.pillai@datastraw.demo", phone: "+91-98201-10022", pod: POD_C, leadNum: 17, role: "employee", off: 4, secOff: null, slot: "afternoon", join: "2024-07-29", compOff: 2, notes: "VoltCraft Audio CS + NDR." },
    { n: 23, name: "Sanya Mishra", email: "sanya.mishra@datastraw.demo", phone: "+91-98201-10023", pod: POD_C, leadNum: 17, role: "employee", off: 3, secOff: null, slot: "general", join: "2025-02-03", maxBrands: 4, notes: "Pod Gamma float backup (CS, RET)." },
    { n: 24, name: "Manav Agarwal", email: "manav.agarwal@datastraw.demo", phone: "+91-98201-10024", pod: POD_C, leadNum: 17, role: "employee", off: 6, secOff: null, slot: "evening", join: "2025-03-17", maxBrands: 4, notes: "Cross-pod evening CS & NDR backup." },

    // Pod Delta (25..32)
    { n: 25, name: "Vikram Singh", email: "vikram.singh@datastraw.demo", phone: "+91-98201-10025", pod: POD_D, leadNum: null, role: "pod_lead", off: 0, secOff: null, slot: "general", join: "2024-02-19", maxBrands: 4, notes: "Pod Delta Lead; FMCG & perishable SLA owner." },
    { n: 26, name: "Kavya Bhat", email: "kavya.bhat@datastraw.demo", phone: "+91-98201-10026", pod: POD_D, leadNum: 25, role: "employee", off: 2, secOff: null, slot: "morning", join: "2024-08-12", notes: "Dedicated specialist for Roastery Nine." },
    { n: 27, name: "Pranav Tiwari", email: "pranav.tiwari@datastraw.demo", phone: "+91-98201-10027", pod: POD_D, leadNum: 25, role: "employee", off: 3, secOff: null, slot: "general", join: "2024-11-04", notes: "Dedicated specialist for Kora Organics Food." },
    { n: 28, name: "Shruti Chawla", email: "shruti.chawla@datastraw.demo", phone: "+91-98201-10028", pod: POD_D, leadNum: 25, role: "employee", off: 0, secOff: null, slot: "general", join: "2025-01-13", notes: "Dedicated specialist for NutriTrail Snacks." },
    { n: 29, name: "Gaurav Pandey", email: "gaurav.pandey@datastraw.demo", phone: "+91-98201-10029", pod: POD_D, leadNum: 25, role: "employee", off: 1, secOff: null, slot: "morning", join: "2024-09-23", maxBrands: 4, notes: "Shared ACC & RET specialist across Delta & Alpha." },
    { n: 30, name: "Nandini Das", email: "nandini.das@datastraw.demo", phone: "+91-98201-10030", pod: POD_D, leadNum: 25, role: "employee", off: 4, secOff: null, slot: "afternoon", join: "2025-02-24", maxBrands: 4, compOff: 1, notes: "Shared NDR & CS float for Delta & Beta." },
    { n: 31, name: "Tushar Sinha", email: "tushar.sinha@datastraw.demo", phone: "+91-98201-10031", pod: POD_D, leadNum: 25, role: "employee", off: 5, secOff: null, slot: "general", join: "2025-04-07", maxBrands: 4, notes: "Cross-brand backup (CS, ACC, NDR, RET)." },
    { n: 32, name: "Zoya Khan", email: "zoya.khan@datastraw.demo", phone: "+91-98201-10032", pod: POD_D, leadNum: 25, role: "employee", off: 6, secOff: null, slot: "evening", join: "2025-05-05", maxBrands: 4, notes: "Weekend & holiday coverage specialist." },
  ];

  const employees: Employee[] = empSeed.map((e) => ({
    id: uid("emp", e.n),
    employee_code: `EMP-${String(e.n).padStart(3, "0")}`,
    full_name: e.name,
    email: e.email,
    phone: e.phone,
    pod_id: e.pod.id,
    pod_lead_id: e.leadNum ? uid("emp", e.leadNum) : null,
    role: e.role,
    status: "active",
    joining_date: e.join,
    preferred_weekly_off_day: e.off,
    secondary_weekly_off_day: e.secOff,
    max_brands: e.maxBrands ?? 3,
    max_hours_per_day: 8,
    shift_slot: e.slot,
    leave_balance: 16,
    comp_off_balance: e.compOff ?? 0,
    notes: e.notes ?? null,
    created_at: now,
    updated_at: now,
  }));

  // ---------------------------------------------------------------------------
  // 4. Brands (15 brands: 12 single-resource [80%] + 3 multi-resource [20%])
  // ---------------------------------------------------------------------------
  const brandSeed: Array<{
    n: number;
    name: string;
    code: string;
    category: string;
    model: Brand["staffing_model"];
    cal: Brand["default_calendar_mode"];
    min: number;
    pod: Pod;
    desc: string;
  }> = [
    // Pod Alpha
    { n: 1, name: "Solis Skincare", code: "SOL", category: "Skincare", model: "single_resource", cal: "365_days", min: 1, pod: POD_A, desc: "High-growth clean skincare brand with 365-day CS SLA." },
    { n: 2, name: "Velvet Hair Co", code: "VLV", category: "Haircare", model: "single_resource", cal: "excl_sunday_holidays", min: 1, pod: POD_A, desc: "Salon-grade haircare D2C store operating Mon–Sat." },
    { n: 3, name: "Mindful Herbs", code: "MND", category: "Wellness", model: "single_resource", cal: "daily_excl_holidays", min: 1, pod: POD_A, desc: "Ayurvedic supplements brand operating daily except holidays." },
    { n: 4, name: "Aura Botanics", code: "AUR", category: "Beauty", model: "multi_resource", cal: "365_days", min: 2, pod: POD_A, desc: "Flagship wellness brand requiring 2-person CS coverage." },
    // Pod Beta
    { n: 5, name: "KnitCraft Studio", code: "KNT", category: "Apparel", model: "single_resource", cal: "daily_excl_holidays", min: 1, pod: POD_B, desc: "Contemporary knitwear brand with daily order tracking." },
    { n: 6, name: "Stride Footwear", code: "STR", category: "Footwear", model: "single_resource", cal: "excl_sunday_holidays", min: 1, pod: POD_B, desc: "Comfort running shoes brand operating Mon–Sat." },
    { n: 7, name: "Drape Ethnic", code: "DRP", category: "Ethnicwear", model: "single_resource", cal: "365_days", min: 1, pod: POD_B, desc: "Festive ethnicwear D2C brand with 365-day support." },
    { n: 8, name: "Urban Loom", code: "URB", category: "Fashion", model: "multi_resource", cal: "365_days", min: 2, pod: POD_B, desc: "Flagship apparel brand with 3 specialists & process overlap." },
    // Pod Gamma
    { n: 9, name: "BrewMate Appliances", code: "BRW", category: "Kitchen", model: "single_resource", cal: "daily_excl_holidays", min: 1, pod: POD_C, desc: "Smart espresso and kitchen appliances." },
    { n: 10, name: "Luma Lighting", code: "LMP", category: "Home Decor", model: "single_resource", cal: "excl_sunday_holidays", min: 1, pod: POD_C, desc: "Architectural LED fixtures and home lighting." },
    { n: 11, name: "GreenDesk Ergonomics", code: "GRN", category: "Workspace", model: "single_resource", cal: "excl_sunday_holidays", min: 1, pod: POD_C, desc: "Standing desks and ergonomic office seating." },
    { n: 12, name: "VoltCraft Audio", code: "VLT", category: "Electronics", model: "multi_resource", cal: "365_days", min: 1, pod: POD_C, desc: "Flagship audio brand with 2 cross-trained specialists." },
    // Pod Delta
    { n: 13, name: "Roastery Nine", code: "RTH", category: "Coffee", model: "single_resource", cal: "365_days", min: 1, pod: POD_D, desc: "Specialty roasted coffee subscription brand." },
    { n: 14, name: "Kora Organics Food", code: "KRA", category: "Organic Food", model: "single_resource", cal: "daily_excl_holidays", min: 1, pod: POD_D, desc: "Farm-to-door organic pantry staples." },
    { n: 15, name: "NutriTrail Snacks", code: "NTR", category: "Healthy Snacks", model: "single_resource", cal: "excl_sunday_holidays", min: 1, pod: POD_D, desc: "Protein bars and trail mixes operating Mon–Sat." },
  ];

  const brands: Brand[] = brandSeed.map((b) => ({
    id: uid("brd", b.n),
    name: b.name,
    code: b.code,
    category: b.category,
    staffing_model: b.model,
    default_calendar_mode: b.cal,
    min_daily_staffing: b.min,
    pod_id: b.pod.id,
    is_active: true,
    description: b.desc,
    created_at: now,
    updated_at: now,
  }));

  // ---------------------------------------------------------------------------
  // 5. Operating Rules (Brand + Process specific calendars & min staffing)
  // ---------------------------------------------------------------------------
  const operating_rules: OperatingRule[] = [];
  let rulSeq = 1;
  const addRule = (
    brandNum: number,
    proc: Process,
    mode: OperatingRule["calendar_mode"],
    min: number,
    sunMin: number | null = null,
    holMin: number | null = null,
    notes?: string
  ) => {
    operating_rules.push({
      id: uid("rul", rulSeq++),
      brand_id: uid("brd", brandNum),
      process_id: proc.id,
      calendar_mode: mode,
      min_staffing: min,
      sunday_min_staffing: sunMin,
      holiday_min_staffing: holMin,
      day_overrides: null,
      notes: notes ?? null,
      is_active: true,
      created_at: now,
      updated_at: now,
    });
  };

  // Single-resource brands: distinct CS/ACC/NDR/RET rules demonstrating client-specific calendars
  addRule(1, CS, "365_days", 1, 1, 1, "Solis CS runs 365 days/year.");
  addRule(1, ACC, "daily_excl_holidays", 1, 1, 0, "Solis ACC runs daily excluding public holidays.");
  addRule(1, NDR, "daily_excl_holidays", 1, 1, 0);

  addRule(2, CS, "excl_sunday_holidays", 1, 0, 0);
  addRule(2, RET, "excl_sunday_holidays", 1, 0, 0);

  addRule(3, CS, "daily_excl_holidays", 1, 1, 0);
  addRule(3, ACC, "excl_sunday_holidays", 1, 0, 0);

  // Aura Botanics (multi_resource, 3 employees, CS requires min 2!)
  addRule(4, CS, "365_days", 2, 1, 1, "Peak 2-person CS coverage Mon–Sat, min 1 on Sunday/holidays.");
  addRule(4, ACC, "daily_excl_holidays", 1, 1, 0);
  addRule(4, RET, "excl_sunday_holidays", 1, 0, 0);
  addRule(4, NDR, "daily_excl_holidays", 1, 1, 0);

  addRule(5, CS, "daily_excl_holidays", 1, 1, 0);
  addRule(5, NDR, "daily_excl_holidays", 1, 1, 0);

  addRule(6, CS, "excl_sunday_holidays", 1, 0, 0);
  addRule(6, ACC, "excl_sunday_holidays", 1, 0, 0);

  addRule(7, CS, "365_days", 1, 1, 1);
  addRule(7, RET, "excl_sunday_holidays", 1, 0, 0);

  // Urban Loom (multi_resource, 3 employees)
  addRule(8, CS, "365_days", 2, 1, 1, "Urban Loom CS requires 2 agents Mon–Sat.");
  addRule(8, ACC, "daily_excl_holidays", 1, 1, 0);
  addRule(8, NDR, "daily_excl_holidays", 1, 1, 0);
  addRule(8, RET, "excl_sunday_holidays", 1, 0, 0);

  addRule(9, CS, "daily_excl_holidays", 1, 1, 0);
  addRule(9, NDR, "excl_sunday_holidays", 1, 0, 0);

  addRule(10, CS, "excl_sunday_holidays", 1, 0, 0);
  addRule(10, RET, "excl_sunday_holidays", 1, 0, 0);

  addRule(11, CS, "excl_sunday_holidays", 1, 0, 0);
  addRule(11, ACC, "excl_sunday_holidays", 1, 0, 0);

  // VoltCraft Audio (multi_resource, 2 employees sharing CS & NDR)
  addRule(12, CS, "365_days", 1, 1, 1);
  addRule(12, NDR, "daily_excl_holidays", 1, 1, 0);

  addRule(13, CS, "365_days", 1, 1, 1);
  addRule(13, RET, "excl_sunday_holidays", 1, 0, 0);

  addRule(14, CS, "daily_excl_holidays", 1, 1, 0);
  addRule(14, ACC, "daily_excl_holidays", 1, 1, 0);

  addRule(15, CS, "excl_sunday_holidays", 1, 0, 0);
  addRule(15, NDR, "excl_sunday_holidays", 1, 0, 0);

  // ---------------------------------------------------------------------------
  // 6. Employee Assignments (many-to-many Employee <-> Brand <-> Process)
  // ---------------------------------------------------------------------------
  const employee_assignments: EmployeeAssignment[] = [];
  let asgSeq = 1;
  const assign = (
    empNum: number,
    brandNum: number,
    proc: Process,
    isPrimary = true,
    pct = 100,
    slot: EmployeeAssignment["shift_slot"] = "general"
  ) => {
    employee_assignments.push({
      id: uid("asg", asgSeq++),
      employee_id: uid("emp", empNum),
      brand_id: uid("brd", brandNum),
      process_id: proc.id,
      is_primary: isPrimary,
      allocation_pct: pct,
      shift_slot: slot,
      start_date: "2026-01-01",
      end_date: null,
      status: "active",
      created_at: now,
      updated_at: now,
    });
  };

  // Single-resource brands: 1 dedicated employee handles all processes for that brand
  assign(2, 1, CS, true, 50, "morning");
  assign(2, 1, ACC, true, 25, "morning");
  assign(2, 1, NDR, true, 25, "morning");

  assign(3, 2, CS, true, 60, "general");
  assign(3, 2, RET, true, 40, "general");

  assign(4, 3, CS, true, 60, "afternoon");
  assign(4, 3, ACC, true, 40, "afternoon");

  // Multi-resource: Aura Botanics (Brand 4) — 3 employees + Pod Alpha float backup
  assign(5, 4, CS, true, 100, "morning");
  assign(6, 4, CS, true, 60, "afternoon");
  assign(6, 4, NDR, true, 40, "afternoon");
  assign(7, 4, ACC, true, 50, "general");
  assign(7, 4, RET, true, 50, "general");
  assign(8, 4, CS, false, 50, "general"); // backup coverage for Aura CS
  assign(8, 1, CS, false, 50, "general"); // backup for Solis CS

  // Pod Beta single-resource
  assign(10, 5, CS, true, 60, "general");
  assign(10, 5, NDR, true, 40, "general");

  assign(11, 6, CS, true, 60, "general");
  assign(11, 6, ACC, true, 40, "general");

  assign(12, 7, CS, true, 70, "afternoon");
  assign(12, 7, RET, true, 30, "afternoon");

  // Multi-resource: Urban Loom (Brand 8) — 3 employees + float backup
  assign(13, 8, CS, true, 100, "morning");
  assign(14, 8, CS, true, 60, "afternoon");
  assign(14, 8, ACC, true, 40, "afternoon");
  assign(15, 8, NDR, true, 60, "general");
  assign(15, 8, RET, true, 40, "general");
  assign(16, 8, CS, false, 50, "general");
  assign(16, 5, CS, false, 50, "general");

  // Pod Gamma single-resource
  assign(18, 9, CS, true, 60, "general");
  assign(18, 9, NDR, true, 40, "general");

  assign(19, 10, CS, true, 60, "general");
  assign(19, 10, RET, true, 40, "general");

  assign(20, 11, CS, true, 60, "general");
  assign(20, 11, ACC, true, 40, "general");

  // Multi-resource: VoltCraft Audio (Brand 12) — 2 overlapping specialists
  assign(21, 12, CS, true, 60, "morning");
  assign(21, 12, NDR, true, 40, "morning");
  assign(22, 12, CS, true, 60, "afternoon");
  assign(22, 12, NDR, true, 40, "afternoon");

  // Pod Delta single-resource
  assign(26, 13, CS, true, 70, "morning");
  assign(26, 13, RET, true, 30, "morning");

  assign(27, 14, CS, true, 60, "general");
  assign(27, 14, ACC, true, 40, "general");

  assign(28, 15, CS, true, 60, "general");
  assign(28, 15, NDR, true, 40, "general");

  // Cross-trained float specialists (demonstrating multi-brand & multi-process sharing)
  assign(23, 9, CS, false, 50, "general");
  assign(23, 12, CS, false, 50, "general");
  assign(24, 12, NDR, false, 50, "evening");
  assign(24, 7, CS, false, 50, "evening");
  assign(29, 14, ACC, false, 50, "morning");
  assign(29, 3, ACC, false, 50, "morning");
  assign(30, 13, CS, false, 50, "afternoon");
  assign(30, 8, NDR, false, 50, "afternoon");
  assign(31, 1, ACC, false, 35, "general");
  assign(31, 13, CS, false, 35, "general");
  assign(31, 4, NDR, false, 30, "general");
  assign(32, 4, CS, false, 50, "evening");
  assign(32, 8, CS, false, 50, "evening");

  // Note: Pod Leads are kept agile without mandatory single-brand locks, ready as escalations/backups.
  assign(1, 1, CS, false, 20, "general");
  assign(9, 8, CS, false, 20, "general");
  assign(17, 12, CS, false, 20, "general");
  assign(25, 13, CS, false, 20, "general");

  // ---------------------------------------------------------------------------
  // 7. Public Holidays (2026 & 2027)
  // ---------------------------------------------------------------------------
  const public_holidays: PublicHoliday[] = [
    { id: uid("hol", 1), name: "Republic Day", holiday_date: "2026-01-26", is_national: true, brand_ids: [], description: "National public holiday across all non-365 processes.", created_at: now, updated_at: now },
    { id: uid("hol", 2), name: "Holi", holiday_date: "2026-03-04", is_national: true, brand_ids: [], description: "Festival of Colors.", created_at: now, updated_at: now },
    { id: uid("hol", 3), name: "Independence Day", holiday_date: "2026-08-15", is_national: true, brand_ids: [], description: "National Independence Day.", created_at: now, updated_at: now },
    { id: uid("hol", 4), name: "Gandhi Jayanti", holiday_date: "2026-10-02", is_national: true, brand_ids: [], description: "National holiday.", created_at: now, updated_at: now },
    { id: uid("hol", 5), name: "Diwali", holiday_date: "2026-11-08", is_national: true, brand_ids: [], description: "Major festival holiday; 365-day CS runs skeleton crew.", created_at: now, updated_at: now },
    { id: uid("hol", 6), name: "Christmas Day", holiday_date: "2026-12-25", is_national: true, brand_ids: [], description: "Observed across daily_excl_holidays and Mon–Sat calendars.", created_at: now, updated_at: now },
    { id: uid("hol", 7), name: "Year-End Inventory Pause", holiday_date: "2026-12-30", is_national: false, brand_ids: [uid("brd", 9), uid("brd", 10), uid("brd", 11)], description: "Brand-specific pause for Pod Gamma non-365 brands.", created_at: now, updated_at: now },
    { id: uid("hol", 8), name: "New Year's Day", holiday_date: "2027-01-01", is_national: true, brand_ids: [], description: "New Year holiday.", created_at: now, updated_at: now },
    { id: uid("hol", 9), name: "Republic Day", holiday_date: "2027-01-26", is_national: true, brand_ids: [], description: "National public holiday.", created_at: now, updated_at: now },
  ];

  // ---------------------------------------------------------------------------
  // 8. Sample Leaves & Comp-Offs (Dec 2026)
  // ---------------------------------------------------------------------------
  const leaves: LeaveRequest[] = [
    {
      id: uid("lve", 1),
      employee_id: uid("emp", 5), // Sneha Patel (Aura Botanics CS primary)
      leave_type: "planned",
      start_date: "2026-12-10",
      end_date: "2026-12-11",
      total_days: 2,
      reason: "Family wedding travel.",
      status: "approved",
      reviewed_by: uid("prf", 2),
      reviewed_at: "2026-12-02T11:00:00.000Z",
      review_notes: "Approved — verify Aura CS 2-agent coverage.",
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-02T11:00:00.000Z",
    },
    {
      id: uid("lve", 2),
      employee_id: uid("emp", 2), // Aarav Mehta (Solis Skincare dedicated single-resource!)
      leave_type: "sick",
      start_date: "2026-12-16",
      end_date: "2026-12-17",
      total_days: 2,
      reason: "Medical checkup and recovery.",
      status: "approved",
      reviewed_by: uid("prf", 2),
      reviewed_at: "2026-12-03T14:30:00.000Z",
      review_notes: "Approved — assign backup for Solis Skincare.",
      created_at: "2026-12-03T09:15:00.000Z",
      updated_at: "2026-12-03T14:30:00.000Z",
    },
    {
      id: uid("lve", 3),
      employee_id: uid("emp", 13), // Karan Chopra (Urban Loom CS)
      leave_type: "casual",
      start_date: "2026-12-21",
      end_date: "2026-12-22",
      total_days: 2,
      reason: "Personal errands.",
      status: "pending",
      reviewed_by: null,
      reviewed_at: null,
      review_notes: null,
      created_at: "2026-12-04T08:00:00.000Z",
      updated_at: "2026-12-04T08:00:00.000Z",
    },
    {
      id: uid("lve", 4),
      employee_id: uid("emp", 4), // Kabir Joshi (comp-off)
      leave_type: "comp_off",
      start_date: "2026-12-18",
      end_date: "2026-12-18",
      total_days: 1,
      reason: "Comp-off for Diwali 365-day coverage shift.",
      status: "approved",
      reviewed_by: uid("prf", 2),
      reviewed_at: "2026-12-04T12:00:00.000Z",
      review_notes: "Verified comp-off balance.",
      created_at: "2026-12-04T09:30:00.000Z",
      updated_at: "2026-12-04T12:00:00.000Z",
    },
    {
      id: uid("lve", 5),
      employee_id: uid("emp", 19), // Pooja Krishnan (Luma Lighting dedicated)
      leave_type: "planned",
      start_date: "2026-12-28",
      end_date: "2026-12-29",
      total_days: 2,
      reason: "Year-end family trip.",
      status: "pending",
      reviewed_by: null,
      reviewed_at: null,
      review_notes: null,
      created_at: "2026-12-05T10:00:00.000Z",
      updated_at: "2026-12-05T10:00:00.000Z",
    },
    {
      id: uid("lve", 6),
      employee_id: uid("emp", 22), // Varun Pillai (VoltCraft Audio)
      leave_type: "comp_off",
      start_date: "2026-12-14",
      end_date: "2026-12-14",
      total_days: 1,
      reason: "Comp-off for holiday CS coverage.",
      status: "pending",
      reviewed_by: null,
      reviewed_at: null,
      review_notes: null,
      created_at: "2026-12-05T14:20:00.000Z",
      updated_at: "2026-12-05T14:20:00.000Z",
    },
  ];

  // ---------------------------------------------------------------------------
  // 9. Employee Availability Exceptions
  // ---------------------------------------------------------------------------
  const employee_availability: EmployeeAvailability[] = [
    {
      id: uid("avl", 1),
      employee_id: uid("emp", 11), // Dev Malhotra (Stride Footwear dedicated)
      date: "2026-12-15",
      is_available: false,
      reason: "Scheduled university exam.",
      available_from: null,
      available_to: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("avl", 2),
      employee_id: uid("emp", 26), // Kavya Bhat (Roastery Nine dedicated)
      date: "2026-12-22",
      is_available: false,
      reason: "Internet maintenance & relocation.",
      available_from: null,
      available_to: null,
      created_at: now,
      updated_at: now,
    },
  ];

  // ---------------------------------------------------------------------------
  // 10. Profiles & Local Auth Credentials (4 distinct RBAC roles)
  // ---------------------------------------------------------------------------
  const profiles: Profile[] = [
    {
      id: uid("prf", 1),
      email: "admin@datastraw.demo",
      full_name: "Arin Sharma (Admin)",
      role: "admin",
      employee_id: null,
      avatar_url: null,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("prf", 2),
      email: "ops@datastraw.demo",
      full_name: "Nisha Verma (Ops Manager)",
      role: "operations_manager",
      employee_id: null,
      avatar_url: null,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("prf", 3),
      email: "ananya.sharma@datastraw.demo",
      full_name: "Ananya Sharma",
      role: "pod_lead",
      employee_id: uid("emp", 1),
      avatar_url: null,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: uid("prf", 4),
      email: "aarav.mehta@datastraw.demo",
      full_name: "Aarav Mehta",
      role: "employee",
      employee_id: uid("emp", 2),
      avatar_url: null,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
  ];

  const credentials: LocalUserCredential[] = [
    { profile_id: uid("prf", 1), email: "admin@datastraw.demo", password_hash: hashPassword("Admin@123") },
    { profile_id: uid("prf", 2), email: "ops@datastraw.demo", password_hash: hashPassword("Ops@123") },
    { profile_id: uid("prf", 3), email: "ananya.sharma@datastraw.demo", password_hash: hashPassword("Lead@123") },
    { profile_id: uid("prf", 4), email: "aarav.mehta@datastraw.demo", password_hash: hashPassword("Emp@123") },
  ];

  const activity_logs: ActivityLog[] = [
    {
      id: uid("log", 1),
      actor_id: uid("prf", 1),
      actor_name: "System Bootstrap",
      action: "SEED_INITIALIZED",
      entity_type: "system",
      entity_id: null,
      details: {
        employees: employees.length,
        brands: brands.length,
        single_resource_brands: brands.filter((b) => b.staffing_model === "single_resource").length,
        multi_resource_brands: brands.filter((b) => b.staffing_model === "multi_resource").length,
        pods: pods.length,
        processes: processes.length,
      },
      created_at: "2026-12-01T09:00:00.000Z",
    },
    {
      id: uid("log", 2),
      actor_id: uid("prf", 2),
      actor_name: "Nisha Verma (Ops Manager)",
      action: "LEAVE_APPROVED",
      entity_type: "leave",
      entity_id: uid("lve", 1),
      details: { employee: "Sneha Patel", dates: "2026-12-10 to 2026-12-11" },
      created_at: "2026-12-02T11:00:00.000Z",
    },
    {
      id: uid("log", 3),
      actor_id: uid("prf", 2),
      actor_name: "Nisha Verma (Ops Manager)",
      action: "LEAVE_APPROVED",
      entity_type: "leave",
      entity_id: uid("lve", 2),
      details: { employee: "Aarav Mehta", dates: "2026-12-16 to 2026-12-17", note: "Single-resource brand Solis Skincare impacted" },
      created_at: "2026-12-03T14:30:00.000Z",
    },
  ];

  return {
    profiles,
    credentials,
    pods,
    employees,
    brands,
    processes,
    employee_assignments,
    operating_rules,
    employee_availability,
    leaves,
    public_holidays,
    roster: [],
    roster_assignments: [],
    scheduling_conflicts: [],
    roster_approvals: [],
    activity_logs,
  };
}
