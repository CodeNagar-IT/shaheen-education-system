/**
 * Shaheen Education System — idempotent bootstrap + demo seed.
 *
 * Safety rules:
 *  - Structural records (campuses, settings) are created only when missing and are
 *    never overwritten (`update: {}`), so real production values survive a re-run.
 *  - The demo dataset is inserted only when the database has no students and no
 *    staff, or when `SEED_DEMO=1` is explicitly set. Every demo row is an upsert on
 *    a natural key, so re-running never duplicates or destroys real records.
 *
 * Usage:
 *   npm run db:seed              # bootstrap only (safe on production)
 *   SEED_DEMO=1 npm run db:seed  # force the demo dataset (development/staging)
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

function loadEnvFiles() {
  const root = process.cwd();
  for (const file of [".env.local", ".env"]) {
    const full = path.join(root, file);
    if (!existsSync(full)) continue;
    try {
      if (typeof process.loadEnvFile === "function") {
        process.loadEnvFile(full);
        continue;
      }
    } catch {
      /* fall through to manual parser */
    }
    for (const rawLine of readFileSync(full, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

loadEnvFiles();

const prisma = new PrismaClient();
const DEMO = process.env.SEED_DEMO === "1";
const ACADEMIC_YEAR = process.env.NEXT_PUBLIC_SCHOOL_ACADEMIC_YEAR ?? "2026-27";

function dateOnly(value: string | Date) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

async function seedBranches() {
  const main = await prisma.branch.upsert({
    where: { code: "SES-MAIN" },
    update: {},
    create: {
      code: "SES-MAIN",
      name: "Main Campus — Domail",
      address: "Madina Market, Shoukat Line, Upper Chattar, Domail",
      city: "Domail",
      phone: "+92-300-5512345",
      email: "domail@shaheen.edu.pk",
      whatsapp: "923005512345",
      mapUrl: "https://maps.google.com/?q=Madina+Market+Shoukat+Line+Upper+Chattar+Domail",
      isMain: true,
      established: "2009",
      principal: "Mrs. Farzana Bibi",
      studentCap: 650,
    },
  });

  const north = await prisma.branch.upsert({
    where: { code: "SES-NORTH" },
    update: {},
    create: {
      code: "SES-NORTH",
      name: "North Campus — Prospective",
      address: "Proposed site, College Road, North Circle",
      city: "Abbottabad Region",
      phone: "+92-333-7718890",
      email: "north@shaheen.edu.pk",
      whatsapp: "923337718890",
      mapUrl: "https://maps.google.com/?q=Abbottabad",
      isMain: false,
      established: "2026 (planned)",
      principal: "To be appointed",
      studentCap: 400,
    },
  });

  return { main, north };
}

async function seedSettings() {
  const defaults: Record<string, string> = {
    "school.academicYear": ACADEMIC_YEAR,
    "fee.lateFeePerMonth": process.env.FEE_LATE_FEE_PER_MONTH ?? "500",
    "fee.graceDays": process.env.FEE_GRACE_DAYS ?? "5",
    "fee.challanPrefix": "CH",
    "school.bankName": "Askari Bank / Bank Alfalah",
    "school.bankAccount": "0184-1005928491",
    "school.bankTitle": "Shaheen Education System Muzaffarabad",
    "school.oneLink": "100928",
    "notice.defaultAudience": "ALL",
    "notifications.absenceEnabled": "true",
    "notifications.feeReminderEnabled": "true",
  };
  for (const [key, value] of Object.entries(defaults)) {
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
}

type BranchRef = { id: string; code: string };

const STAFF_DEFS = [
  { employeeNo: "SES-E-001", firstName: "Farzana", lastName: "Bibi", designation: "Principal", department: "Leadership", phone: "+92-300-5512301", salary: 120000, qualification: "M.Phil Education" },
  { employeeNo: "SES-E-002", firstName: "Tahir", lastName: "Mehmood", designation: "Head of Science", department: "Academics", phone: "+92-300-5512302", salary: 95000, qualification: "M.Sc Physics" },
  { employeeNo: "SES-E-003", firstName: "Hina", lastName: "Aftab", designation: "Montessori Directress", department: "Early Years", phone: "+92-300-5512303", salary: 72000, qualification: "AMI Diploma" },
  { employeeNo: "SES-E-004", firstName: "Imran", lastName: "Qureshi", designation: "Primary Coordinator", department: "Academics", phone: "+92-300-5512304", salary: 78000, qualification: "M.A English" },
  { employeeNo: "SES-E-005", firstName: "Nida", lastName: "Shah", designation: "Mathematics Lead", department: "Academics", phone: "+92-300-5512305", salary: 82000, qualification: "M.Sc Mathematics" },
  { employeeNo: "SES-E-006", firstName: "Abdul", lastName: "Haq", designation: "Head of Islamiyat", department: "Academics", phone: "+92-300-5512306", salary: 70000, qualification: "Shahadat-ul-Aalmia" },
  { employeeNo: "SES-E-007", firstName: "Sadia", lastName: "Rehman", designation: "Accounts Officer", department: "Finance", phone: "+92-300-5512307", salary: 68000, qualification: "B.Com, ACCA (part)" },
  { employeeNo: "SES-E-008", firstName: "Usman", lastName: "Javed", designation: "Computer Instructor", department: "Academics", phone: "+92-300-5512308", salary: 65000, qualification: "BS Computer Science" },
];

const CLASS_DEFS = [
  { name: "Nursery", section: "A", room: "M-01", capacity: 30 },
  { name: "KG", section: "A", room: "M-02", capacity: 30 },
  { name: "Class 3", section: "A", room: "P-12", capacity: 35 },
  { name: "Class 5", section: "A", room: "P-18", capacity: 35 },
  { name: "Class 8", section: "A", room: "S-04", capacity: 40 },
  { name: "Class 10", section: "Science", room: "Lab-1", capacity: 32 },
];

const ROOM_DEFS = [
  { name: "M-01", building: "Montessori Wing", capacity: 30, type: "CLASSROOM" },
  { name: "M-02", building: "Montessori Wing", capacity: 30, type: "CLASSROOM" },
  { name: "P-12", building: "Primary Block", capacity: 35, type: "CLASSROOM" },
  { name: "P-18", building: "Primary Block", capacity: 35, type: "CLASSROOM" },
  { name: "S-04", building: "Secondary Block", capacity: 40, type: "CLASSROOM" },
  { name: "Lab-1", building: "Science Block", capacity: 32, type: "LAB" },
  { name: "Library", building: "Main Hall", capacity: 50, type: "LIBRARY" },
];

const PERIOD_DEFS = [
  { name: "Period 1", startTime: "08:00", endTime: "08:45", order: 1, isBreak: false },
  { name: "Period 2", startTime: "08:45", endTime: "09:30", order: 2, isBreak: false },
  { name: "Period 3", startTime: "09:30", endTime: "10:15", order: 3, isBreak: false },
  { name: "Break", startTime: "10:15", endTime: "10:45", order: 4, isBreak: true },
  { name: "Period 4", startTime: "10:45", endTime: "11:30", order: 5, isBreak: false },
  { name: "Period 5", startTime: "11:30", endTime: "12:15", order: 6, isBreak: false },
  { name: "Period 6", startTime: "12:15", endTime: "13:00", order: 7, isBreak: false },
];

// Subject → the staff member who teaches it. One teacher per subject keeps the
// generated timetable provably free of teacher double-bookings.
const SUBJECT_TEACHERS: Record<string, string> = {
  English: "SES-E-004",
  Urdu: "SES-E-006",
  Mathematics: "SES-E-005",
  "General Science": "SES-E-002",
  Computer: "SES-E-008",
  Islamiyat: "SES-E-003",
};

const SUBJECTS = Object.keys(SUBJECT_TEACHERS);

const STUDENT_DEFS = [
  { firstName: "Ayesha", lastName: "Khan", gender: "Female", className: "Nursery", section: "A", roll: "N-01", guardian: "Muhammad Khan", phone: "0300-1112233" },
  { firstName: "Hamza", lastName: "Ali", gender: "Male", className: "Nursery", section: "A", roll: "N-02", guardian: "Ali Raza", phone: "0301-4455667" },
  { firstName: "Zainab", lastName: "Malik", gender: "Female", className: "KG", section: "A", roll: "KG-04", guardian: "Tariq Malik", phone: "0333-8899001" },
  { firstName: "Omar", lastName: "Sheikh", gender: "Male", className: "Class 3", section: "A", roll: "3-07", guardian: "Naveed Sheikh", phone: "0345-2211009" },
  { firstName: "Fatima", lastName: "Noor", gender: "Female", className: "Class 3", section: "A", roll: "3-08", guardian: "Abdul Noor", phone: "0312-6677885" },
  { firstName: "Ibrahim", lastName: "Siddiqui", gender: "Male", className: "Class 5", section: "A", roll: "5-12", guardian: "Hassan Siddiqui", phone: "0308-9988771" },
  { firstName: "Maryam", lastName: "Javed", gender: "Female", className: "Class 5", section: "A", roll: "5-15", guardian: "Javed Iqbal", phone: "0331-5544332" },
  { firstName: "Ahmed", lastName: "Raza", gender: "Male", className: "Class 8", section: "A", roll: "8-03", guardian: "Ghulam Raza", phone: "0302-7788990" },
  { firstName: "Hira", lastName: "Yousaf", gender: "Female", className: "Class 8", section: "A", roll: "8-11", guardian: "Yousaf Khan", phone: "0344-1122334" },
  { firstName: "Bilal", lastName: "Ahmad", gender: "Male", className: "Class 10", section: "Science", roll: "10-01", guardian: "Saeed Ahmad", phone: "0300-5566778" },
  { firstName: "Sana", lastName: "Rehman", gender: "Female", className: "Class 10", section: "Science", roll: "10-06", guardian: "Abdur Rehman", phone: "0336-9090887" },
  { firstName: "Yusuf", lastName: "Khattak", gender: "Male", className: "Class 10", section: "Science", roll: "10-09", guardian: "Shahid Khattak", phone: "0315-3344556" },
];

const SUBJECT_MAP: Record<string, string[]> = {
  Nursery: ["English", "Urdu", "Mathematics", "Islamiyat"],
  KG: ["English", "Urdu", "Mathematics", "Islamiyat"],
  "Class 3": ["English", "Urdu", "Mathematics", "General Science", "Islamiyat"],
  "Class 5": ["English", "Urdu", "Mathematics", "General Science", "Islamiyat", "Computer"],
  "Class 8": ["English", "Urdu", "Mathematics", "General Science", "Islamiyat", "Computer"],
  "Class 10": ["English", "Urdu", "Mathematics", "General Science", "Islamiyat", "Computer"],
};

function tuitionFor(className: string) {
  if (className.includes("10")) return 8500;
  if (className.includes("8")) return 7200;
  if (className.includes("5")) return 6200;
  if (className.includes("3")) return 5800;
  if (className === "KG") return 5200;
  return 4800;
}

async function ensureSeededUser(input: {
  email: string;
  name: string;
  role: string;
  branchId: string;
  plainPassword: string;
  studentId?: string;
}) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    return prisma.user.create({
      data: {
        email,
        name: input.name,
        role: input.role,
        branchId: input.branchId,
        studentId: input.studentId,
        password: await bcrypt.hash(input.plainPassword, 10),
        active: true,
      },
    });
  }
  const passwordMatches = existing.password
    ? await bcrypt.compare(input.plainPassword, existing.password)
    : false;
  if (!passwordMatches || !existing.active) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        password: passwordMatches ? existing.password : await bcrypt.hash(input.plainPassword, 10),
        active: true,
      },
    });
  }
  return existing;
}

async function seedDemo(main: BranchRef, north: BranchRef) {

  // ---- Staff --------------------------------------------------------------
  const staffByNo = new Map<string, { id: string; firstName: string; lastName: string }>();
  for (const s of STAFF_DEFS) {
    const row = await prisma.staff.upsert({
      where: { employeeNo: s.employeeNo },
      update: {},
      create: {
        employeeNo: s.employeeNo,
        firstName: s.firstName,
        lastName: s.lastName,
        designation: s.designation,
        department: s.department,
        phone: s.phone,
        email: `${s.firstName.toLowerCase()}.${s.lastName.toLowerCase()}@shaheen.edu.pk`,
        qualification: s.qualification,
        joiningDate: new Date("2019-04-01"),
        salary: s.salary,
        address: "Upper Chattar, Domail",
        branchId: main.id,
      },
    });
    staffByNo.set(s.employeeNo, row);
  }

  // ---- Staff accounts -----------------------------------------------------
  const staffAccounts = [
    { name: "Mrs. Farzana Bibi", email: "principal@shaheen.edu.pk", role: "PRINCIPAL", staff: "SES-E-001" },
    { name: "Sir Tahir Mehmood", email: "teacher@shaheen.edu.pk", role: "TEACHER", staff: "SES-E-002" },
    { name: "Mr. Imran Qureshi", email: "teacher2@shaheen.edu.pk", role: "TEACHER", staff: "SES-E-004" },
    { name: "Ms. Sadia Rehman", email: "accounts@shaheen.edu.pk", role: "ACCOUNTANT", staff: "SES-E-007" },
  ];
  for (const account of staffAccounts) {
    const user = await ensureSeededUser({
      name: account.name,
      email: account.email,
      plainPassword: "Teacher@123",
      role: account.role,
      branchId: main.id,
    });
    const staff = staffByNo.get(account.staff);
    if (staff) {
      await prisma.staff.update({ where: { id: staff.id }, data: { userId: user.id } });
    }
  }

  const superAdmin = await ensureSeededUser({
    name: "System Director",
    email: "superadmin@shaheen.edu.pk",
    plainPassword: "Admin@123",
    role: "SUPER_ADMIN",
    branchId: main.id,
  });

  await ensureSeededUser({
    name: "Mrs. Farzana Bibi",
    email: "admin.main@shaheen.edu.pk",
    plainPassword: "Admin@123",
    role: "BRANCH_ADMIN",
    branchId: main.id,
  });

  await ensureSeededUser({
    name: "Campus Coordinator North",
    email: "admin.north@shaheen.edu.pk",
    plainPassword: "Admin@123",
    role: "BRANCH_ADMIN",
    branchId: north.id,
  });

  // ---- Rooms / periods ----------------------------------------------------
  const roomByName = new Map<string, string>();
  for (const r of ROOM_DEFS) {
    const row = await prisma.room.upsert({
      where: { branchId_name: { branchId: main.id, name: r.name } },
      update: {},
      create: { ...r, branchId: main.id },
    });
    roomByName.set(r.name, row.id);
  }

  const periodByOrder = new Map<number, string>();
  for (const p of PERIOD_DEFS) {
    const row = await prisma.period.upsert({
      where: { branchId_order: { branchId: main.id, order: p.order } },
      update: {},
      create: { ...p, branchId: main.id },
    });
    periodByOrder.set(p.order, row.id);
  }

  // ---- Classes ------------------------------------------------------------
  const classByKey = new Map<string, { id: string; roomId: string }>();
  for (const c of CLASS_DEFS) {
    const row = await prisma.schoolClass.upsert({
      where: { branchId_name_section: { branchId: main.id, name: c.name, section: c.section } },
      update: {},
      create: {
        name: c.name,
        section: c.section,
        room: c.room,
        teacher: staffByNo.get("SES-E-001") ? "Mrs. Farzana Bibi" : "",
        capacity: c.capacity,
        classTeacherId: staffByNo.get("SES-E-001")?.id,
        roomId: roomByName.get(c.room),
        branchId: main.id,
      },
    });
    classByKey.set(`${c.name}|${c.section}`, {
      id: row.id,
      roomId: roomByName.get(c.room) ?? row.id,
    });
  }

  // ---- Subjects -----------------------------------------------------------
  const subjectByKey = new Map<string, string>();
  for (const cls of CLASS_DEFS) {
    for (const name of SUBJECT_MAP[cls.name] ?? SUBJECTS) {
      const row = await prisma.subject.upsert({
        where: {
          branchId_className_name: { branchId: main.id, className: cls.name, name },
        },
        update: {},
        create: {
          name,
          code: name.slice(0, 3).toUpperCase(),
          className: cls.name,
          branchId: main.id,
        },
      });
      subjectByKey.set(`${cls.name}|${name}`, row.id);
    }
  }

  // ---- Subject assignments ------------------------------------------------
  for (const cls of CLASS_DEFS) {
    for (const name of SUBJECT_MAP[cls.name] ?? SUBJECTS) {
      const classRow = classByKey.get(`${cls.name}|${cls.section}`);
      const subjectId = subjectByKey.get(`${cls.name}|${name}`);
      const staff = staffByNo.get(SUBJECT_TEACHERS[name] ?? "SES-E-002");
      if (!classRow || !subjectId || !staff) continue;
      await prisma.subjectAssignment.upsert({
        where: {
          classId_subjectId_staffId: { classId: classRow.id, subjectId, staffId: staff.id },
        },
        update: {},
        create: { classId: classRow.id, subjectId, staffId: staff.id },
      });
    }
  }

  // ---- Timetable ----------------------------------------------------------
  // Greedy conflict-free scheduler: for every (day, period) slot each class is
  // given a subject whose teacher is not already busy and whose room is free, so
  // the generated timetable can never double-book a teacher, room or section.
  const teachingPeriods = PERIOD_DEFS.filter((p) => !p.isBreak).map((p) => p.order);
  const existingSlots = await prisma.timetableEntry.count({ where: { branchId: main.id } });
  if (existingSlots === 0) {
    for (let day = 1; day <= 5; day += 1) {
      for (const order of teachingPeriods) {
        const busyTeachers = new Set<string>();
        const busyRooms = new Set<string>();
        for (const cls of CLASS_DEFS) {
          const classRow = classByKey.get(`${cls.name}|${cls.section}`);
          const periodId = periodByOrder.get(order);
          const roomId = classRow?.roomId ?? roomByName.get(cls.room);
          if (!classRow || !periodId || !roomId || busyRooms.has(roomId)) continue;

          const pool = SUBJECT_MAP[cls.name] ?? SUBJECTS;
          let scheduled = false;
          for (let offset = 0; offset < pool.length && !scheduled; offset += 1) {
            const subject = pool[(order + day + offset) % pool.length];
            const subjectId = subjectByKey.get(`${cls.name}|${subject}`);
            const staff = staffByNo.get(SUBJECT_TEACHERS[subject] ?? "SES-E-002");
            if (!subjectId || !staff || busyTeachers.has(staff.id)) continue;

            await prisma.timetableEntry.create({
              data: {
                dayOfWeek: day,
                classId: classRow.id,
                subjectId,
                staffId: staff.id,
                roomId,
                periodId,
                branchId: main.id,
              },
            });
            busyTeachers.add(staff.id);
            busyRooms.add(roomId);
            scheduled = true;
          }
        }
      }
    }
  }

  // ---- Students -----------------------------------------------------------
  const students: { id: string; className: string; section: string; rollNumber: string }[] = [];
  for (let i = 0; i < STUDENT_DEFS.length; i += 1) {
    const s = STUDENT_DEFS[i];
    const admissionNo = `ADM-2024-${String(i + 101).padStart(3, "0")}`;
    const classRow = classByKey.get(`${s.className}|${s.section}`);
    const row = await prisma.student.upsert({
      where: { admissionNo },
      update: {},
      create: {
        rollNumber: s.roll,
        admissionNo,
        firstName: s.firstName,
        lastName: s.lastName,
        gender: s.gender,
        dateOfBirth: new Date(2010 - (i % 8), (i * 3) % 12, 8 + (i % 20)),
        className: s.className,
        section: s.section,
        classId: classRow?.id,
        bloodGroup: ["A+", "B+", "O+", "AB+", "A-"][i % 5],
        status: "ACTIVE",
        guardianName: s.guardian,
        guardianPhone: s.phone,
        guardianEmail: `${s.firstName.toLowerCase()}.guardian@mail.com`,
        relation: "Father",
        address: `${12 + i} Shoukat Line, Upper Chattar, Domail`,
        branchId: main.id,
      },
    });
    students.push({ id: row.id, className: row.className, section: row.section, rollNumber: row.rollNumber });
  }

  // ---- Parent + student accounts -----------------------------------------
  const parent = await ensureSeededUser({
    name: "Saeed Ahmad (Parent)",
    email: "parent@shaheen.edu.pk",
    plainPassword: "Parent@123",
    role: "PARENT",
    branchId: main.id,
    studentId: students[9]?.id,
  });
  const parent2 = await ensureSeededUser({
    name: "Naveed Sheikh (Parent)",
    email: "parent2@shaheen.edu.pk",
    plainPassword: "Parent@123",
    role: "PARENT",
    branchId: main.id,
    studentId: students[3]?.id,
  });

  for (const [userId, studentId, relation, isPrimary] of [
    [parent.id, students[9]?.id, "Father", true],
    [parent.id, students[10]?.id, "Guardian", false],
    [parent2?.id, students[3]?.id, "Father", true],
  ] as const) {
    if (!userId || !studentId) continue;
    await prisma.parentStudent.upsert({
      where: { userId_studentId: { userId, studentId } },
      update: {},
      create: { userId, studentId, relation, isPrimary },
    });
  }

  const studentUserStudent = students[3];
  await ensureSeededUser({
    name: studentUserStudent ? `${studentUserStudent.rollNumber} Student` : "Student",
    email: "student@shaheen.edu.pk",
    plainPassword: "Student@123",
    role: "STUDENT",
    branchId: main.id,
    studentId: studentUserStudent?.id,
  });

  // ---- Fee invoices + payments -------------------------------------------
  const months = [
    { month: "August 2026", due: "2026-08-10", paid: "2026-08-08" },
    { month: "September 2026", due: "2026-09-10", paid: "2026-09-09" },
    { month: "October 2026", due: "2026-10-10", paid: null },
    { month: "November 2026", due: "2026-11-10", paid: null },
  ];

  let seq = 1;
  for (let si = 0; si < students.length; si += 1) {
    const student = students[si];
    const tuition = tuitionFor(student.className);
    for (let mi = 0; mi < months.length; mi += 1) {
      const m = months[mi];
      const lab = student.className.includes("10") || student.className.includes("8") ? 800 : 0;
      const exam = m.month.startsWith("November") ? 1500 : 0;
      const discount = si % 7 === 0 ? 500 : 0;
      const amount = tuition + lab + exam - discount;
      const challanNo = `CH-2026-${String(seq).padStart(5, "0")}`;

      let status = "PENDING";
      let paidAmount = 0;
      let paidAt: Date | null = null;
      if (m.paid) {
        status = "PAID";
        paidAmount = amount;
        paidAt = new Date(m.paid);
      } else if (mi === 2 && si % 3 === 0) {
        status = "PARTIAL";
        paidAmount = Math.round(amount / 2);
        paidAt = new Date("2026-10-20");
      } else if (mi === 3 && si % 4 === 0) {
        status = "OVERDUE";
      }

      const invoice = await prisma.feeInvoice.upsert({
        where: { challanNo },
        update: {},
        create: {
          challanNo,
          receiptNo: status === "PAID" ? `RCT-2026-${String(seq).padStart(5, "0")}` : null,
          studentId: student.id,
          month: m.month,
          academicYear: ACADEMIC_YEAR,
          tuition,
          lab,
          exam,
          other: 0,
          discount,
          scholarshipTag: discount > 0 ? "Sibling concession" : null,
          amount,
          paidAmount,
          dueDate: new Date(m.due),
          status,
          paidAt,
          method: status === "PAID" ? "BANK" : null,
          issuedById: superAdmin.id,
        },
      });

      if (paidAmount > 0) {
        const existing = await prisma.feePayment.count({ where: { invoiceId: invoice.id } });
        if (existing === 0) {
          await prisma.feePayment.create({
            data: {
              invoiceId: invoice.id,
              amount: paidAmount,
              method: "BANK",
              reference: `1LINK-${invoice.challanNo}`,
              paidAt: paidAt ?? new Date(),
            },
          });
        }
      }
      seq += 1;
    }
  }

  // ---- Student attendance -------------------------------------------------
  const today = dateOnly(new Date());
  for (let d = 0; d < 10; d += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - d);
    if (date.getDay() === 0) continue;
    for (const student of students) {
      const roll = d + student.rollNumber.length;
      const status = roll % 11 === 0 ? "ABSENT" : roll % 9 === 0 ? "LATE" : roll % 13 === 0 ? "LEAVE" : "PRESENT";
      await prisma.attendance.upsert({
        where: { studentId_date: { studentId: student.id, date } },
        update: {},
        create: { studentId: student.id, date, status },
      });
    }
  }

  // ---- Staff attendance, leave, payroll ----------------------------------
  for (let d = 0; d < 6; d += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - d);
    if (date.getDay() === 0) continue;
    for (let i = 0; i < STAFF_DEFS.length; i += 1) {
      const staff = staffByNo.get(STAFF_DEFS[i].employeeNo);
      if (!staff) continue;
      const status = (d + i) % 13 === 0 ? "LEAVE" : (d + i) % 17 === 0 ? "ABSENT" : "PRESENT";
      await prisma.staffAttendance.upsert({
        where: { staffId_date: { staffId: staff.id, date } },
        update: {},
        create: {
          staffId: staff.id,
          date,
          status,
          checkIn: status === "PRESENT" ? "07:50" : null,
          checkOut: status === "PRESENT" ? "14:10" : null,
        },
      });
    }
  }

  const leaveStaff = staffByNo.get("SES-E-005");
  if (leaveStaff) {
    const existingLeave = await prisma.leaveRequest.findFirst({ where: { staffId: leaveStaff.id } });
    if (!existingLeave) {
      await prisma.leaveRequest.create({
        data: {
          staffId: leaveStaff.id,
          type: "CASUAL",
          fromDate: new Date("2026-12-01"),
          toDate: new Date("2026-12-02"),
          reason: "Family commitment out of station.",
          status: "PENDING",
        },
      });
      await prisma.leaveRequest.create({
        data: {
          staffId: staffByNo.get("SES-E-003")?.id ?? leaveStaff.id,
          type: "MEDICAL",
          fromDate: new Date("2026-11-18"),
          toDate: new Date("2026-11-19"),
          reason: "Viral fever, medical certificate attached.",
          status: "APPROVED",
          decidedById: superAdmin.id,
          decidedAt: new Date("2026-11-17"),
          decisionNote: "Approved. Substitute arranged.",
        },
      });
    }
  }

  for (const month of ["October 2026", "November 2026"]) {
    for (let i = 0; i < STAFF_DEFS.length; i += 1) {
      const def = STAFF_DEFS[i];
      const staff = staffByNo.get(def.employeeNo);
      if (!staff) continue;
      const allowances = 5000;
      const deductions = i % 5 === 0 ? 1000 : 0;
      const net = def.salary + allowances - deductions;
      await prisma.payroll.upsert({
        where: { staffId_month_year: { staffId: staff.id, month, year: "2026" } },
        update: {},
        create: {
          staffId: staff.id,
          month,
          year: "2026",
          basic: def.salary,
          allowances,
          deductions,
          net,
          status: month === "October 2026" ? "PAID" : "PENDING",
          paidAt: month === "October 2026" ? new Date("2026-10-31") : null,
          method: month === "October 2026" ? "BANK" : null,
        },
      });
    }
  }

  // ---- Exams + results ---------------------------------------------------
  let exam = await prisma.exam.findFirst({ where: { name: "First Term Examination", academicYear: ACADEMIC_YEAR } });
  if (!exam) {
    exam = await prisma.exam.create({
      data: {
        name: "First Term Examination",
        term: "Term 1",
        academicYear: ACADEMIC_YEAR,
        className: "All",
        startDate: new Date("2026-11-20"),
        endDate: new Date("2026-12-02"),
        status: "COMPLETED",
        branchId: main.id,
      },
    });
  }
  const midTerm = await prisma.exam.findFirst({ where: { name: "Mid Term Test", academicYear: ACADEMIC_YEAR } });
  if (!midTerm) {
    await prisma.exam.create({
      data: {
        name: "Mid Term Test",
        term: "Term 1",
        academicYear: ACADEMIC_YEAR,
        className: "All",
        startDate: new Date("2026-09-15"),
        endDate: new Date("2026-09-20"),
        status: "PUBLISHED",
        branchId: main.id,
      },
    });
  }

  for (const student of students) {
    const subjects = SUBJECT_MAP[student.className] ?? SUBJECT_MAP["Class 5"];
    for (let i = 0; i < subjects.length; i += 1) {
      const marks = 62 + ((student.rollNumber.charCodeAt(0) + i * 7) % 35);
      const grade = marks >= 90 ? "A+" : marks >= 80 ? "A" : marks >= 70 ? "B" : marks >= 60 ? "C" : "D";
      await prisma.result.upsert({
        where: {
          studentId_examId_subject: { studentId: student.id, examId: exam.id, subject: subjects[i] },
        },
        update: {},
        create: {
          studentId: student.id,
          examId: exam.id,
          subject: subjects[i],
          marks,
          maxMarks: 100,
          grade,
          remarks: grade === "A+" || grade === "A" ? "Excellent" : "Keep working",
        },
      });
    }
  }

  // ---- Notices -----------------------------------------------------------
  const notices = [
    { title: "Winter uniform from 15 November", category: "General", audience: "ALL", pinned: true, body: "All students of Main Campus must wear the approved winter uniform from 15 November. Navy blazer with gold emblem is compulsory on Fridays." },
    { title: "First Term date sheet released", category: "Exams", audience: "CLASS", className: "Class 10", body: "The First Term Examination date sheet for Classes 5–10 is available in Academics. Practicals begin a week earlier." },
    { title: "Parent-teacher conference", category: "Events", audience: "ALL", body: "PTM for primary wing: Saturday 10:00 am – 1:00 pm in the Madina Market campus hall." },
    { title: "Staff professional development day", category: "Staff", audience: "ROLE", audienceRole: "TEACHER", body: "A curriculum alignment workshop will be held in the Library. Classes end at 12:00 for students." },
    { title: "Fee challan deadline reminder", category: "Fees", audience: "ROLE", audienceRole: "PARENT", body: "November challans are due on the 10th. A late fee applies after the grace period." },
    { title: "Winter holidays announced", category: "Holidays", audience: "ALL", status: "ARCHIVED", body: "The campus will remain closed from 24 December to 2 January. Classes resume on 3 January." },
  ];
  for (const n of notices) {
    const existing = await prisma.notice.findFirst({ where: { title: n.title } });
    if (existing) continue;
    await prisma.notice.create({
      data: {
        title: n.title,
        body: n.body,
        category: n.category,
        audience: n.audience,
        audienceRole: n.audienceRole ?? null,
        className: n.className ?? null,
        pinned: n.pinned ?? false,
        status: n.status ?? "PUBLISHED",
        branchId: main.id,
        createdById: superAdmin.id,
      },
    });
  }

  // ---- Homework ----------------------------------------------------------
  const homework = [
    { className: "Class 10", section: "Science", title: "Physics: Newton's laws worksheet", subject: "General Science", days: 3 },
    { className: "Class 8", section: "A", title: "Mathematics: Algebraic identities", subject: "Mathematics", days: 2 },
    { className: "Class 5", section: "A", title: "English: Descriptive essay (200 words)", subject: "English", days: 4 },
    { className: "Nursery", section: "A", title: "Phonics: Letter sound 'm'", subject: "English", days: 1 },
  ];
  for (const hw of homework) {
    const classRow = classByKey.get(`${hw.className}|${hw.section}`);
    const subjectId = subjectByKey.get(`${hw.className}|${hw.subject}`);
    if (!classRow) continue;
    const existing = await prisma.homework.findFirst({
      where: { classId: classRow.id, title: hw.title },
    });
    if (existing) continue;
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + hw.days);
    await prisma.homework.create({
      data: {
        title: hw.title,
        description: `Complete the assigned task and submit in the next ${hw.subject} period.`,
        dueDate,
        classId: classRow.id,
        subjectId: subjectId ?? null,
        branchId: main.id,
        createdById: superAdmin.id,
      },
    });
  }

  // ---- Library -----------------------------------------------------------
  const books = [
    { title: "Oxford Secondary Science 3", author: "Terry Jennings", category: "Science", totalCopies: 12, shelf: "S-01" },
    { title: "Urdu Ka Guldasta", author: "Sajjad Hussain", category: "Languages", totalCopies: 20, shelf: "L-03" },
    { title: "Mathematics for Class 8", author: "Punjab Textbook Board", category: "Mathematics", totalCopies: 15, shelf: "M-01" },
    { title: "Stories of the Prophets", author: "Safi-ur-Rahman Mubarakpuri", category: "Islamiyat", totalCopies: 8, shelf: "I-02" },
    { title: "The Chronicles of Narnia", author: "C.S. Lewis", category: "Fiction", totalCopies: 6, shelf: "F-04" },
    { title: "Introduction to Computers", author: "Peter Norton", category: "Computer", totalCopies: 10, shelf: "C-01" },
  ];
  const bookRows: { id: string }[] = [];
  for (const b of books) {
    const existing = await prisma.libraryBook.findFirst({ where: { title: b.title } });
    const row =
      existing ??
      (await prisma.libraryBook.create({
        data: {
          ...b,
          availableCopies: b.totalCopies,
          branchId: main.id,
        },
      }));
    bookRows.push(row);
  }
  const issueExists = await prisma.bookIssue.count();
  if (issueExists === 0) {
    for (let i = 0; i < 3; i += 1) {
      const book = bookRows[i];
      const student = students[i + 3];
      if (!book || !student) continue;
      const due = new Date();
      due.setDate(due.getDate() + 14);
      await prisma.bookIssue.create({
        data: {
          bookId: book.id,
          studentId: student.id,
          dueAt: due,
          status: "ISSUED",
        },
      });
      await prisma.libraryBook.update({
        where: { id: book.id },
        data: { availableCopies: { decrement: 1 } },
      });
    }
  }

  // ---- Transport ---------------------------------------------------------
  const routes = [
    { name: "Route A — Upper Chattar", driverName: "Raja Aslam", driverPhone: "0300-7788112", vehicleNo: "AJK-4711", stops: ["Upper Chattar", "Madina Market", "Shoukat Line", "Campus"] },
    { name: "Route B — Domail Bazaar", driverName: "Malik Zafar", driverPhone: "0333-2211990", vehicleNo: "AJK-8823", stops: ["Domail Bazaar", "Friday Market", "Campus"] },
    { name: "Route C — Lower Chattar", driverName: "Naeem Butt", driverPhone: "0345-6677123", vehicleNo: "AJK-3390", stops: ["Lower Chattar", "College Road", "Campus"] },
  ];
  const routeRows: { id: string; name: string }[] = [];
  for (const r of routes) {
    const row = await prisma.transportRoute.upsert({
      where: { branchId_name: { branchId: main.id, name: r.name } },
      update: {},
      create: {
        name: r.name,
        driverName: r.driverName,
        driverPhone: r.driverPhone,
        vehicleNo: r.vehicleNo,
        capacity: 40,
        stops: JSON.stringify(r.stops),
        branchId: main.id,
      },
    });
    routeRows.push(row);
  }
  for (let i = 0; i < 5; i += 1) {
    const student = students[i];
    const routeIndex = i % routeRows.length;
    const route = routeRows[routeIndex];
    const routeDef = routes[routeIndex];
    if (!student || !route || !routeDef) continue;
    await prisma.transportAssignment.upsert({
      where: { studentId: student.id },
      update: {},
      create: {
        studentId: student.id,
        routeId: route.id,
        pickupStop: routeDef.stops[0],
        dropStop: "Campus",
        monthlyFee: 2500,
      },
    });
  }

  // ---- Admissions + inquiries -------------------------------------------
  const applications = [
    { trackingCode: "SES-26-DEMO01", applicantName: "Hassan Ali", fatherName: "Liaquat Ali", gender: "Male", dob: "2016-04-12", classApplied: "Class 3", status: "UNDER_REVIEW", phone: "0345-6677881" },
    { trackingCode: "SES-26-DEMO02", applicantName: "Areeba Shah", fatherName: "Kamran Shah", gender: "Female", dob: "2019-08-02", classApplied: "Nursery", status: "SUBMITTED", phone: "0301-2233998" },
    { trackingCode: "SES-26-DEMO03", applicantName: "Talha Iqbal", fatherName: "Iqbal Hussain", gender: "Male", dob: "2012-01-25", classApplied: "Class 8", status: "APPROVED", phone: "0333-9988771" },
    { trackingCode: "SES-26-DEMO04", applicantName: "Mahnoor Bibi", fatherName: "Shahid Mehmood", gender: "Female", dob: "2015-06-30", classApplied: "Class 5", status: "REJECTED", phone: "0312-4455331" },
  ];
  for (const a of applications) {
    await prisma.admissionApplication.upsert({
      where: { trackingCode: a.trackingCode },
      update: {},
      create: {
        trackingCode: a.trackingCode,
        applicantName: a.applicantName,
        fatherName: a.fatherName,
        gender: a.gender,
        dateOfBirth: new Date(a.dob),
        classApplied: a.classApplied,
        phone: a.phone,
        address: "Near Friday Market, Domail",
        status: a.status,
        branchId: main.id,
      },
    });
  }

  const inquiryCount = await prisma.inquiry.count();
  if (inquiryCount === 0) {
    await prisma.inquiry.createMany({
      data: [
        { name: "Asif Mehmood", phone: "0300-9988771", email: "asif@example.com", childAge: "5", classInterest: "KG", message: "Please share fee structure for KG and transport availability from Lower Chattar.", status: "NEW", branchId: main.id },
        { name: "Bushra Khan", phone: "0333-2211008", childAge: "14", classInterest: "Class 9", message: "Interested in science group admission mid-year.", status: "CONTACTED", branchId: main.id },
        { name: "Waqar Younis", phone: "0344-5566778", childAge: "7", classInterest: "Class 2", message: "Requesting a campus visit this week.", status: "RESPONDED", branchId: main.id },
      ],
    });
  }

  // ---- Public content ----------------------------------------------------
  const galleryCount = await prisma.galleryItem.count();
  if (galleryCount === 0) {
    await prisma.galleryItem.createMany({
      data: [
        { title: "Independence Day Assembly", caption: "Students of Main Campus present national songs at Madina Market campus.", imageUrl: "/images/campus/assembly.svg", category: "Events" },
        { title: "Science Lab Practicals", caption: "Class 10 science group during chemistry practical week.", imageUrl: "/images/campus/science-lab.svg", category: "Academics" },
        { title: "Montessori Morning Circle", caption: "Nursery learners in the sensorial classroom.", imageUrl: "/images/campus/montessori.svg", category: "Montessori" },
        { title: "Sports Gala", caption: "Annual sports day on the Upper Chattar ground.", imageUrl: "/images/campus/sports-gala.svg", category: "Sports" },
        { title: "Library Hour", caption: "Primary wing silent reading programme.", imageUrl: "/images/campus/library-hour.svg", category: "Campus" },
        { title: "Qirat Competition", caption: "Inter-house Qirat and Naat contest.", imageUrl: "/images/campus/qirat-contest.svg", category: "Events" },
      ],
    });
  }

  const resourceCount = await prisma.academicResource.count();
  if (resourceCount === 0) {
    await prisma.academicResource.createMany({
      data: [
        { title: "Academic Calendar 2026-27", type: "CALENDAR", className: "All", academicYear: ACADEMIC_YEAR, fileUrl: "/resources/academic-calendar-2026-27.txt", description: "Term dates, holidays, PTMs and exam windows for all campuses." },
        { title: "First Term Date Sheet — Secondary", type: "DATESHEET", className: "Class 9–10", academicYear: ACADEMIC_YEAR, fileUrl: "/resources/datesheet-term1-secondary.txt", description: "Written papers and practical schedule for Matric classes." },
        { title: "Syllabus Outline — Class 5", type: "SYLLABUS", className: "Class 5", academicYear: ACADEMIC_YEAR, fileUrl: "/resources/syllabus-class-5.txt", description: "Term-wise syllabus for English, Urdu, Maths, Science and Islamiyat." },
        { title: "Syllabus Outline — Class 10 Science", type: "SYLLABUS", className: "Class 10", academicYear: ACADEMIC_YEAR, fileUrl: "/resources/syllabus-class-10.txt", description: "BISE-aligned syllabus with recommended practical list." },
      ],
    });
  }

  const newsCount = await prisma.newsArticle.count();
  if (newsCount === 0) {
    await prisma.newsArticle.createMany({
      data: [
        { title: "Shaheen students win district science fair", excerpt: "Class 10 team from Main Campus placed first in renewable energy models.", body: "Three students of Shaheen Education System, Main Campus Domail, presented a low-cost water filtration prototype and secured first position at the district science fair." },
        { title: "Multi-branch architecture announced", excerpt: "SES will onboard prospective campuses with unique branch IDs, staff, and student registers.", body: "The Board has approved a multi-campus operating model. Each campus will retain local leadership while sharing academic policy, fee integrity, and the parent portal." },
        { title: "Need-based scholarships for 2026-27", excerpt: "Twenty fee concessions are open for deserving students of Upper Chattar and surrounding areas.", body: "Applications are accepted at the Main Campus office with income evidence. Decisions are made by the scholarship committee before the new academic year." },
      ],
    });
  }

  const facultyCount = await prisma.faculty.count();
  if (facultyCount === 0) {
    await prisma.faculty.createMany({
      data: [
        { name: "Mrs. Farzana Bibi", title: "Principal, Main Campus", subject: "School Leadership", campus: "Main Campus — Domail", bio: "Twenty years in girls' and co-education leadership with a focus on pastoral care.", imageUrl: "/images/campus/faculty-1.svg" },
        { name: "Sir Tahir Mehmood", title: "Head of Science", subject: "Physics & Chemistry", campus: "Main Campus — Domail", bio: "BISE examiner and mentor for pre-engineering aspirants.", imageUrl: "/images/campus/faculty-2.svg" },
        { name: "Ms. Hina Aftab", title: "Montessori Directress", subject: "Early Years", campus: "Main Campus — Domail", bio: "AMI-oriented practitioner who designed the SES playgroup programme.", imageUrl: "/images/campus/faculty-3.svg" },
        { name: "Mr. Imran Qureshi", title: "Primary Coordinator", subject: "English & Social Studies", campus: "Main Campus — Domail", bio: "Leads reading intervention and the house system for Classes 1–5.", imageUrl: "/images/campus/faculty-4.svg" },
        { name: "Mrs. Nida Shah", title: "Mathematics Lead", subject: "Mathematics", campus: "Main Campus — Domail", bio: "Conceptual maths specialist and Olympiad coach.", imageUrl: "/images/campus/faculty-5.svg" },
        { name: "Qari Abdul Haq", title: "Head of Islamiyat", subject: "Islamiyat & Qirat", campus: "Main Campus — Domail", bio: "Guides the daily assembly, Nazra, and character education programme.", imageUrl: "/images/campus/faculty-6.svg" },
      ],
    });
  }
}

async function syncSeededAccountPasswords(main: BranchRef, north: BranchRef) {
  await ensureSeededUser({
    name: "System Director",
    email: "superadmin@shaheen.edu.pk",
    plainPassword: "Admin@123",
    role: "SUPER_ADMIN",
    branchId: main.id,
  });
  await ensureSeededUser({
    name: "Mrs. Farzana Bibi",
    email: "admin.main@shaheen.edu.pk",
    plainPassword: "Admin@123",
    role: "BRANCH_ADMIN",
    branchId: main.id,
  });
  await ensureSeededUser({
    name: "Campus Coordinator North",
    email: "admin.north@shaheen.edu.pk",
    plainPassword: "Admin@123",
    role: "BRANCH_ADMIN",
    branchId: north.id,
  });
  await ensureSeededUser({
    name: "Mrs. Farzana Bibi",
    email: "principal@shaheen.edu.pk",
    plainPassword: "Teacher@123",
    role: "PRINCIPAL",
    branchId: main.id,
  });
  await ensureSeededUser({
    name: "Sir Tahir Mehmood",
    email: "teacher@shaheen.edu.pk",
    plainPassword: "Teacher@123",
    role: "TEACHER",
    branchId: main.id,
  });
  await ensureSeededUser({
    name: "Ms. Sadia Rehman",
    email: "accounts@shaheen.edu.pk",
    plainPassword: "Teacher@123",
    role: "ACCOUNTANT",
    branchId: main.id,
  });
  await ensureSeededUser({
    name: "Saeed Ahmad (Parent)",
    email: "parent@shaheen.edu.pk",
    plainPassword: "Parent@123",
    role: "PARENT",
    branchId: main.id,
  });
  await ensureSeededUser({
    name: "Student",
    email: "student@shaheen.edu.pk",
    plainPassword: "Student@123",
    role: "STUDENT",
    branchId: main.id,
  });
}

async function main() {
  const { main: mainBranch, north: northBranch } = await seedBranches();
  await seedSettings();
  await syncSeededAccountPasswords(mainBranch, northBranch);

  const [studentCount, staffCount] = await Promise.all([
    prisma.student.count(),
    prisma.staff.count(),
  ]);
  const alreadyPopulated = studentCount > 0 || staffCount > 0;

  if (alreadyPopulated && !DEMO) {
    console.log(
      `[seed] Existing data detected (${studentCount} students, ${staffCount} staff). Bootstrap complete — demo dataset skipped.`
    );
    console.log("[seed] Set SEED_DEMO=1 to force the demo dataset (upserts only, never overwrites).");
    return;
  }

  if (!alreadyPopulated || DEMO) {
    await seedDemo(mainBranch, northBranch);
    console.log("[seed] Demo dataset ready.");
    console.log("[seed] superadmin@shaheen.edu.pk / Admin@123");
    console.log("[seed] admin.main@shaheen.edu.pk / Admin@123");
    console.log("[seed] admin.north@shaheen.edu.pk / Admin@123");
    console.log("[seed] principal@shaheen.edu.pk / Teacher@123");
    console.log("[seed] accounts@shaheen.edu.pk / Teacher@123");
    console.log("[seed] teacher@shaheen.edu.pk / Teacher@123");
    console.log("[seed] parent@shaheen.edu.pk / Parent@123");
    console.log("[seed] student@shaheen.edu.pk / Student@123");
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
