export type CookiePolicy = { secure: boolean; maxAgeSeconds: number };

/** __Host- requires Secure, Path=/ and no Domain (HTTPS origins only). */
export const sessionCookieName = (secure: boolean) =>
  secure ? "__Host-bytecraft_session" : "bytecraft_session";

export function readCookie(header: string | undefined, name: string) {
  if (!header || header.length > 8192) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

export function sessionCookie(value: string, policy: CookiePolicy) {
  return [
    `${sessionCookieName(policy.secure)}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${policy.maxAgeSeconds}`,
    ...(policy.secure ? ["Secure"] : []),
  ].join("; ");
}

export function clearedSessionCookie(secure: boolean) {
  return sessionCookie("", { secure, maxAgeSeconds: 0 });
}
