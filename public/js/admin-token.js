/**
 * `?admin=ANAHTAR` stores the server's ADMIN_TOKEN for this browser (needed
 * only when the panel is used from another device) and removes it from the
 * address bar so it never ends up in screenshots or copied OBS URLs.
 */
export function captureAdminToken() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("admin")) return;
  const token = (params.get("admin") || "").trim();
  try {
    if (token) localStorage.setItem("sy_admin_token", token);
    else localStorage.removeItem("sy_admin_token");
  } catch {
    // ignore storage restrictions
  }
  params.delete("admin");
  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
  );
}
