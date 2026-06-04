import axios from "axios";

export function getApiBaseUrl() {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    return `${window.location.protocol}//${window.location.hostname}:4000/api`;
  }
  return "/api";
}

function getDeviceId() {
  const key = "sggs_device_id";
  const existing = localStorage.getItem(key);
  if (existing) return existing;

  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const deviceId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(key, deviceId);
  return deviceId;
}

export const api = axios.create({
  baseURL: getApiBaseUrl()
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("sggs_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers["X-Device-Id"] = getDeviceId();
  if (String(config.url ?? "").includes("/attendance/")) {
    console.info("[api:attendance] request", {
      baseURL: config.baseURL,
      url: config.url,
      method: config.method,
      hasAuthorizationHeader: Boolean(config.headers.Authorization),
      hasDeviceId: Boolean(config.headers["X-Device-Id"]),
      data: config.data
    });
  }
  return config;
});
