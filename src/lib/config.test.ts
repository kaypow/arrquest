import { afterEach, describe, expect, it } from "vitest";
import { getRequestOrigin, isRequestHttps } from "./config";

describe("getRequestOrigin and isRequestHttps", () => {
  const originalAppUrl = process.env.APP_URL;

  afterEach(() => {
    if (originalAppUrl === undefined) {
      delete process.env.APP_URL;
    } else {
      process.env.APP_URL = originalAppUrl;
    }
  });

  it("prefers APP_URL and strips trailing slashes while keeping custom ports", () => {
    process.env.APP_URL = "https://your-nas.synology.me:5443/";
    const headers = new Headers({
      host: "localhost:3000",
      "x-forwarded-proto": "http",
    });

    expect(getRequestOrigin(headers)).toBe("https://your-nas.synology.me:5443");
    expect(isRequestHttps(headers)).toBe(true);
  });

  it("appends non-default X-Forwarded-Port when host lacks a port", () => {
    delete process.env.APP_URL;
    const headers = new Headers({
      "x-forwarded-proto": "https",
      "x-forwarded-host": "your-nas.synology.me",
      "x-forwarded-port": "5443",
    });

    expect(getRequestOrigin(headers)).toBe("https://your-nas.synology.me:5443");
    expect(isRequestHttps(headers)).toBe(true);
  });

  it("does not duplicate port when X-Forwarded-Host already includes one", () => {
    delete process.env.APP_URL;
    const headers = new Headers({
      "x-forwarded-proto": "https",
      "x-forwarded-host": "your-nas.synology.me:5443",
      "x-forwarded-port": "5443",
    });

    expect(getRequestOrigin(headers)).toBe("https://your-nas.synology.me:5443");
  });

  it("suppresses default port 443 for https", () => {
    delete process.env.APP_URL;
    const headers = new Headers({
      "x-forwarded-proto": "https",
      "x-forwarded-host": "your-nas.synology.me",
      "x-forwarded-port": "443",
    });

    expect(getRequestOrigin(headers)).toBe("https://your-nas.synology.me");
  });
});
