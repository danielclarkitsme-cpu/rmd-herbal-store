// Cloudflare gives settings, secrets and the database per request (context.env).
// We keep the current request's env here so the rest of the code can read it.
let current = {};
export function setEnv(e) {
  current = e || {};
}
export function env() {
  return current;
}
