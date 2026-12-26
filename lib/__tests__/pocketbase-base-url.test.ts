// lib/__tests__/pocketbase-base-url.test.ts
// Regression test for the tunnel fix: the browser must talk to PocketBase
// through the same origin (`/pb`), never through a private LAN address.
//
// Why this exists: the app was served over https (ngrok) while the client
// called http://192.0.2.10:8090 — unreachable from outside the LAN and
// blocked as mixed content. Auth, lists and avatars broke with no server
// error, so nothing else would catch the regression.

import { afterEach, describe, expect, it } from "vitest";
import { getAvatarUrl, getPbBaseUrl, type AppUser } from "@/lib/pocketbase";

type WithWindow = Omit<typeof globalThis, 'window'> & { window?: { location: { origin: string } } };

const originalWindow = (globalThis as WithWindow).window;

function setBrowserOrigin(origin: string) {
  (globalThis as WithWindow).window = { location: { origin } };
}

afterEach(() => {
  if (originalWindow === undefined) {
    delete (globalThis as WithWindow).window;
  } else {
    (globalThis as WithWindow).window = originalWindow;
  }
});

describe("getPbBaseUrl", () => {
  it("uses the page origin under /pb in the browser", () => {
    setBrowserOrigin("https://example.ngrok-free.app");
    expect(getPbBaseUrl()).toBe(
      "https://example.ngrok-free.app/pb",
    );
  });

  it("never points the browser at a private LAN address", () => {
    setBrowserOrigin("https://example.ngrok-free.app");
    expect(getPbBaseUrl()).not.toMatch(/192\.168\.|10\.|127\.0\.0\.1/);
  });

  it("uses the internal URL on the server", () => {
    delete (globalThis as WithWindow).window;
    expect(getPbBaseUrl()).toMatch(/^https?:\/\/127\.0\.0\.1:8090$/);
  });
});

// Regression test for the home-page hydration mismatch: the avatar <img> is
// rendered on the server (SSR) and re-rendered on the client during hydration.
// If the URL depends on `typeof window` (server: 127.0.0.1:8090, client:
// origin + /pb) React sees two different `src` values and bails hydration.
// The URL must therefore be the same environment-independent same-origin
// path, and the browser resolves it against the page origin via the /pb proxy.
describe("getAvatarUrl", () => {
  const user: AppUser = {
    id: "abc123",
    email: "user@example.com",
    avatar: "avatar.jpg",
    role: "free",
    created: "2025-01-01 00:00:00Z",
  };

  it("is a same-origin /pb path on the server", () => {
    delete (globalThis as WithWindow).window;
    expect(getAvatarUrl(user, "64x64")).toBe(
      "/pb/api/files/users/abc123/avatar.jpg?thumb=64x64",
    );
  });

  it("renders the identical src in the browser (no hydration mismatch)", () => {
    setBrowserOrigin("http://localhost:3000");
    expect(getAvatarUrl(user, "64x64")).toBe(
      "/pb/api/files/users/abc123/avatar.jpg?thumb=64x64",
    );
  });

  it("returns null when the user has no avatar", () => {
    setBrowserOrigin("http://localhost:3000");
    expect(getAvatarUrl({ ...user, avatar: undefined })).toBeNull();
  });
});
