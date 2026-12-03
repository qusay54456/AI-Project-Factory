import { describe, expect, it } from "vitest";
import { getProxyRedirect } from "../../src/lib/auth/proxy-rules";

describe("getProxyRedirect: private pages", () => {
  it("sends signed-out visitors to /login and remembers where they were going", () => {
    expect(getProxyRedirect("/dashboard", "", false)).toBe(
      "/login?next=%2Fdashboard",
    );
  });

  it("keeps deep paths and query strings in the next parameter", () => {
    expect(getProxyRedirect("/dashboard/a/b", "?x=1&y=2", false)).toBe(
      "/login?next=%2Fdashboard%2Fa%2Fb%3Fx%3D1%26y%3D2",
    );
  });

  it("lets visitors with token claims through", () => {
    expect(getProxyRedirect("/dashboard", "", true)).toBeNull();
    expect(getProxyRedirect("/dashboard/projects", "?page=2", true)).toBeNull();
  });

  it("only treats real /dashboard paths as private", () => {
    expect(getProxyRedirect("/dashboardfoo", "", false)).toBeNull();
    expect(getProxyRedirect("/my-dashboard", "", false)).toBeNull();
  });
});

describe("getProxyRedirect: public pages never redirect", () => {
  const publicPaths = [
    "/",
    "/login",
    "/login/anything",
    "/signup",
    "/auth/check-email",
    "/auth/confirm",
  ];

  it.each(publicPaths)("%s is never redirected, with or without claims", (path) => {
    expect(getProxyRedirect(path, "", false)).toBeNull();
    expect(getProxyRedirect(path, "", true)).toBeNull();
    expect(getProxyRedirect(path, "?next=%2Fdashboard", true)).toBeNull();
  });
});

describe("getProxyRedirect: revoked sessions cannot loop", () => {
  it("ends at the login page when the token looks valid but the auth server rejects it", () => {
    // A revoked session still has token claims, so the proxy lets /dashboard
    // through. The page then asks the auth server, which says no, and sends
    // the visitor to /login (requireUser). The proxy must leave /login alone,
    // otherwise it would send them straight back to /dashboard and loop.
    const claimsStillLookValid = true;

    const afterDashboardCheckFails = "/login";
    expect(getProxyRedirect("/dashboard", "", claimsStillLookValid)).toBeNull();
    expect(
      getProxyRedirect(afterDashboardCheckFails, "", claimsStillLookValid),
    ).toBeNull();
  });
});
