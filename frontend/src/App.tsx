import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Database,
  Download,
  FileText,
  GraduationCap,
  Layers,
  LogOut,
  MapPin,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  TrendingUp,
  Users as UsersIcon,
  UserCog
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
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
  attendance_session: "morning" | "afternoon";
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

    if (window.location.pathname.startsWith("/admin")) {
      setLoginRole("admin");
      setAuthMode("login");
    }
  }, []);

  useEffect(() => {
    if (window.location.pathname.startsWith("/admin") && user && user.role !== "admin") {
      localStorage.removeItem("sggs_token");
      setUser(null);
      setMessage("Admin access is restricted.");
    }
  }, [user]);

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
    if (!navigator.geolocation) {
      console.warn("[attendance:punch] geolocation unsupported");
      setMessage("Location is not supported in this browser.");
      return;
    }

    setMessage("Requesting GPS permission...");
    console.info("[attendance:punch] requesting location", { type, hasToken: Boolean(localStorage.getItem("sggs_token")) });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude, accuracy } = pos.coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            console.warn("[attendance:punch] invalid coordinates", { latitude, longitude, accuracy });
            setMessage("Could not read valid latitude and longitude. Please try again.");
            return;
          }
          console.info("[attendance:punch] sending request", { type, latitude, longitude, accuracy });
          const { data } = await api.post(`/attendance/${type}`, { latitude, longitude, accuracy });
          console.info("[attendance:punch] success", { type, message: data.message });
          setMessage(data.message);
          const history = await api.get<AttendanceRecord[]>("/attendance/history");
          setAttendanceHistory(history.data);
        } catch (error: any) {
          console.error("[attendance:punch] request failed", {
            type,
            status: error.response?.status,
            message: error.response?.data?.message ?? error.message,
            response: error.response?.data
          });
          setMessage(error.response?.data?.message ?? error.message ?? "Attendance request failed. Please check your network and try again.");
        }
      },
      (error) => {
        console.warn("[attendance:punch] location failed", { code: error.code, message: error.message });
        const messages: Record<number, string> = {
          [error.PERMISSION_DENIED]: "Location permission is required to mark attendance.",
          [error.POSITION_UNAVAILABLE]: "Could not read your current location. Please try again.",
          [error.TIMEOUT]: "Location request timed out. Please try again."
        };
        setMessage(messages[error.code] ?? "Location permission is required to mark attendance.");
      },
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
                      {formatStatus(item.attendance_session)} | {formatTime(item.punch_in)} - {formatTime(item.punch_out)} | {item.total_hours ?? "-"}h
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

      <StudentPunchPanel message={message} history={history} latest={latest} punch={punch} />
    </section>
  );
}

function StudentPunchPanel({
  message,
  history,
  latest,
  punch
}: {
  message: string;
  history: AttendanceRecord[];
  latest?: AttendanceRecord;
  punch: (type: "punch-in" | "punch-out") => void;
}) {
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const morning = history.find((item) => item.attendance_date === todayKey && item.attendance_session === "morning");
  const afternoon = history.find((item) => item.attendance_date === todayKey && item.attendance_session === "afternoon");
  return (
    <section className="glass-panel punch-panel p-5">
      <div className="mb-4">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Attendance action</p>
        <h3 className="text-xl font-semibold">{formatStatus(latest?.status)}</h3>
      </div>
      <div className="check-timeline">
        <div><span /> Morning In <strong>{formatTime(morning?.punch_in)}</strong></div>
        <div><span /> Morning Out <strong>{formatTime(morning?.punch_out)}</strong></div>
        <div><span /> Afternoon In <strong>{formatTime(afternoon?.punch_in)}</strong></div>
        <div><span /> Afternoon Out <strong>{formatTime(afternoon?.punch_out)}</strong></div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={() => punch("punch-in")} className="action-button bg-campus"><CheckCircle2 size={18} /> Punch In</button>
        <button onClick={() => punch("punch-out")} className="action-button bg-brick"><LogOut size={18} /> Punch Out</button>
      </div>
      {message && <p className="notice mt-4">{message}</p>}
    </section>
  );
}

type AdminSection = "dashboard" | "students" | "attendance" | "analytics" | "reports" | "logs" | "settings";

type AdminStudent = {
  id: string;
  name: string;
  isBlocked?: boolean;
  rollNumber: string;
  registrationNumber: string;
  email: string;
  mobile: string;
  className: string;
  course: string;
  semester: string;
  profilePhotoUrl?: string | null;
};

type AdminAttendance = {
  id: string;
  studentId: string;
  name: string;
  roll_number: string;
  registration_number: string;
  class_name: string;
  attendance_date: string;
  attendance_session: "morning" | "afternoon";
  punch_in: string | null;
  punch_out: string | null;
  total_hours: number | null;
  status: string;
  public_ip: string | null;
  public_ipv4: string | null;
  latitude: number | null;
  longitude: number | null;
  distance_from_college: number | null;
  verification_method: "NETWORK_IP" | "GPS_LOCATION" | "NETWORK_AND_GPS" | null;
  device_identifier: string | null;
  network_verification_status: string;
  ip_address: string | null;
};

function AdminDashboard({ user }: { user: User }) {
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [dashboard, setDashboard] = useState<any>(null);
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [attendance, setAttendance] = useState<AdminAttendance[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [settingsData, setSettingsData] = useState<any>(null);
  const [adminMessage, setAdminMessage] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [attendanceRange, setAttendanceRange] = useState("monthly");
  const [editingStudent, setEditingStudent] = useState<AdminStudent | null>(null);
  const [studentForm, setStudentForm] = useState({
    name: "",
    rollNumber: "",
    registrationNumber: "",
    email: "",
    mobile: "",
    course: "MCA",
    semester: "1",
    profilePhotoUrl: "",
    password: "Student@123"
  });
  const [manualAttendance, setManualAttendance] = useState({
    studentId: "",
    attendanceSession: "morning",
    attendanceDate: new Date().toISOString().slice(0, 10),
    punchIn: "",
    punchOut: "",
    status: "present"
  });

  const navItems = [
    ["dashboard", BarChart3, "Dashboard"],
    ["students", UsersIcon, "Students"],
    ["attendance", ClipboardList, "Attendance"],
    ["analytics", TrendingUp, "Analytics"],
    ["reports", FileText, "Reports"],
    ["logs", Activity, "Activity Logs"],
    ["settings", Settings, "Settings"]
  ] as const;

  useEffect(() => {
    loadAdminData();
  }, []);

  useEffect(() => {
    if (section === "attendance") loadAttendance();
    if (section === "analytics") loadAnalytics();
    if (section === "logs") loadLogs();
    if (section === "settings") loadSettings();
  }, [section, attendanceRange]);

  async function loadAdminData() {
    try {
      setAdminMessage("");
      const [dash, studentList, records] = await Promise.all([
        api.get("/admin/dashboard"),
        api.get<AdminStudent[]>("/admin/students"),
        api.get<AdminAttendance[]>("/admin/attendance?range=monthly")
      ]);
      setDashboard(dash.data);
      setStudents(studentList.data);
      setAttendance(records.data);
      setManualAttendance((current) => ({ ...current, studentId: studentList.data[0]?.id ?? "" }));
    } catch (error: any) {
      setAdminMessage(error.response?.data?.message ?? "Admin data failed to load.");
    }
  }

  async function loadAttendance() {
    const { data } = await api.get<AdminAttendance[]>(`/admin/attendance?range=${attendanceRange}`);
    setAttendance(data);
  }

  async function loadAnalytics() {
    const { data } = await api.get("/admin/analytics");
    setAnalytics(data);
  }

  async function loadLogs() {
    const { data } = await api.get<any[]>("/admin/activity-logs");
    setLogs(data);
  }

  async function loadSettings() {
    const { data } = await api.get("/admin/settings");
    setSettingsData(data);
  }

  async function saveSettings() {
    try {
      await api.put("/admin/settings", {
        approvedPublicIp: settingsData.approved_public_ip,
        approvedPublicIps: asStringArray(settingsData.approved_public_ips).length
          ? asStringArray(settingsData.approved_public_ips)
          : [settingsData.approved_public_ip ?? "117.239.7.248"],
        geofenceLat: Number(settingsData.geofence_lat),
        geofenceLong: Number(settingsData.geofence_long),
        radiusMeters: Number(settingsData.radius_meters),
        exactLocationEnabled: Boolean(settingsData.exact_location_enabled),
        exactGeofenceLat: Number(settingsData.exact_geofence_lat ?? settingsData.geofence_lat),
        exactGeofenceLong: Number(settingsData.exact_geofence_long ?? settingsData.geofence_long),
        exactRadiusMeters: Number(settingsData.exact_radius_meters ?? 10),
        allowedIpRanges: asStringArray(settingsData.allowed_ip_ranges),
        vpnEndpoints: asStringArray(settingsData.vpn_endpoints),
        gatewayIdentifiers: asStringArray(settingsData.gateway_identifiers),
        securitySettings: settingsData.security_settings,
        punchInStart: settingsData.punch_in_start,
        punchInEnd: settingsData.punch_in_end,
        punchOutStart: settingsData.punch_out_start,
        punchOutEnd: settingsData.punch_out_end,
        morningPunchInStart: settingsData.morning_punch_in_start,
        morningPunchInEnd: settingsData.morning_punch_in_end,
        morningPunchOutStart: settingsData.morning_punch_out_start,
        morningPunchOutEnd: settingsData.morning_punch_out_end,
        afternoonPunchInStart: settingsData.afternoon_punch_in_start,
        afternoonPunchInEnd: settingsData.afternoon_punch_in_end,
        afternoonPunchOutStart: settingsData.afternoon_punch_out_start,
        afternoonPunchOutEnd: settingsData.afternoon_punch_out_end
      });
      setAdminMessage("Settings saved.");
      await loadSettings();
    } catch (error: any) {
      setAdminMessage(error.response?.data?.message ?? "Settings save failed.");
    }
  }

  function startEditStudent(student: AdminStudent) {
    setEditingStudent(student);
    setStudentForm({
      name: student.name,
      rollNumber: student.rollNumber,
      registrationNumber: student.registrationNumber,
      email: student.email,
      mobile: student.mobile,
      course: student.course ?? "MCA",
      semester: student.semester ?? "1",
      profilePhotoUrl: student.profilePhotoUrl ?? "",
      password: ""
    });
  }

  async function saveStudent() {
    try {
      const payload = { ...studentForm, password: studentForm.password || undefined };
      if (editingStudent) {
        await api.put(`/admin/students/${editingStudent.id}`, payload);
        setAdminMessage("Student updated.");
      } else {
        await api.post("/admin/students", studentForm);
        setAdminMessage("Student added.");
      }
      setEditingStudent(null);
      setStudentForm({ name: "", rollNumber: "", registrationNumber: "", email: "", mobile: "", course: "MCA", semester: "1", profilePhotoUrl: "", password: "Student@123" });
      await loadAdminData();
    } catch (error: any) {
      setAdminMessage(error.response?.data?.message ?? "Student save failed.");
    }
  }

  async function deleteStudent(student: AdminStudent) {
    if (!confirm(`Delete ${student.name} permanently?`)) return;
    await api.delete(`/admin/students/${student.id}`);
    setAdminMessage("Student deleted.");
    await loadAdminData();
  }

  async function resetStudentDevice(student: AdminStudent) {
    if (!confirm(`Reset registered device and unblock account for ${student.name}? This will allow them to login or mark attendance again.`)) return;
    try {
      setAdminMessage("");
      const { data } = await api.post(`/admin/students/${student.id}/reset-device`);
      setAdminMessage(data.message ?? "Device reset and account unblocked successfully.");
      await loadAdminData(); // Refresh student list to update blocked status
    } catch (error: any) {
      setAdminMessage(error.response?.data?.message ?? "Device reset failed.");
    }
  }

  async function saveManualAttendance() {
    try {
      await api.post("/admin/attendance", {
        ...manualAttendance,
        punchIn: manualAttendance.punchIn ? new Date(`${manualAttendance.attendanceDate}T${manualAttendance.punchIn}`).toISOString() : null,
        punchOut: manualAttendance.punchOut ? new Date(`${manualAttendance.attendanceDate}T${manualAttendance.punchOut}`).toISOString() : null
      });
      setAdminMessage("Attendance saved.");
      await loadAttendance();
      const { data } = await api.get("/admin/dashboard");
      setDashboard(data);
    } catch (error: any) {
      setAdminMessage(error.response?.data?.message ?? "Attendance save failed.");
    }
  }

  async function deleteAttendance(record: AdminAttendance) {
    if (!confirm(`Delete attendance for ${record.name} on ${record.attendance_date}?`)) return;
    await api.delete(`/admin/attendance/${record.id}`);
    setAdminMessage("Attendance record deleted.");
    await loadAttendance();
  }

  async function exportAttendance(format: "csv" | "excel" | "pdf") {
    const response = await api.get(`/admin/attendance/export?format=${format}`, { responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance.${format === "excel" ? "xlsx.csv" : format}`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const filteredStudents = students.filter((student) => {
    const text = `${student.name} ${student.rollNumber} ${student.registrationNumber} ${student.className} ${student.semester}`.toLowerCase();
    return text.includes(studentSearch.toLowerCase());
  });

  return (
    <section className="mx-auto grid max-w-7xl gap-5 px-4 py-6 lg:grid-cols-[260px_1fr]">
      <aside className="glass-panel sidebar-panel p-4">
        <div className="mb-4">
          <p className="text-xs uppercase text-campus dark:text-emerald-300">Super admin</p>
          <h2 className="text-xl font-semibold">{user.name}</h2>
        </div>
        {navItems.map(([key, Icon, label]) => (
          <button key={key} className={`nav-button ${section === key ? "nav-button-active" : ""}`} onClick={() => setSection(key)}>
            <Icon size={18} /> {label}
          </button>
        ))}
      </aside>

      <div className="space-y-5">
        <div className="glass-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">Admin Dashboard</p>
              <h1 className="text-3xl font-semibold">{navItems.find(([key]) => key === section)?.[2]}</h1>
            </div>
            <div className="status-pill"><ShieldCheck size={16} /> Protected</div>
          </div>
          {adminMessage && <p className="notice mt-4">{adminMessage}</p>}
        </div>

        {section === "dashboard" && dashboard && (
          <>
            <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
              <MetricCard label="Total Students" value={String(dashboard.cards.totalStudents)} Icon={GraduationCap} />
              <MetricCard label="Present Today" value={String(dashboard.cards.presentToday)} Icon={CheckCircle2} />
              <MetricCard label="Absent Today" value={String(dashboard.cards.absentToday)} Icon={AlertTriangle} />
              <MetricCard label="Records" value={String(dashboard.cards.totalAttendanceRecords)} Icon={ClipboardList} />
              <MetricCard label="Attendance" value={`${dashboard.cards.attendancePercentage}%`} Icon={TrendingUp} />
              <MetricCard label="Active Devices" value={String(dashboard.cards.activeDevicesToday)} Icon={Database} />
            </div>
            <div className="grid gap-5 xl:grid-cols-2">
              <ChartPanel title="Daily Attendance Graph">
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={dashboard.charts.daily}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Area dataKey="present" stroke="#1f7a55" fill="#1f7a5533" />
                    <Area dataKey="late" stroke="#d89222" fill="#d8922233" />
                    <Area dataKey="absent" stroke="#be3c31" fill="#be3c3130" />
                  </AreaChart>
                </ResponsiveContainer>
              </ChartPanel>
              <ChartPanel title="Class Wise Attendance">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={dashboard.charts.classWise}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="className" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="percentage" fill="#1f7a55" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>
              <ChartPanel title="Monthly Attendance Statistics">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={dashboard.charts.monthly}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Line dataKey="present" stroke="#1f7a55" strokeWidth={2} />
                    <Line dataKey="late" stroke="#d89222" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>
              <ChartPanel title="Live Attendance Feed">
                <div className="grid gap-2">
                  {dashboard.feed.map((item: AdminAttendance) => (
                    <div key={item.id} className="history-item attendance-history-row">
                      <div>
                        <p className="font-semibold">{item.name}</p>
                        <p className="text-xs text-zinc-500">{item.roll_number} | {formatTime(item.punch_in)} | {item.device_identifier ?? "-"}</p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                  ))}
                </div>
              </ChartPanel>
            </div>
          </>
        )}

        {section === "students" && (
          <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
            <div className="glass-panel p-5">
              <h3 className="text-lg font-semibold">{editingStudent ? "Edit Student" : "Add Student"}</h3>
              <StudentInput label="Name" value={studentForm.name} onChange={(value) => setStudentForm({ ...studentForm, name: value })} />
              <StudentInput label="Roll Number" value={studentForm.rollNumber} onChange={(value) => setStudentForm({ ...studentForm, rollNumber: value })} />
              <StudentInput label="Registration Number" value={studentForm.registrationNumber} onChange={(value) => setStudentForm({ ...studentForm, registrationNumber: value })} />
              <StudentInput label="Email" value={studentForm.email} onChange={(value) => setStudentForm({ ...studentForm, email: value })} />
              <StudentInput label="Phone Number" value={studentForm.mobile} onChange={(value) => setStudentForm({ ...studentForm, mobile: value })} />
              <div className="grid grid-cols-2 gap-3">
                <StudentInput label="Course/Class" value={studentForm.course} onChange={(value) => setStudentForm({ ...studentForm, course: value })} />
                <StudentInput label="Semester" value={studentForm.semester} onChange={(value) => setStudentForm({ ...studentForm, semester: value })} />
              </div>
              <StudentInput label="Profile Photo URL" value={studentForm.profilePhotoUrl} onChange={(value) => setStudentForm({ ...studentForm, profilePhotoUrl: value })} />
              <StudentInput label="Password" value={studentForm.password} onChange={(value) => setStudentForm({ ...studentForm, password: value })} type="password" />
              <button className="primary-button mt-4 flex w-full items-center justify-center gap-2" onClick={saveStudent}><Plus size={18} /> Save Student</button>
            </div>
            <div className="glass-panel p-5">
              <div className="mb-4 flex items-center gap-3">
                <Search size={18} />
                <input className="input" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Search name, roll number, registration number, class, semester" />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead><tr><th>Name</th><th>Roll</th><th>Registration</th><th>Class</th><th>Phone</th><th>Actions</th></tr></thead>
                  <tbody>
                    {filteredStudents.map((student) => (
                      <tr key={student.id} className="table-row">
                        <td className="py-3">
                          <div className="flex items-center gap-2">
                            <span>{student.name}</span>
                            {student.isBlocked && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-800 dark:bg-red-900/30 dark:text-red-400">
                                Blocked
                              </span>
                            )}
                          </div>
                        </td>
                        <td>{student.rollNumber}</td>
                        <td>{student.registrationNumber}</td>
                        <td>{student.className}</td>
                        <td>{student.mobile}</td>
                        <td className="flex gap-2 py-2">
                          <button className="icon-button text-amber-600 dark:text-amber-400" title="Reset device / Unblock" onClick={() => resetStudentDevice(student)}><RefreshCw size={16} /></button>
                          <button className="icon-button" title="Edit student" onClick={() => startEditStudent(student)}><Pencil size={16} /></button>
                          <button className="icon-button" title="Delete student" onClick={() => deleteStudent(student)}><Trash2 size={16} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {section === "attendance" && (
          <div className="space-y-5">
            <div className="glass-panel p-5">
              <div className="grid gap-3 md:grid-cols-6">
                <select className="input" value={attendanceRange} onChange={(event) => setAttendanceRange(event.target.value)}>
                  <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
                </select>
                <select className="input md:col-span-2" value={manualAttendance.studentId} onChange={(event) => setManualAttendance({ ...manualAttendance, studentId: event.target.value })}>
                  {students.map((student) => <option key={student.id} value={student.id}>{student.name} - {student.rollNumber}</option>)}
                </select>
                <select className="input" value={manualAttendance.attendanceSession} onChange={(event) => setManualAttendance({ ...manualAttendance, attendanceSession: event.target.value })}>
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                </select>
                <input className="input" type="date" value={manualAttendance.attendanceDate} onChange={(event) => setManualAttendance({ ...manualAttendance, attendanceDate: event.target.value })} />
                <input className="input" type="time" value={manualAttendance.punchIn} onChange={(event) => setManualAttendance({ ...manualAttendance, punchIn: event.target.value })} />
                <input className="input" type="time" value={manualAttendance.punchOut} onChange={(event) => setManualAttendance({ ...manualAttendance, punchOut: event.target.value })} />
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                <select className="input max-w-[180px]" value={manualAttendance.status} onChange={(event) => setManualAttendance({ ...manualAttendance, status: event.target.value })}>
                  <option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option>
                </select>
                <button className="primary-button px-4" onClick={saveManualAttendance}>Mark Manually</button>
                <button className="primary-button px-4" onClick={() => exportAttendance("csv")}><Download size={16} /> CSV</button>
                <button className="primary-button px-4" onClick={() => exportAttendance("excel")}><Download size={16} /> Excel</button>
                <button className="primary-button px-4" onClick={() => exportAttendance("pdf")}><Download size={16} /> PDF</button>
              </div>
            </div>
            <AdminAttendanceTable records={attendance} onDelete={deleteAttendance} />
          </div>
        )}

        {section === "analytics" && analytics && (
          <div className="grid gap-5 xl:grid-cols-2">
            <AdminList title="Lowest Attendance" rows={analytics.lowestAttendance} />
            <AdminList title="Highest Attendance" rows={analytics.highestAttendance} />
            <AdminList title="Attendance Defaulters" rows={analytics.defaulters} />
            <ChartPanel title="Attendance Heatmap">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={analytics.heatmap}>
                  <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" /><YAxis /><Tooltip /><Bar dataKey="count" fill="#d89222" />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
          </div>
        )}

        {section === "reports" && (
          <div className="glass-panel p-5">
            <h3 className="mb-4 text-lg font-semibold">Reports</h3>
            <div className="flex flex-wrap gap-3">
              <button className="primary-button px-4" onClick={() => exportAttendance("csv")}><Download size={16} /> Export CSV</button>
              <button className="primary-button px-4" onClick={() => exportAttendance("excel")}><Download size={16} /> Export Excel</button>
              <button className="primary-button px-4" onClick={() => exportAttendance("pdf")}><Download size={16} /> Export PDF</button>
            </div>
          </div>
        )}

        {section === "logs" && (
          <div className="glass-panel p-5">
            <div className="grid gap-3">
              {logs.map((log) => (
                <div key={log.id} className="history-item">
                  <p className="font-semibold">{log.action.replaceAll("_", " ")}</p>
                  <p className="text-xs text-zinc-500">
                    {log.user?.email ?? log.metadata?.studentName ?? "system"} | {formatDate(log.createdAt)} {formatTime(log.createdAt)} | {log.ipAddress ?? "-"}
                    {log.metadata?.reason ? ` | ${log.metadata.reason}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === "settings" && (
          <div className="glass-panel p-5">
            <h3 className="mb-4 text-lg font-semibold">Campus Security Settings</h3>
            {settingsData ? (
              <div className="grid gap-4">
                <div className="grid gap-3 md:grid-cols-4">
                  <SettingsInput label="Approved Public IPv4" value={settingsData.approved_public_ip ?? "117.239.7.248"} onChange={(value) => setSettingsData({ ...settingsData, approved_public_ip: value })} />
                  <SettingsInput label="Approved Public IPv4s" value={asStringArray(settingsData.approved_public_ips).join(", ")} onChange={(value) => setSettingsData({ ...settingsData, approved_public_ips: value })} />
                  <SettingsInput label="College Latitude" value={String(settingsData.geofence_lat)} onChange={(value) => setSettingsData({ ...settingsData, geofence_lat: value })} />
                  <SettingsInput label="College Longitude" value={String(settingsData.geofence_long)} onChange={(value) => setSettingsData({ ...settingsData, geofence_long: value })} />
                  <SettingsInput label="Radius Meters" value={String(settingsData.radius_meters)} onChange={(value) => setSettingsData({ ...settingsData, radius_meters: value })} />
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  <label className="control-row justify-start gap-3">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsData.exact_location_enabled)}
                      onChange={(event) => setSettingsData({ ...settingsData, exact_location_enabled: event.target.checked })}
                    />
                    <span>Enable Exact Location Verification</span>
                  </label>
                  <SettingsInput label="Exact Latitude" value={String(settingsData.exact_geofence_lat ?? settingsData.geofence_lat)} onChange={(value) => setSettingsData({ ...settingsData, exact_geofence_lat: value })} />
                  <SettingsInput label="Exact Longitude" value={String(settingsData.exact_geofence_long ?? settingsData.geofence_long)} onChange={(value) => setSettingsData({ ...settingsData, exact_geofence_long: value })} />
                  <SettingsInput label="Exact Radius Meters" value={String(settingsData.exact_radius_meters ?? 10)} onChange={(value) => setSettingsData({ ...settingsData, exact_radius_meters: value })} />
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <SettingsInput label="Approved IP Ranges" value={asStringArray(settingsData.allowed_ip_ranges).join(", ")} onChange={(value) => setSettingsData({ ...settingsData, allowed_ip_ranges: value })} />
                  <SettingsInput label="VPN Endpoints" value={asStringArray(settingsData.vpn_endpoints).join(", ")} onChange={(value) => setSettingsData({ ...settingsData, vpn_endpoints: value })} />
                  <SettingsInput label="Gateway Identifiers" value={asStringArray(settingsData.gateway_identifiers).join(", ")} onChange={(value) => setSettingsData({ ...settingsData, gateway_identifiers: value })} />
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  <SettingsInput label="Punch In Start" value={settingsData.punch_in_start} onChange={(value) => setSettingsData({ ...settingsData, punch_in_start: value })} type="time" />
                  <SettingsInput label="Punch In End" value={settingsData.punch_in_end} onChange={(value) => setSettingsData({ ...settingsData, punch_in_end: value })} type="time" />
                  <SettingsInput label="Punch Out Start" value={settingsData.punch_out_start} onChange={(value) => setSettingsData({ ...settingsData, punch_out_start: value })} type="time" />
                  <SettingsInput label="Punch Out End" value={settingsData.punch_out_end} onChange={(value) => setSettingsData({ ...settingsData, punch_out_end: value })} type="time" />
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  <SettingsInput label="Morning In Start" value={settingsData.morning_punch_in_start ?? "09:30"} onChange={(value) => setSettingsData({ ...settingsData, morning_punch_in_start: value })} type="time" />
                  <SettingsInput label="Morning In End" value={settingsData.morning_punch_in_end ?? "10:00"} onChange={(value) => setSettingsData({ ...settingsData, morning_punch_in_end: value })} type="time" />
                  <SettingsInput label="Morning Out Start" value={settingsData.morning_punch_out_start ?? "12:55"} onChange={(value) => setSettingsData({ ...settingsData, morning_punch_out_start: value })} type="time" />
                  <SettingsInput label="Morning Out End" value={settingsData.morning_punch_out_end ?? "13:00"} onChange={(value) => setSettingsData({ ...settingsData, morning_punch_out_end: value })} type="time" />
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  <SettingsInput label="Afternoon In Start" value={settingsData.afternoon_punch_in_start ?? "14:00"} onChange={(value) => setSettingsData({ ...settingsData, afternoon_punch_in_start: value })} type="time" />
                  <SettingsInput label="Afternoon In End" value={settingsData.afternoon_punch_in_end ?? "14:30"} onChange={(value) => setSettingsData({ ...settingsData, afternoon_punch_in_end: value })} type="time" />
                  <SettingsInput label="Afternoon Out Start" value={settingsData.afternoon_punch_out_start ?? "15:30"} onChange={(value) => setSettingsData({ ...settingsData, afternoon_punch_out_start: value })} type="time" />
                  <SettingsInput label="Afternoon Out End" value={settingsData.afternoon_punch_out_end ?? "16:00"} onChange={(value) => setSettingsData({ ...settingsData, afternoon_punch_out_end: value })} type="time" />
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  {["vpnDetection", "proxyDetection", "deviceRestrictions", "duplicateControls"].map((key) => (
                    <label key={key} className="control-row justify-start gap-3">
                      <input
                        type="checkbox"
                        checked={Boolean(settingsData.security_settings?.[key])}
                        onChange={(event) => setSettingsData({
                          ...settingsData,
                          security_settings: { ...settingsData.security_settings, [key]: event.target.checked }
                        })}
                      />
                      <span>{key.replace(/([A-Z])/g, " $1")}</span>
                    </label>
                  ))}
                </div>
                <button className="primary-button w-fit px-5" onClick={saveSettings}>Save Settings</button>
              </div>
            ) : <EmptyState title="Loading settings" detail="Fetching campus validation rules." />}
          </div>
        )}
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

function ChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function StudentInput({
  label,
  value,
  onChange,
  type = "text"
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <>
      <label className="label">{label}</label>
      <input className="input" type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </>
  );
}

function SettingsInput({
  label,
  value,
  onChange,
  type = "text"
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label>
      <span className="label">{label}</span>
      <input className="input" type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function AdminAttendanceTable({ records, onDelete }: { records: AdminAttendance[]; onDelete: (record: AdminAttendance) => void }) {
  return (
    <div className="glass-panel overflow-x-auto p-5">
      <table className="w-full min-w-[1260px] text-left text-sm">
        <thead>
          <tr>
            <th>Student Name</th>
            <th>Roll Number</th>
            <th>Session</th>
            <th>Public IP</th>
            <th>Latitude</th>
            <th>Longitude</th>
            <th>Distance</th>
            <th>Date</th>
            <th>Punch In</th>
            <th>Punch Out</th>
            <th>Status</th>
            <th>Verification</th>
            <th>Device Used</th>
            <th>Network Used</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.id} className="table-row">
              <td className="py-3">{record.name}</td>
              <td>{record.roll_number}</td>
              <td>{formatStatus(record.attendance_session)}</td>
              <td>{record.public_ip ?? record.public_ipv4 ?? "-"}</td>
              <td>{record.latitude ?? "-"}</td>
              <td>{record.longitude ?? "-"}</td>
              <td>{record.distance_from_college != null ? `${record.distance_from_college}m` : "-"}</td>
              <td>{formatDate(record.attendance_date)}</td>
              <td>{formatTime(record.punch_in)}</td>
              <td>{formatTime(record.punch_out)}</td>
              <td><StatusBadge status={record.status} /></td>
              <td>{formatVerificationMethod(record.verification_method)}</td>
              <td>{record.device_identifier ?? "-"}</td>
              <td>{record.network_verification_status} / {record.ip_address ?? "-"}</td>
              <td>
                <button className="icon-button" title="Delete attendance" onClick={() => onDelete(record)}>
                  <Trash2 size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AdminList({ title, rows }: { title: string; rows: any[] }) {
  return (
    <section className="glass-panel p-5">
      <h3 className="mb-4 text-lg font-semibold">{title}</h3>
      <div className="grid gap-3">
        {rows.length ? rows.map((row) => (
          <div key={`${row.studentId}-${row.rollNumber}-${title}`} className="history-item attendance-history-row">
            <div>
              <p className="font-semibold">{row.name}</p>
              <p className="text-xs text-zinc-500">{row.rollNumber} | {row.present}/{row.total}</p>
            </div>
            <div className="attendance-ring">{row.percentage}%</div>
          </div>
        )) : <EmptyState title="No records" detail="Analytics will appear once attendance records exist." />}
      </div>
    </section>
  );
}

function asStringArray(value: unknown) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function formatStatus(status?: string | null) {
  if (!status) return "Not marked";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function formatVerificationMethod(method?: string | null) {
  if (!method) return "-";
  return method.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (char: string) => char.toUpperCase());
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}
