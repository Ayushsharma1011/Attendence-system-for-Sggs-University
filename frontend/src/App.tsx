import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Database,
  Download,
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
  Users
} from "lucide-react";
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
  { day: "Mon", present: 182 },
  { day: "Tue", present: 194 },
  { day: "Wed", present: 176 },
  { day: "Thu", present: 201 },
  { day: "Fri", present: 188 }
];

const classRows = ["MCA 1st Semester", "MCA 2nd Semester", "BCA 1st Semester", "BCA 2nd Semester"];
const attendanceRows = [
  ["Amanpreet Kaur", "mca23001", "MCA 1st Semester", "09:12 AM", "Present"],
  ["Gurkirat Singh", "mca23002", "MCA 1st Semester", "09:38 AM", "Late"],
  ["Navdeep Kaur", "bca23007", "BCA 1st Semester", "09:08 AM", "Present"],
  ["Harnoor Singh", "bca23012", "BCA 2nd Semester", "-", "Absent"]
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
    <section className="mx-auto grid max-w-7xl gap-8 px-4 py-8 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="hero-card relative min-h-[620px] overflow-hidden text-white">
        <img src={college.heroImage} alt="SGGSWU campus" className="absolute inset-0 h-full w-full object-cover opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-emerald-950/20" />
        <div className="relative flex h-full flex-col justify-end p-6 sm:p-10">
          <p className="mb-3 max-w-xl text-sm uppercase tracking-[0.24em] text-saffron">Smart campus attendance</p>
          <h1 className="max-w-3xl text-4xl font-bold leading-tight sm:text-6xl">{college.name}</h1>
          <p className="mt-4 max-w-2xl text-base text-white/85">{college.overview}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {college.facilities.map((item) => (
              <div key={item} className="glass-chip">
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-panel self-start p-6">
        <div className="mb-5">
          <p className="text-sm text-campus dark:text-emerald-300">{college.helpline} | {college.mobile}</p>
          <h2 className="mt-2 text-2xl font-semibold">Sign in</h2>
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
        <div className="mt-6 grid gap-3 text-sm text-zinc-600 dark:text-zinc-300">
          {college.circulars.map((item) => <p key={item} className="border-l-2 border-saffron pl-3">{item}</p>)}
        </div>
        <div className="info-panel mt-6">
          <Database size={16} className="mr-2 inline text-campus" />
          Supabase is ready. Add your project URL, anon key, service role key, and pooled database URL in `backend/.env`.
        </div>
      </div>
    </section>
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

  return (
    <section className="mx-auto grid max-w-7xl gap-5 px-4 py-6 lg:grid-cols-[240px_1fr]">
      <aside className="glass-panel p-4">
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
        <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
          <section className="glass-panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">{user.role === "admin" ? "Admin dashboard" : "Student dashboard"}</p>
                <h2 className="text-3xl font-semibold">{user.name}</h2>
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
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">Admin Control</h3>
      <div className="grid gap-3">
        <div className="info-panel">
          <Users size={16} className="mr-2 inline text-campus" />
          Manage students, classes, reports, geofence, campus network, and device rules.
        </div>
        <SettingsPanel
          title="Today"
          rows={["188 students marked", "12 late arrivals", "4 classes active"]}
        />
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
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">Mark Attendance</h3>
      <div className="info-panel">
        <Network size={16} className="mr-2 inline text-campus" />
        GPS, campus geofence, device ID, and approved network checks run before attendance is saved.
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
  const stats = role === "admin"
    ? [["8300+", "Students"], ["4", "Active Classes"], ["188", "Present Today"], ["12", "Late Marks"]]
    : [["86%", "Attendance"], ["Present", "Today"], ["9:12 AM", "Punch In"], ["6.8h", "Avg Hours"]];
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-4">
      {stats.map(([value, label]) => (
        <div key={label} className="stat-card">
          <p className="text-2xl font-semibold">{value}</p>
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
                  {row.map((cell) => <td key={cell} className="py-3">{cell}</td>)}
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
        {classRows.map((className, index) => (
          <div key={className} className="mini-panel">
            <p className="font-semibold">{className}</p>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{42 + index * 8} students enrolled</p>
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
        <h3 className="mb-4 text-lg font-semibold">Attendance History</h3>
        <div className="grid gap-3">
          {["Today | Punch In 09:12 AM | Punch Out pending | Present", "Yesterday | 09:06 AM - 03:54 PM | 6.8 hours", "29 May 2026 | 09:18 AM - 04:02 PM | 6.7 hours"].map((item) => (
            <div key={item} className="history-item">{item}</div>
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
