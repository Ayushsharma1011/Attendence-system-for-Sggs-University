import { useEffect, useState } from "react";
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  GraduationCap,
  LogOut,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  UserCog
} from "lucide-react";
import { college } from "./data/college";
import { api } from "./api";
import { getPublicConfig } from "./supabase";

type Role = "admin" | "student";

type User = {
  id: string;
  name: string;
  role: Role;
  email: string;
};

type AttendanceRecord = {
  attendance_date: string;
  punch_in: string | null;
  punch_out: string | null;
  total_hours: number | null;
  status: string;
  network_verification_status: string;
};

type LoginForm = {
  identifier: string;
  password: string;
};

type SignupForm = {
  name: string;
  email: string;
  rollNumber: string;
  password: string;
  course: string;
  classSection: string;
};

const emptyLoginForm = { identifier: "", password: "" };
const emptySignupForm = { name: "", email: "", rollNumber: "", password: "", course: "Full Stack", classSection: "" };
const courseOptions = ["Full Stack", "Digital Marketing", "Data Science", "AI ML", "Graphic Design"];

export function App() {
  const [dark, setDark] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loginRole, setLoginRole] = useState<Role>("student");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [loginForm, setLoginForm] = useState<LoginForm>(emptyLoginForm);
  const [signupForm, setSignupForm] = useState<SignupForm>(emptySignupForm);
  const [message, setMessage] = useState("");
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const shellClass = dark ? "dark app-shell text-zinc-50" : "app-shell text-ink";

  useEffect(() => {
    getPublicConfig()
      .then((config) => setSupabaseConfigured(config.supabase.configured))
      .catch(() => setSupabaseConfigured(false));
  }, []);

  useEffect(() => {
    if (user?.role !== "student") return;

    setLoadingHistory(true);
    api.get<AttendanceRecord[]>("/attendance/history")
      .then(({ data }) => setAttendanceHistory(data))
      .catch(() => setAttendanceHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [user]);

  async function login() {
    try {
      setMessage("");
      const { data } = await api.post("/auth/login", loginForm);
      localStorage.setItem("sggs_token", data.token);
      setUser(data.user);
      setLoginForm(emptyLoginForm);
    } catch (error: any) {
      localStorage.removeItem("sggs_token");
      setUser(null);
      setMessage(error.response?.data?.message ?? "Login failed. Check your credentials.");
    }
  }

  async function signup() {
    try {
      setMessage("");
      const { data } = await api.post("/auth/student/signup", {
        ...signupForm,
        classSection: signupForm.classSection || undefined
      });
      localStorage.setItem("sggs_token", data.token);
      setUser(data.user);
      setSignupForm(emptySignupForm);
      setMessage(data.rollNumber ? `Account created. You can login with ${data.rollNumber} or your email.` : "Account created.");
    } catch (error: any) {
      localStorage.removeItem("sggs_token");
      setUser(null);
      setMessage(error.response?.data?.message ?? "Signup failed. Check your details.");
    }
  }

  function logout() {
    localStorage.removeItem("sggs_token");
    setUser(null);
    setAttendanceHistory([]);
    setMessage("");
  }

  async function punch(type: "punch-in" | "punch-out") {
    setMessage("Requesting GPS permission...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude, accuracy } = pos.coords;
          const { data } = await api.post(`/attendance/${type}`, { latitude, longitude, accuracy });
          setMessage(data.message);
          const history = await api.get<AttendanceRecord[]>("/attendance/history");
          setAttendanceHistory(history.data);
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
                {supabaseConfigured ? "Supabase Connected" : "Connect Supabase"}
              </div>
              {!user && (
                <button
                  className="icon-button"
                  onClick={() => {
                    setLoginRole(loginRole === "admin" ? "student" : "admin");
                    setAuthMode("login");
                    setLoginForm(emptyLoginForm);
                    setSignupForm(emptySignupForm);
                    setMessage("");
                  }}
                  title={loginRole === "admin" ? "Student login" : "Admin login"}
                >
                  <UserCog size={18} />
                </button>
              )}
              <button className="icon-button" onClick={() => setDark(!dark)} title="Toggle dark mode">
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              {user && (
                <button className="icon-button" onClick={logout} title="Log out">
                  <LogOut size={18} />
                </button>
              )}
            </div>
          </div>
        </header>

        {!user ? (
          <LoginPanel
            role={loginRole}
            mode={authMode}
            form={loginForm}
            signupForm={signupForm}
            message={message}
            onChange={setLoginForm}
            onSignupChange={setSignupForm}
            onSubmit={login}
            onSignup={signup}
            onModeChange={setAuthMode}
          />
        ) : user.role === "student" ? (
          <StudentDashboard
            user={user}
            message={message}
            history={attendanceHistory}
            loadingHistory={loadingHistory}
            punch={punch}
          />
        ) : (
          <AdminDashboard user={user} />
        )}
      </div>
    </main>
  );
}

function LoginPanel({
  role,
  mode,
  form,
  signupForm,
  message,
  onChange,
  onSignupChange,
  onSubmit,
  onSignup,
  onModeChange
}: {
  role: Role;
  mode: "login" | "signup";
  form: LoginForm;
  signupForm: SignupForm;
  message: string;
  onChange: (form: LoginForm) => void;
  onSignupChange: (form: SignupForm) => void;
  onSubmit: () => void;
  onSignup: () => void;
  onModeChange: (mode: "login" | "signup") => void;
}) {
  const isAdmin = role === "admin";
  const isSignup = !isAdmin && mode === "signup";

  return (
    <section className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="hero-card relative min-h-[620px] overflow-hidden text-white">
        <img src={college.heroImage} alt="SGGSWU campus" className="absolute inset-0 h-full w-full object-cover opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-emerald-950/20" />
        <div className="relative flex h-full flex-col justify-between p-6 sm:p-10">
          <div className="flex flex-wrap gap-2">
            <span className="hero-badge"><MapPin size={15} /> Campus geofence</span>
            <span className="hero-badge"><Clock3 size={15} /> Live punch status</span>
            <span className="hero-badge"><ShieldCheck size={15} /> Device verified</span>
          </div>
          <div>
            <p className="mb-3 max-w-xl text-sm uppercase text-saffron">Student attendance portal</p>
            <h1 className="max-w-3xl text-4xl font-bold leading-tight sm:text-6xl">Mark attendance from campus</h1>
            <p className="mt-4 max-w-2xl text-base text-white/85">
              Sign in with your roll number, allow location, and record your punch in or punch out securely.
            </p>
          </div>
        </div>
      </div>

      <div className="glass-panel self-start p-6 lg:sticky lg:top-24">
        <div className="mb-5">
          <p className="text-sm text-campus dark:text-emerald-300">{isAdmin ? "Admin access" : "Student access"}</p>
          <h2 className="mt-2 text-2xl font-semibold">{isAdmin ? "Admin Login" : isSignup ? "Student Signup" : "Student Login"}</h2>
        </div>
        {!isSignup ? (
          <>
            <label className="label">{isAdmin ? "Admin Email" : "Roll Number or Email"}</label>
            <input
              className="input"
              value={form.identifier}
              onChange={(event) => onChange({ ...form, identifier: event.target.value })}
              placeholder={isAdmin ? "admin@college.edu" : "Enter roll number or email"}
            />
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={(event) => onChange({ ...form, password: event.target.value })}
              placeholder="Enter password"
            />
            <button onClick={onSubmit} className="primary-button mt-5 flex w-full items-center justify-center gap-2">
              <ShieldCheck size={18} /> Continue
            </button>
          </>
        ) : (
          <>
            <label className="label">Full Name</label>
            <input
              className="input"
              value={signupForm.name}
              onChange={(event) => onSignupChange({ ...signupForm, name: event.target.value })}
              placeholder="Enter student name"
            />
            <label className="label">Email</label>
            <input
              className="input"
              value={signupForm.email}
              onChange={(event) => onSignupChange({ ...signupForm, email: event.target.value })}
              placeholder="Enter real email"
            />
            <label className="label">Roll Number</label>
            <input
              className="input"
              value={signupForm.rollNumber}
              onChange={(event) => onSignupChange({ ...signupForm, rollNumber: event.target.value })}
              placeholder="Enter roll number"
            />
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              value={signupForm.password}
              onChange={(event) => onSignupChange({ ...signupForm, password: event.target.value })}
              placeholder="Create password"
            />
            <label className="label">Course</label>
            <select
              className="input"
              value={signupForm.course}
              onChange={(event) => onSignupChange({ ...signupForm, course: event.target.value })}
            >
              {courseOptions.map((course) => <option key={course}>{course}</option>)}
            </select>
            <label className="label">Class / Section</label>
            <input
              className="input"
              value={signupForm.classSection}
              onChange={(event) => onSignupChange({ ...signupForm, classSection: event.target.value })}
              placeholder="Optional"
            />
            <button onClick={onSignup} className="primary-button mt-5 flex w-full items-center justify-center gap-2">
              <ShieldCheck size={18} /> Create Student Account
            </button>
          </>
        )}
        {!isAdmin && (
          <button
            className="mt-4 text-sm font-semibold text-campus dark:text-emerald-300"
            onClick={() => {
              onModeChange(isSignup ? "login" : "signup");
              onChange(emptyLoginForm);
              onSignupChange(emptySignupForm);
            }}
          >
            {isSignup ? "Already registered? Login" : "New student? Create account"}
          </button>
        )}
        {message && <p className="notice mt-4">{message}</p>}
        <div className="mt-6 grid gap-3">
          <div className="preview-row">
            <CheckCircle2 size={17} />
            <div>
              <p className="font-semibold">Ready for real records</p>
              <p>Dashboard values are loaded from the backend once you add attendance data.</p>
            </div>
          </div>
          <div className="preview-row">
            <MapPin size={17} />
            <div>
              <p className="font-semibold">Campus validation</p>
              <p>GPS, device, and network checks run through the API before marking attendance.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StudentDashboard({
  user,
  message,
  history,
  loadingHistory,
  punch
}: {
  user: User;
  message: string;
  history: AttendanceRecord[];
  loadingHistory: boolean;
  punch: (type: "punch-in" | "punch-out") => void;
}) {
  const latest = history[0];
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "short", year: "numeric" });
  const time = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="mx-auto grid max-w-7xl gap-5 px-4 py-6 xl:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <section className="glass-panel dashboard-hero p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">Student dashboard</p>
              <h2 className="text-3xl font-semibold">{user.name}</h2>
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <span className="soft-chip"><CalendarDays size={15} /> {today}</span>
                <span className="soft-chip"><Clock3 size={15} /> {time}</span>
              </div>
            </div>
            <div className="status-pill">
              <MapPin size={17} /> {college.coordinates.radius}m campus geofence
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <MetricCard label="Today Status" value={formatStatus(latest?.status)} Icon={CheckCircle2} />
            <MetricCard label="Punch In" value={formatTime(latest?.punch_in)} Icon={Clock3} />
            <MetricCard label="Punch Out" value={formatTime(latest?.punch_out)} Icon={LogOut} />
          </div>
        </section>

        <section className="glass-panel p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-semibold">Attendance History</h3>
            <span className="status-pill"><Activity size={16} /> Live data</span>
          </div>
          {loadingHistory ? (
            <EmptyState title="Loading attendance records" detail="Fetching your latest attendance history." />
          ) : history.length ? (
            <div className="grid gap-3">
              {history.map((item) => (
                <div key={`${item.attendance_date}-${item.punch_in ?? "empty"}`} className="history-item attendance-history-row">
                  <div>
                    <p className="font-semibold">{formatDate(item.attendance_date)}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatTime(item.punch_in)} - {formatTime(item.punch_out)} | {item.total_hours ?? "-"}h
                    </p>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No attendance records yet" detail="Your real attendance history will appear here after punching in." />
          )}
        </section>
      </div>

      <StudentPunchPanel message={message} latest={latest} punch={punch} />
    </section>
  );
}

function StudentPunchPanel({
  message,
  latest,
  punch
}: {
  message: string;
  latest?: AttendanceRecord;
  punch: (type: "punch-in" | "punch-out") => void;
}) {
  return (
    <section className="glass-panel punch-panel p-5">
      <div className="mb-4">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Attendance action</p>
        <h3 className="text-xl font-semibold">{formatStatus(latest?.status)}</h3>
      </div>
      <div className="check-timeline">
        <div><span /> Punch In <strong>{formatTime(latest?.punch_in)}</strong></div>
        <div><span /> Punch Out <strong>{formatTime(latest?.punch_out)}</strong></div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={() => punch("punch-in")} className="action-button bg-campus"><CheckCircle2 size={18} /> Punch In</button>
        <button onClick={() => punch("punch-out")} className="action-button bg-brick"><LogOut size={18} /> Punch Out</button>
      </div>
      {message && <p className="notice mt-4">{message}</p>}
    </section>
  );
}

function AdminDashboard({ user }: { user: User }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-6">
      <div className="glass-panel p-5">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Admin area</p>
        <h2 className="text-3xl font-semibold">{user.name}</h2>
        <div className="mt-5">
          <EmptyState
            title="Admin workspace is ready for real data"
            detail="Connect class, student, and attendance endpoints here as you start adding live records."
          />
        </div>
      </div>
    </section>
  );
}

function MetricCard({ label, value, Icon }: { label: string; value: string; Icon: typeof CheckCircle2 }) {
  return (
    <div className="stat-card">
      <div className="stat-icon"><Icon size={18} /></div>
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">{label}</p>
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mini-panel">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{detail}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase();
  return <span className={`status-badge status-${key}`}>{formatStatus(status)}</span>;
}

function formatStatus(status?: string | null) {
  if (!status) return "Not marked";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}
