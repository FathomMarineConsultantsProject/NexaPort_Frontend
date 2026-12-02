const DEPLOYED_API_BASE_URL = "https://nexa-port-backend.vercel.app/api";
const pilotMode = import.meta.env?.VITE_PROCUREMENT_CHAT_PILOT === "1";
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

function loopbackUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && loopbackHosts.has(url.hostname)
      && !url.username && !url.password;
  } catch {
    return false;
  }
}

// Development uses the hosted API unless VITE_API_MODE explicitly selects local.
const developmentMode = import.meta.env?.VITE_API_MODE || "hosted";
if (import.meta.env?.DEV && !pilotMode && !["local", "hosted"].includes(developmentMode)) {
  throw new Error("VITE_API_MODE must be local or hosted");
}
const localApiBaseUrl = import.meta.env?.VITE_LOCAL_API_BASE_URL || "http://127.0.0.1:5000/api";
if (import.meta.env?.DEV && !pilotMode && developmentMode === "local" &&
  !["localhost", "127.0.0.1", "[::1]"].includes(new URL(localApiBaseUrl).hostname)) {
  throw new Error("Local API mode requires a localhost API URL");
}
export const PILOT_CONFIGURATION_ERROR = !pilotMode ? null
  : !import.meta.env?.DEV ? "The procurement chat pilot requires a local development build."
  : import.meta.env?.VITE_API_MODE !== "local" ? "Set VITE_API_MODE=local for the procurement chat pilot."
  : !import.meta.env?.VITE_LOCAL_API_BASE_URL || !loopbackUrl(import.meta.env.VITE_LOCAL_API_BASE_URL)
    ? "Set VITE_LOCAL_API_BASE_URL to an absolute loopback HTTP(S) URL, such as http://127.0.0.1:5000/api."
    : null;

export const API_BASE_URL = PILOT_CONFIGURATION_ERROR ? undefined : import.meta.env?.DEV
  ? developmentMode === "hosted"
    ? DEPLOYED_API_BASE_URL
    : localApiBaseUrl
  : import.meta.env?.VITE_API_BASE_URL || DEPLOYED_API_BASE_URL;

export function requirePilotLoopbackApi(config) {
  if (!pilotMode) return;
  if (PILOT_CONFIGURATION_ERROR) throw new Error(`Procurement Chat Pilot configuration error: ${PILOT_CONFIGURATION_ERROR}`);
  try {
    const effectiveUrl = new URL(config.url, config.baseURL || API_BASE_URL);
    if (loopbackUrl(effectiveUrl.href)) return;
  } catch { /* Invalid URLs must fail closed. */ }
  throw new Error("Procurement Chat Pilot configuration error: API requests must target loopback.");
}

if (PILOT_CONFIGURATION_ERROR && typeof document !== "undefined") {
  const showError = () => {
    if (document.getElementById("procurement-chat-pilot-config-error")) return;
    const message = document.createElement("div");
    message.id = "procurement-chat-pilot-config-error";
    message.setAttribute("role", "alert");
    message.textContent = `Procurement Chat Pilot configuration error: ${PILOT_CONFIGURATION_ERROR} No API requests will be sent.`;
    Object.assign(message.style, {
      position: "fixed", inset: "0", zIndex: "2147483647", padding: "2rem",
      background: "#fff4f2", color: "#8b1e16", font: "600 1.1rem/1.5 sans-serif",
    });
    document.body.prepend(message);
  };
  if (document.body) showError();
  else document.addEventListener("DOMContentLoaded", showError, { once: true });
}
