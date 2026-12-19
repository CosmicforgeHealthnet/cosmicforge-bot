export const website = import.meta.env.VITE_CF_TARGET === "website";
export function accountUrl(path: string) {
  return website ? "https://app.cftradex.com" + path : path;
}
export function publicUrl(path: string) {
  return import.meta.env.VITE_CF_TARGET === "portal"
    ? "https://cftradex.com" + path
    : path;
}
