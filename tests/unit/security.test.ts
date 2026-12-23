import { NextRequest } from "next/server";
import { expect, test } from "vitest";
import nextConfig from "../../next.config";
import { checkLink, linkHost } from "@/lib/form";
import { proxy } from "@/proxy";

test("only honest web links are accepted", () => {
  for (const good of ["https://drive.google.com/x?a=1", "http://dropbox.com/a"]) expect(checkLink(good)).toBeUndefined();
  for (const bad of [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "file:///etc/passwd", "//evil.com", "/home", "https://", "https://a b.com",
    "https://drive.google.com@evil.com/x", "https://user:pass@evil.com", "https:evil.com", " ",
  ]) expect([bad, typeof checkLink(bad)]).toEqual([bad, "string"]);
  expect(checkLink("http://a.com/x", { httpsOnly: true })).toBeDefined();
  expect(linkHost("https://www.Example.com/a?b=https://x.com")).toBe("example.com");
});

test("every page gets a strict content policy with a new code each time", async () => {
  const policy = async () => (await proxy(new NextRequest("https://app.test/login"))).headers.get("content-security-policy")!;
  const [first, second] = [await policy(), await policy()];
  expect(first).not.toBe(second);
  const script = /script-src ([^;]+)/.exec(first)![1];
  expect(script).toMatch(/^'self' 'nonce-[\w+/=]{20,}' 'strict-dynamic'$/);
  for (const part of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"]) expect(first).toContain(part);
});

test("private pages send visitors to log in, wherever they came from", async () => {
  const response = await proxy(new NextRequest("https://app.test/admin/clients?next=https://evil.com"));
  expect([response.status, response.headers.get("location")]).toEqual([307, "https://app.test/login"]);
});

test("security headers are on every address", async () => {
  const [{ source, headers }] = await nextConfig.headers!();
  expect(source).toBe("/:path*");
  expect(Object.fromEntries(headers.map(({ key, value }) => [key, value]))).toMatchObject({
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Strict-Transport-Security": expect.stringContaining("max-age="),
    // The microphone is for Sila on our own site only, and nothing else is allowed.
    "Permissions-Policy": "camera=(), microphone=(self), geolocation=(), payment=(), usb=()",
  });
});
