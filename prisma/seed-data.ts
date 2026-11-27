import { DayOfWeek } from "@prisma/client";

export const seedEmployees = [
  { id: "emp_nc_1", employeeCode: "PW-001", firstName: "Avery", lastName: "Reed", email: "avery.reed@podwise.demo", title: "Operations Specialist" },
  { id: "emp_om_1", employeeCode: "PW-002", firstName: "Jordan", lastName: "Lee", email: "jordan.lee@podwise.demo", title: "Support Analyst" },
  { id: "emp_om_2", employeeCode: "PW-003", firstName: "Maya", lastName: "Patel", email: "maya.patel@podwise.demo", title: "Support Analyst" },
  { id: "emp_om_3", employeeCode: "PW-004", firstName: "Sam", lastName: "Nguyen", email: "sam.nguyen@podwise.demo", title: "Support Analyst" },
  { id: "emp_pf_1", employeeCode: "PW-005", firstName: "Riley", lastName: "Chen", email: "riley.chen@podwise.demo", title: "Community Lead" },
  { id: "emp_pf_2", employeeCode: "PW-006", firstName: "Casey", lastName: "Morgan", email: "casey.morgan@podwise.demo", title: "Content Moderator" },
  { id: "emp_pf_3", employeeCode: "PW-007", firstName: "Taylor", lastName: "Brooks", email: "taylor.brooks@podwise.demo", title: "Content Moderator" },
  { id: "emp_008", employeeCode: "PW-008", firstName: "Alex", lastName: "Kim", email: "alex.kim@podwise.demo", title: "Pod Lead" },
  { id: "emp_009", employeeCode: "PW-009", firstName: "Jamie", lastName: "Rivera", email: "jamie.rivera@podwise.demo", title: "Operations Analyst" },
  { id: "emp_010", employeeCode: "PW-010", firstName: "Morgan", lastName: "Singh", email: "morgan.singh@podwise.demo", title: "Operations Analyst" },
  { id: "emp_011", employeeCode: "PW-011", firstName: "Drew", lastName: "Ali", email: "drew.ali@podwise.demo", title: "Customer Specialist" },
  { id: "emp_012", employeeCode: "PW-012", firstName: "Quinn", lastName: "Shah", email: "quinn.shah@podwise.demo", title: "Customer Specialist" },
  { id: "emp_013", employeeCode: "PW-013", firstName: "Harper", lastName: "Das", email: "harper.das@podwise.demo", title: "Quality Analyst" },
  { id: "emp_014", employeeCode: "PW-014", firstName: "Robin", lastName: "Iyer", email: "robin.iyer@podwise.demo", title: "Quality Analyst" },
  { id: "emp_015", employeeCode: "PW-015", firstName: "Skyler", lastName: "Mehta", email: "skyler.mehta@podwise.demo", title: "Technical Support" },
  { id: "emp_016", employeeCode: "PW-016", firstName: "Parker", lastName: "Gupta", email: "parker.gupta@podwise.demo", title: "Technical Support" },
  { id: "emp_017", employeeCode: "PW-017", firstName: "Ari", lastName: "Nair", email: "ari.nair@podwise.demo", title: "Technical Support" },
  { id: "emp_018", employeeCode: "PW-018", firstName: "Noor", lastName: "Khan", email: "noor.khan@podwise.demo", title: "Operations Analyst" },
  { id: "emp_019", employeeCode: "PW-019", firstName: "Dev", lastName: "Rao", email: "dev.rao@podwise.demo", title: "Operations Analyst" },
  { id: "emp_020", employeeCode: "PW-020", firstName: "Isha", lastName: "Verma", email: "isha.verma@podwise.demo", title: "Content Moderator" },
  { id: "emp_021", employeeCode: "PW-021", firstName: "Kiran", lastName: "Bose", email: "kiran.bose@podwise.demo", title: "Content Moderator" },
  { id: "emp_022", employeeCode: "PW-022", firstName: "Neel", lastName: "Joshi", email: "neel.joshi@podwise.demo", title: "Customer Specialist" },
  { id: "emp_023", employeeCode: "PW-023", firstName: "Rhea", lastName: "Kapoor", email: "rhea.kapoor@podwise.demo", title: "Customer Specialist" },
  { id: "emp_024", employeeCode: "PW-024", firstName: "Tara", lastName: "Gill", email: "tara.gill@podwise.demo", title: "Support Analyst" },
  { id: "emp_025", employeeCode: "PW-025", firstName: "Yash", lastName: "Malhotra", email: "yash.malhotra@podwise.demo", title: "Support Analyst" },
  { id: "emp_026", employeeCode: "PW-026", firstName: "Meera", lastName: "Sethi", email: "meera.sethi@podwise.demo", title: "Quality Analyst" },
  { id: "emp_027", employeeCode: "PW-027", firstName: "Arjun", lastName: "Bhat", email: "arjun.bhat@podwise.demo", title: "Operations Analyst" },
  { id: "emp_028", employeeCode: "PW-028", firstName: "Sana", lastName: "Qureshi", email: "sana.qureshi@podwise.demo", title: "Operations Analyst" },
  { id: "emp_029", employeeCode: "PW-029", firstName: "Kabir", lastName: "Dutta", email: "kabir.dutta@podwise.demo", title: "Pod Lead" },
  { id: "emp_030", employeeCode: "PW-030", firstName: "Lina", lastName: "George", email: "lina.george@podwise.demo", title: "Pod Lead" },
  { id: "emp_031", employeeCode: "PW-031", firstName: "Omar", lastName: "Farooq", email: "omar.farooq@podwise.demo", title: "Customer Specialist" },
  { id: "emp_032", employeeCode: "PW-032", firstName: "Zara", lastName: "Mathew", email: "zara.mathew@podwise.demo", title: "Operations Analyst" },
] as const;

export const seedBrands = [
  { id: "brand_novacare", name: "NovaCare", slug: "novacare", description: "Single-resource healthcare support brand (scenario).", isActive: true },
  { id: "brand_orbitmart", name: "OrbitMart", slug: "orbitmart", description: "E-commerce operations brand with multiple employees.", isActive: true },
  { id: "brand_pulsefit", name: "PulseFit", slug: "pulsefit", description: "Fitness community brand with different operating calendar.", isActive: true },
] as const;

export const seedProcesses = [
  { id: "proc_nc_intake", brandId: "brand_novacare", name: "Patient Intake", description: "Inbound intake and triage", isActive: true },
  { id: "proc_nc_billing", brandId: "brand_novacare", name: "Billing Support", description: "Billing and claims support", isActive: true },
  { id: "proc_om_chat", brandId: "brand_orbitmart", name: "Live Chat", description: "Real-time customer chat", isActive: true },
  { id: "proc_om_returns", brandId: "brand_orbitmart", name: "Returns", description: "Returns and refunds processing", isActive: true },
  { id: "proc_om_escalations", brandId: "brand_orbitmart", name: "Escalations", description: "Escalated case handling", isActive: true },
  { id: "proc_pf_moderation", brandId: "brand_pulsefit", name: "Community Moderation", description: "Moderate community content", isActive: true },
  { id: "proc_pf_coaching", brandId: "brand_pulsefit", name: "Coaching Support", description: "Coach and member support", isActive: true },
] as const;

export const seedPods = [
  { id: "pod_alpha", name: "Alpha Pod", description: "Core operations pod", brandId: "brand_orbitmart", leadEmployeeId: "emp_008", isActive: true },
  { id: "pod_beta", name: "Beta Pod", description: "Customer experience pod", brandId: "brand_orbitmart", leadEmployeeId: "emp_029", isActive: true },
  { id: "pod_care", name: "Care Pod", description: "NovaCare operations pod", brandId: "brand_novacare", leadEmployeeId: "emp_nc_1", isActive: true },
  { id: "pod_pulse", name: "Pulse Pod", description: "PulseFit community pod", brandId: "brand_pulsefit", leadEmployeeId: "emp_030", isActive: true },
] as const;

export const seedPodMemberships: Array<[string, string]> = [
  ["emp_nc_1", "pod_care"], ["emp_om_1", "pod_alpha"], ["emp_om_2", "pod_alpha"], ["emp_om_3", "pod_beta"],
  ["emp_pf_1", "pod_pulse"], ["emp_pf_2", "pod_pulse"], ["emp_pf_3", "pod_pulse"],
  ["emp_008", "pod_alpha"],
  ["emp_009", "pod_alpha"], ["emp_010", "pod_alpha"], ["emp_011", "pod_beta"], ["emp_012", "pod_beta"],
  ["emp_013", "pod_alpha"], ["emp_014", "pod_beta"], ["emp_015", "pod_alpha"], ["emp_016", "pod_beta"],
  ["emp_017", "pod_beta"], ["emp_018", "pod_alpha"], ["emp_019", "pod_beta"], ["emp_020", "pod_pulse"],
  ["emp_021", "pod_pulse"], ["emp_022", "pod_beta"], ["emp_023", "pod_alpha"], ["emp_024", "pod_alpha"],
  ["emp_025", "pod_beta"], ["emp_026", "pod_alpha"], ["emp_027", "pod_beta"], ["emp_028", "pod_alpha"],
  ["emp_029", "pod_beta"], ["emp_030", "pod_pulse"], ["emp_031", "pod_beta"], ["emp_032", "pod_alpha"],
];

export const seedBrandAssignments: Array<[string, string]> = [
  ["emp_nc_1", "brand_novacare"],
  ["emp_om_1", "brand_orbitmart"], ["emp_om_2", "brand_orbitmart"], ["emp_om_3", "brand_orbitmart"],
  ["emp_pf_1", "brand_pulsefit"], ["emp_pf_2", "brand_pulsefit"], ["emp_pf_3", "brand_pulsefit"],
  ["emp_008", "brand_orbitmart"], ["emp_008", "brand_pulsefit"],
  ["emp_009", "brand_orbitmart"], ["emp_010", "brand_orbitmart"], ["emp_011", "brand_orbitmart"], ["emp_012", "brand_orbitmart"],
  ["emp_013", "brand_orbitmart"], ["emp_014", "brand_orbitmart"], ["emp_015", "brand_orbitmart"],
  ["emp_016", "brand_orbitmart"], ["emp_017", "brand_orbitmart"], ["emp_018", "brand_orbitmart"], ["emp_019", "brand_orbitmart"],
  ["emp_020", "brand_pulsefit"], ["emp_021", "brand_pulsefit"], ["emp_022", "brand_orbitmart"], ["emp_023", "brand_orbitmart"],
  ["emp_024", "brand_orbitmart"], ["emp_024", "brand_pulsefit"], ["emp_025", "brand_orbitmart"], ["emp_026", "brand_orbitmart"],
  ["emp_027", "brand_orbitmart"], ["emp_028", "brand_orbitmart"], ["emp_029", "brand_orbitmart"], ["emp_030", "brand_pulsefit"],
  ["emp_031", "brand_orbitmart"], ["emp_032", "brand_orbitmart"], ["emp_032", "brand_pulsefit"],
];

export const seedProcessAssignments: Array<[string, string]> = [
  ["emp_nc_1", "proc_nc_intake"], ["emp_nc_1", "proc_nc_billing"],
  ["emp_om_1", "proc_om_chat"], ["emp_om_2", "proc_om_chat"], ["emp_om_3", "proc_om_chat"],
  ["emp_om_1", "proc_om_returns"], ["emp_om_2", "proc_om_returns"],
  ["emp_om_3", "proc_om_escalations"], ["emp_008", "proc_om_escalations"],
  ["emp_009", "proc_om_chat"], ["emp_010", "proc_om_returns"], ["emp_011", "proc_om_chat"], ["emp_012", "proc_om_returns"],
  ["emp_013", "proc_om_escalations"], ["emp_014", "proc_om_escalations"], ["emp_015", "proc_om_chat"], ["emp_016", "proc_om_returns"],
  ["emp_017", "proc_om_chat"], ["emp_018", "proc_om_returns"], ["emp_019", "proc_om_escalations"], ["emp_022", "proc_om_chat"],
  ["emp_023", "proc_om_returns"], ["emp_024", "proc_om_chat"], ["emp_025", "proc_om_returns"], ["emp_026", "proc_om_escalations"],
  ["emp_027", "proc_om_chat"], ["emp_028", "proc_om_returns"], ["emp_029", "proc_om_escalations"], ["emp_031", "proc_om_chat"],
  ["emp_032", "proc_om_returns"],
  ["emp_pf_1", "proc_pf_coaching"], ["emp_pf_2", "proc_pf_moderation"], ["emp_pf_3", "proc_pf_moderation"],
  ["emp_020", "proc_pf_moderation"], ["emp_021", "proc_pf_moderation"], ["emp_030", "proc_pf_coaching"],
  ["emp_008", "proc_pf_coaching"], ["emp_024", "proc_pf_moderation"], ["emp_032", "proc_pf_coaching"],
];

export const seedCoverageRequirements = [
  { brandId: "brand_novacare", processId: "proc_nc_intake", minEmployees: 1 },
  { brandId: "brand_novacare", processId: "proc_nc_billing", minEmployees: 1 },
  { brandId: "brand_orbitmart", processId: "proc_om_chat", minEmployees: 2 },
  { brandId: "brand_orbitmart", processId: "proc_om_returns", minEmployees: 2 },
  { brandId: "brand_orbitmart", processId: "proc_om_escalations", minEmployees: 1 },
  { brandId: "brand_pulsefit", processId: "proc_pf_moderation", minEmployees: 2 },
  { brandId: "brand_pulsefit", processId: "proc_pf_coaching", minEmployees: 1 },
] as const;

export const weekdays: DayOfWeek[] = [
  DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY,
];
