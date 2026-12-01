function publicBaseUrl(req) {
  const configured = String(process.env.PUBLIC_BASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (configured) return configured;

  const forwardedProto = String(req?.headers?.["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim();
  const forwardedHost = String(req?.headers?.["x-forwarded-host"] || "")
    .split(",")[0]
    .trim();
  const protocol = forwardedProto || req?.protocol || "http";
  const host = forwardedHost || req?.get?.("host") || req?.headers?.host;
  return host ? `${protocol}://${host}` : "";
}

function toPublicMediaUrl(req, value) {
  if (typeof value !== "string" || !value.trim()) return value || "";
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed) || /^data:/i.test(trimmed)) return trimmed;

  const normalized = trimmed.replace(/\\/g, "/");
  const uploadsIndex = normalized.toLowerCase().indexOf("/uploads/");
  const relativePath =
    uploadsIndex >= 0
      ? normalized.slice(uploadsIndex)
      : normalized.startsWith("uploads/")
        ? `/${normalized}`
        : normalized.startsWith("/")
          ? normalized
          : null;

  if (!relativePath) return trimmed;
  return `${publicBaseUrl(req)}${relativePath}`;
}

module.exports = { publicBaseUrl, toPublicMediaUrl };
