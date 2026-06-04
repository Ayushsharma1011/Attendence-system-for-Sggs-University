import type { AuthedRequest } from "../types.js";

type SecuritySettings = {
  vpnDetection: boolean;
  proxyDetection: boolean;
  deviceRestrictions: boolean;
  duplicateControls: boolean;
};

type NetworkSettings = {
  allowedIpRanges: string[];
  vpnEndpoints: string[];
  gatewayIdentifiers: string[];
  security: SecuritySettings;
};

export type NetworkVerification = {
  ok: boolean;
  status: "verified" | "rejected";
  reason?: string;
  ipAddress: string;
  trustedGateway?: string;
  fraudFlags: string[];
};

export function getPublicIpv4(req: AuthedRequest) {
  const candidates = [
    req.header("x-forwarded-for")?.split(",")[0],
    req.header("x-real-ip"),
    req.header("cf-connecting-ip"),
    req.header("true-client-ip"),
    req.ip,
    req.socket.remoteAddress
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    const normalized = candidate.trim().replace(/^::ffff:/, "");
    if (parseIpv4(normalized) !== null) return normalized;
  }

  return "";
}

function parseIpv4(ip: string) {
  const normalized = ip.replace(/^::ffff:/, "");
  const parts = normalized.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) return null;
  return parts.reduce((acc, part) => (acc << 8) + part, 0) >>> 0;
}

export function ipMatchesRange(ip: string, range: string) {
  if (!range) return false;
  if (!range.includes("/")) return ip.replace(/^::ffff:/, "") === range;

  const [base, bitsText] = range.split("/");
  const ipNum = parseIpv4(ip);
  const baseNum = parseIpv4(base);
  const bits = Number(bitsText);
  if (ipNum === null || baseNum === null || Number.isNaN(bits) || bits < 0 || bits > 32) return false;

  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

export function getClientIp(req: AuthedRequest) {
  return req.ip?.replace(/^::ffff:/, "") ?? req.socket.remoteAddress?.replace(/^::ffff:/, "") ?? "";
}

export function getDeviceId(req: AuthedRequest) {
  const header = req.header("x-device-id");
  return header && /^[a-zA-Z0-9_-]{16,128}$/.test(header) ? header : null;
}

export function verifyNetwork(req: AuthedRequest, settings: NetworkSettings): NetworkVerification {
  const ipAddress = getClientIp(req);
  const trustedGateway = req.header("x-campus-gateway-id") ?? undefined;
  const fraudFlags: string[] = [];

  const proxyHeaders = [
    "via",
    "forwarded",
    "x-forwarded-host",
    "x-real-ip",
    "cf-connecting-ip",
    "true-client-ip"
  ];
  if (settings.security.proxyDetection && proxyHeaders.some((header) => Boolean(req.header(header)))) {
    fraudFlags.push("proxy_header_detected");
  }

  const gatewayTrusted = Boolean(trustedGateway && settings.gatewayIdentifiers.includes(trustedGateway));
  const ipTrusted = settings.allowedIpRanges.some((range) => ipMatchesRange(ipAddress, range));
  const vpnTrusted = settings.vpnEndpoints.some((range) => ipMatchesRange(ipAddress, range));

  if (settings.security.vpnDetection && vpnTrusted) fraudFlags.push("campus_vpn_endpoint");
  if (!ipTrusted && !vpnTrusted && !gatewayTrusted) {
    return {
      ok: false,
      status: "rejected",
      reason: "Please connect to the authorized college network.",
      ipAddress,
      trustedGateway,
      fraudFlags
    };
  }

  if (settings.security.proxyDetection && fraudFlags.includes("proxy_header_detected") && !gatewayTrusted) {
    return {
      ok: false,
      status: "rejected",
      reason: "Please connect to the authorized college network.",
      ipAddress,
      trustedGateway,
      fraudFlags
    };
  }

  return { ok: true, status: "verified", ipAddress, trustedGateway, fraudFlags };
}
