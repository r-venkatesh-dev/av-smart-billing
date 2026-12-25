async function request(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.message || payload.error || `Server request failed (${response.status}).`);
    }
    return payload;
  } catch (error) {
    if (error.name === "AbortError") throw new Error("The server did not respond in time.");
    if (error instanceof TypeError) {
      const offlineErr = new Error("Internet is required for sign-in.");
      offlineErr.code = "INTERNET_REQUIRED";
      throw offlineErr;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function createCloudClient(baseUrl) {
  return {
    activate: (input) => request(`${baseUrl}/api/license/activate`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "AV-Smartbilling-Desktop" }, body: JSON.stringify(input) }),
    validate: (input) => request(`${baseUrl}/api/license/validate`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "AV-Smartbilling-Desktop" }, body: JSON.stringify(input) }),
    startGoogleLoginSession: (input) => request(`${baseUrl}/api/auth/google/session`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "AV-Smartbilling-Desktop" }, body: JSON.stringify(input) }),
    pollGoogleLoginSession: (sessionId) => request(`${baseUrl}/api/auth/google/session?sessionId=${encodeURIComponent(sessionId)}`, { method: "GET", headers: { "User-Agent": "AV-Smartbilling-Desktop" }, cache: "no-store" }),
    pushBackup: (token, body) => request(`${baseUrl}/api/desktop/backup`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "User-Agent": "AV-Smartbilling-Desktop" }, body: JSON.stringify(body) }),
    listBackups: (token) => request(`${baseUrl}/api/desktop/backup?list=1`, { method: "GET", headers: { Authorization: `Bearer ${token}`, "User-Agent": "AV-Smartbilling-Desktop" } }),
    pullBackup: (token, id) => request(`${baseUrl}/api/desktop/backup${id ? `?id=${encodeURIComponent(id)}` : ""}`, { method: "GET", headers: { Authorization: `Bearer ${token}`, "User-Agent": "AV-Smartbilling-Desktop" } }),
  };
}

module.exports = { createCloudClient };
