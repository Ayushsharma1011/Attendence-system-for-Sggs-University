import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  Download,
  Fingerprint,
  GraduationCap,
  LogOut,
  MapPin,
  Moon,
  Network,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  Users
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { college } from "./data/college";
import { api } from "./api";
import { getPublicConfig } from "./supabase";

type Role = "admin" | "student";

type User = {
  name: string;
  role: Role;
  email: string;
};

type NavSection = "Dashboard" | "Classes" | "Students" | "Mark Attendance" | "Attendance" | "Reports" | "Settings";

const attendanceTrend = [
  { day: "Mon", present: 182, late: 9 },
  { day: "Tue", present: 194, late: 11 },
  { day: "Wed", present: 176, late: 15 },
  { day: "Thu", present: 201, late: 8 },
  { day: "Fri", present: 188, late: 12 }
];

const classRows = [
  { name: "MCA 1st Semester", total: 52, marked: 47, mentor: "Dr. Jaspreet Kaur" },
  { name: "MCA 2nd Semester", total: 48, marked: 42, mentor: "Prof. Harmeet Singh" },
  { name: "BCA 1st Semester", total: 64, marked: 58, mentor: "Dr. Navjot Kaur" },
  { name: "BCA 2nd Semester", total: 56, marked: 49, mentor: "Prof. Arvinder Singh" }
];
const attendanceRows = [
  ["Amanpreet Kaur", "mca23001", "MCA 1st Semester", "09:12 AM", "Present"],
  ["Gurkirat Singh", "mca23002", "MCA 1st Semester", "09:38 AM", "Late"],
  ["Navdeep Kaur", "bca23007", "BCA 1st Semester", "09:08 AM", "Present"],
  ["Harnoor Singh", "bca23012", "BCA 2nd Semester", "-", "Absent"]
];
const studentHistory = [
  { day: "Today", time: "09:12 AM", out: "Pending", hours: "-", status: "Present" },
  { day: "Yesterday", time: "09:06 AM", out: "03:54 PM", hours: "6.8h", status: "Present" },
  { day: "29 May 2026", time: "09:18 AM", out: "04:02 PM", hours: "6.7h", status: "Present" },
  { day: "28 May 2026", time: "09:42 AM", out: "03:48 PM", hours: "6.1h", status: "Late" }
];

const adminNavItems = [
  { label: "Dashboard", Icon: BarChart3 },
  { label: "Classes", Icon: BookOpen },
  { label: "Students", Icon: Users },
  { label: "Attendance", Icon: CalendarDays },
  { label: "Reports", Icon: Download },
  { label: "Settings", Icon: Settings }
] satisfies { label: NavSection; Icon: typeof BarChart3 }[];

const studentNavItems = [
  { label: "Dashboard", Icon: BarChart3 },
  { label: "Mark Attendance", Icon: CheckCircle2 },
  { label: "Attendance", Icon: CalendarDays },
  { label: "Reports", Icon: Download },
  { label: "Settings", Icon: Settings }
] satisfies { label: NavSection; Icon: typeof BarChart3 }[];

export function App() {
  const [dark, setDark] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role>("admin");
  const [message, setMessage] = useState("");
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);

  const shellClass = dark ? "dark app-shell text-zinc-50" : "app-shell text-ink";

  useEffect(() => {
    getPublicConfig()
      .then((config) => setSupabaseConfigured(config.supabase.configured))
      .catch(() => setSupabaseConfigured(false));
  }, []);

  async function login() {
    const fallbackUser = role === "admin"
      ? { name: "SGGSWU Admin", role, email: "admin@sggswu.edu.in" }
      : { name: "Amanpreet Kaur", role, email: "amanpreet.mca@sggswu.edu.in" };

    try {
      const identifier = role === "admin" ? "admin@sggswu.edu.in" : "mca23001";
      const password = role === "admin" ? "Admin@12345" : "Student@123";
      const { data } = await api.post("/auth/login", { identifier, password });
      localStorage.setItem("sggs_token", data.token);
      setUser(data.user);
    } catch {
      setUser(fallbackUser);
      setMessage("Demo mode active. Connect backend and database for live authentication.");
    }
  }

  async function punch(type: "punch-in" | "punch-out") {
    setMessage("Requesting GPS permission...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude, accuracy } = pos.coords;
          const { data } = await api.post(`/attendance/${type}`, { latitude, longitude, accuracy });
          setMessage(data.message);
        } catch (error: any) {
          setMessage(error.response?.data?.message ?? "Attendance request failed.");
        }
      },
      () => setMessage("Location permission is required to mark attendance."),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <main className={shellClass}>
      <div className="min-h-screen">
        <header className="site-header">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="brand-mark">
                <GraduationCap size={23} />
              </div>
              <div>
                <p className="text-sm font-semibold">{college.systemName}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{college.address}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-full border border-white/50 bg-white/50 px-3 py-2 text-xs font-semibold text-campus backdrop-blur md:flex dark:border-white/10 dark:bg-white/10 dark:text-emerald-300">
                <Database size={15} />
                {supabaseConfigured ? "Supabase Connected" : "Add Backend Supabase Keys"}
              </div>
              <button className="icon-button" onClick={() => setDark(!dark)} title="Toggle dark mode">
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              {user && (
                <button className="icon-button" onClick={() => setUser(null)} title="Log out">
                  <LogOut size={18} />
                </button>
              )}
            </div>
          </div>
        </header>

        {!user ? (
          <LoginPanel role={role} setRole={setRole} login={login} />
        ) : (
          <Dashboard user={user} message={message} punch={punch} />
        )}
      </div>
    </main>
  );
}

function LoginPanel({ role, setRole, login }: { role: Role; setRole: (role: Role) => void; login: () => void }) {
  return (
    <section className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="hero-card relative min-h-[640px] overflow-hidden text-white">
        <img src={college.heroImage} alt="SGGSWU campus" className="absolute inset-0 h-full w-full object-cover opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-emerald-950/20" />
        <div className="relative flex h-full flex-col justify-between p-6 sm:p-10">
          <div className="flex flex-wrap gap-2">
            <span className="hero-badge"><Fingerprint size={15} /> Biometric-ready flow</span>
            <span className="hero-badge"><MapPin size={15} /> Campus geofence</span>
            <span className="hero-badge"><Network size={15} /> Network verified</span>
          </div>
          <div>
          <p className="mb-3 max-w-xl text-sm uppercase text-saffron">Smart campus attendance</p>
          <h1 className="max-w-3xl text-4xl font-bold leading-tight sm:text-6xl">{college.name}</h1>
          <p className="mt-4 max-w-2xl text-base text-white/85">{college.overview}</p>
          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            <div className="glass-chip"><span>188</span> present today</div>
            <div className="glass-chip"><span>12</span> late arrivals</div>
            <div className="glass-chip"><span>50m</span> geofence radius</div>
          </div>
          </div>
        </div>
      </div>

      <div className="glass-panel self-start p-6 lg:sticky lg:top-24">
        <div className="mb-5">
          <p className="text-sm text-campus dark:text-emerald-300">{college.helpline} | {college.mobile}</p>
          <h2 className="mt-2 text-2xl font-semibold">Attendance Portal</h2>
        </div>
        <div className="segmented mb-5 grid grid-cols-2 p-1">
          {(["admin", "student"] as Role[]).map((item) => (
            <button key={item} onClick={() => setRole(item)} className={`rounded px-3 py-2 text-sm font-medium capitalize transition ${role === item ? "bg-white text-campus shadow dark:bg-zinc-950 dark:text-emerald-300" : "text-zinc-600 hover:text-ink dark:text-zinc-300 dark:hover:text-white"}`}>
              {item}
            </button>
          ))}
        </div>
        <label className="label">{role === "admin" ? "Admin ID" : "Roll Number"}</label>
        <input className="input" value={role === "admin" ? "admin@sggswu.edu.in" : "mca23001"} readOnly />
        <label className="label">Password</label>
        <input className="input" type="password" value={role === "admin" ? "Admin@12345" : "Student@123"} readOnly />
        <button onClick={login} className="primary-button mt-5 flex w-full items-center justify-center gap-2">
          <ShieldCheck size={18} /> Continue
        </button>
        <div className="mt-6 grid gap-3">
          <RolePreviewCard activeRole={role} />
        </div>
        <div className="info-panel mt-6">
          <Database size={16} className="mr-2 inline text-campus" />
          Supabase is ready. Add your project URL, anon key, service role key, and pooled database URL in `backend/.env`.
        </div>
      </div>
    </section>
  );
}

function RolePreviewCard({ activeRole }: { activeRole: Role }) {
  const items = activeRole === "admin"
    ? [
        ["Live roll call", "Class-wise status and late marks"],
        ["Student records", "Manage classes and enrolled students"],
        ["Security controls", "Geofence, network, and device policy"]
      ]
    : [
        ["One-tap punch", "Check in and check out from campus"],
        ["Daily status", "Today, monthly percentage, and hours"],
        ["History", "Recent attendance timeline"]
      ];

  return (
    <>
      {items.map(([title, detail]) => (
        <div key={title} className="preview-row">
          <CheckCircle2 size={17} />
          <div>
            <p className="font-semibold">{title}</p>
            <p>{detail}</p>
          </div>
        </div>
      ))}
    </>
  );
}

function Dashboard({
  user,
  message,
  punch
}: {
  user: User;
  message: string;
  punch: (type: "punch-in" | "punch-out") => void;
}) {
  const [activeSection, setActiveSection] = useState<NavSection>("Dashboard");
  const navItems = user.role === "admin" ? adminNavItems : studentNavItems;
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "short", year: "numeric" });
  const timeLabel = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="mx-auto grid max-w-7xl gap-5 px-4 py-6 lg:grid-cols-[248px_1fr]">
      <aside className="glass-panel sidebar-panel p-4">
        <div className="mb-4 border-b border-white/40 pb-4 dark:border-white/10">
          <p className="text-xs font-semibold uppercase text-zinc-500 dark:text-zinc-400">{user.role} area</p>
          <p className="mt-1 text-sm font-semibold">{user.email}</p>
        </div>
        {navItems.map(({ label, Icon }) => (
          <button
            key={label}
            onClick={() => setActiveSection(label as NavSection)}
            className={`nav-button ${activeSection === label ? "nav-button-active" : ""}`}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </aside>

      <div className="space-y-5">
        <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
          <section className="glass-panel dashboard-hero p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">{user.role === "admin" ? "Admin dashboard" : "Student dashboard"}</p>
                <h2 className="text-3xl font-semibold">{user.name}</h2>
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  <span className="soft-chip"><CalendarDays size={15} /> {dateLabel}</span>
                  <span className="soft-chip"><Clock3 size={15} /> {timeLabel}</span>
                </div>
              </div>
              <div className="status-pill">
                <MapPin size={17} /> {college.coordinates.radius}m campus geofence
              </div>
            </div>
            <Stats role={user.role} />
          </section>

          {user.role === "student" ? (
            <StudentPunchPanel message={message} punch={punch} />
          ) : (
            <AdminControlPanel />
          )}
        </div>

        <Workspace role={user.role} activeSection={activeSection} message={message} punch={punch} />
      </div>
    </section>
  );
}

function AdminControlPanel() {
  return (
    <section className="glass-panel p-5 ops-panel">
      <h3 className="mb-4 text-lg font-semibold">Admin Control</h3>
      <div className="grid gap-3 text-sm">
        <div className="control-row">
          <span><UserCheck size={17} /> Present</span>
          <strong>188</strong>
        </div>
        <div className="control-row">
          <span><AlertTriangle size={17} /> Late marks</span>
          <strong>12</strong>
        </div>
        <div className="control-row">
          <span><Activity size={17} /> Live classes</span>
          <strong>4</strong>
        </div>
      </div>
    </section>
  );
}

function StudentPunchPanel({
  message,
  punch
}: {
  message: string;
  punch: (type: "punch-in" | "punch-out") => void;
}) {
  return (
    <section className="glass-panel punch-panel p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Today status</p>
          <h3 className="text-xl font-semibold">Present</h3>
        </div>
        <div className="attendance-ring">86%</div>
      </div>
      <div className="check-timeline">
        <div><span /> Punch In <strong>09:12 AM</strong></div>
        <div><span /> Punch Out <strong>Pending</strong></div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={() => punch("punch-in")} className="action-button bg-campus"><CheckCircle2 size={18} /> Punch In</button>
        <button onClick={() => punch("punch-out")} className="action-button bg-brick"><LogOut size={18} /> Punch Out</button>
      </div>
      {message && <p className="notice mt-4">{message}</p>}
    </section>
  );
}

function Stats({ role }: { role: Role }) {
  const stats: { value: string; label: string; Icon: LucideIcon }[] = role === "admin"
    ? [
        { value: "8300+", label: "Students", Icon: Users },
        { value: "4", label: "Active Classes", Icon: BookOpen },
        { value: "188", label: "Present Today", Icon: UserCheck },
        { value: "12", label: "Late Marks", Icon: AlertTriangle }
      ]
    : [
        { value: "86%", label: "Attendance", Icon: Activity },
        { value: "Present", label: "Today", Icon: CheckCircle2 },
        { value: "9:12 AM", label: "Punch In", Icon: Clock3 },
        { value: "6.8h", label: "Avg Hours", Icon: CalendarDays }
      ];
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-4">
      {stats.map(({ value, label, Icon }) => (
        <div key={label} className="stat-card">
          <div className="stat-icon"><Icon size={18} /></div>
          <p className="mt-3 text-2xl font-semibold">{value}</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{label}</p>
        </div>
      ))}
    </div>
  );
}

function Workspace({
  role,
  activeSection,
  message,
  punch
}: {
  role: Role;
  activeSection: NavSection;
  message: string;
  punch: (type: "punch-in" | "punch-out") => void;
}) {
  if (activeSection === "Reports") return <Charts />;
  if (activeSection === "Settings") return role === "admin" ? <SettingsWorkspace /> : <StudentSettingsWorkspace />;
  if (activeSection === "Mark Attendance") return <StudentPunchPanel message={message} punch={punch} />;
  if (activeSection === "Classes") return role === "admin" ? <ClassesWorkspace /> : <StudentWorkspace />;
  if (activeSection === "Students") return role === "admin" ? <StudentsWorkspace /> : <StudentWorkspace />;
  if (activeSection === "Attendance") return role === "admin" ? <AdminAttendanceWorkspace /> : <StudentWorkspace />;
  return role === "admin" ? <AdminWorkspace /> : <StudentWorkspace />;
}

function AdminWorkspace() {
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <AdminAttendanceWorkspace />
      <Charts />
    </div>
  );
}

function AdminAttendanceWorkspace() {
  return (
    <section className="glass-panel p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">Live Attendance</h3>
          <div className="flex gap-2">
            <button className="icon-button" title="Search"><Search size={17} /></button>
            <button className="icon-button" title="Add student"><Plus size={17} /></button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-zinc-500">
              <tr><th>Name</th><th>Roll No.</th><th>Class</th><th>Punch In</th><th>Status</th></tr>
            </thead>
            <tbody>
              {attendanceRows.map((row) => (
                <tr key={row.join("-")} className="table-row">
                  {row.map((cell, index) => (
                    <td key={cell} className="py-3">
                      {index === 4 ? <StatusBadge status={cell} /> : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <SettingsPanel
            title="Geofence Settings"
            rows={["Latitude: 30.6430", "Longitude: 76.3976", "Radius: 50 meters"]}
          />
          <SettingsPanel
            title="Network Settings"
            rows={["Allowed IP: 10.20.0.0/16", "VPN: 198.51.100.20", "Gateway: SGGSWU-GATEWAY-01"]}
          />
          <SettingsPanel
            title="Security Settings"
            rows={["VPN detection enabled", "Proxy detection enabled", "Device restrictions enabled"]}
          />
        </div>
      </section>
  );
}

function ClassesWorkspace() {
  return (
    <section className="glass-panel p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-semibold">Classes</h3>
        <button className="primary-button flex items-center gap-2 px-4"><Plus size={17} /> Add Class</button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {classRows.map((classItem) => (
          <div key={classItem.name} className="class-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{classItem.name}</p>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{classItem.mentor}</p>
              </div>
              <span className="status-pill">{classItem.marked}/{classItem.total}</span>
            </div>
            <div className="progress-track mt-4"><span style={{ width: `${Math.round((classItem.marked / classItem.total) * 100)}%` }} /></div>
          </div>
        ))}
      </div>
    </section>
  );
}

function StudentsWorkspace() {
  return (
    <section className="glass-panel p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-semibold">Students</h3>
        <button className="primary-button flex items-center gap-2 px-4"><Plus size={17} /> Add Student</button>
      </div>
      <div className="grid gap-3">
        {attendanceRows.slice(0, 3).map(([name, roll, className]) => (
          <div key={roll} className="history-item flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{name}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{roll} | {className}</p>
            </div>
            <span className="status-pill">Active</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function SettingsWorkspace() {
  return (
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">Admin Settings</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <SettingsPanel title="Geofence Settings" rows={["Latitude: 30.6430", "Longitude: 76.3976", "Radius: 50 meters"]} />
        <SettingsPanel title="Network Settings" rows={["Allowed IP ranges", "Campus VPN endpoints", "Trusted gateway IDs"]} />
        <SettingsPanel title="Supabase Backend" rows={["Postgres schema ready", "Service role key on API only", "Anon key on frontend only"]} />
      </div>
    </section>
  );
}

function StudentSettingsWorkspace() {
  return (
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">Student Profile</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <SettingsPanel title="Account" rows={["Roll No: mca23001", "Class: MCA 1st Semester", "Status: Active"]} />
        <SettingsPanel title="Attendance Rules" rows={["Campus GPS required", "One active device", "Punch in before 09:30"]} />
        <SettingsPanel title="Help" rows={[college.helpline, college.mobile, college.website]} />
      </div>
    </section>
  );
}

function SettingsPanel({ title, rows }: { title: string; rows: string[] }) {
  return (
    <div className="mini-panel">
      <h4 className="text-sm font-semibold">{title}</h4>
      <div className="mt-2 space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
        {rows.map((row) => <p key={row}>{row}</p>)}
      </div>
    </div>
  );
}

function StudentWorkspace() {
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <section className="glass-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Attendance History</h3>
          <span className="status-pill"><Activity size={16} /> Monthly 86%</span>
        </div>
        <div className="grid gap-3">
          {studentHistory.map((item) => (
            <div key={item.day} className="history-item attendance-history-row">
              <div>
                <p className="font-semibold">{item.day}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.time} - {item.out} | {item.hours}</p>
              </div>
              <StatusBadge status={item.status} />
            </div>
          ))}
        </div>
      </section>
      <Charts />
    </div>
  );
}

function Charts() {
  const pieData = useMemo(() => [{ name: "Present", value: 86 }, { name: "Absent", value: 14 }], []);
  return (
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">Reports</h3>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={attendanceTrend}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="day" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="present" fill="#1f7a55" radius={[4, 4, 0, 0]} />
            <Bar dataKey="late" fill="#d89222" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-5 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={pieData} dataKey="value" innerRadius={45} outerRadius={70}>
              <Cell fill="#1f7a55" />
              <Cell fill="#d89222" />
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="info-panel mt-4">
        <Network size={16} className="mr-2 inline" />
        Public IP ranges, VPN endpoints, trusted gateways, device restrictions, and the 30.6430, 76.3976 campus geofence are configurable from settings.
      </div>
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase();
  return <span className={`status-badge status-${key}`}>{status}</span>;
}
