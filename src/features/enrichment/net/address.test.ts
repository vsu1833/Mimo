import { describe, expect, it } from "vitest";
import { assertFetchableUrl, FetchError } from "./safe-fetch";
import { isInternalHostname, isPublicAddress } from "./address";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.5",
    "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "2002:7f00:1::",
    "64:ff9b::7f00:1",
  ])("blocks %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it("rejects things that aren't addresses", () => {
    expect(isPublicAddress("example.com")).toBe(false);
    expect(isPublicAddress("")).toBe(false);
  });
});

describe("isInternalHostname", () => {
  it.each(["localhost", "api.localhost", "intranet", "printer.local", "db.internal", "x.lan"])(
    "treats %s as internal",
    (host) => {
      expect(isInternalHostname(host)).toBe(true);
    },
  );
  it("allows ordinary public names", () => {
    expect(isInternalHostname("www.example.com")).toBe(false);
  });
});

describe("assertFetchableUrl", () => {
  const blocked = (url: string) => {
    try {
      assertFetchableUrl(url);
    } catch (error) {
      return error instanceof FetchError ? error.code : "other";
    }
    return "allowed";
  };

  it.each([
    "http://127.0.0.1/",
    "http://localhost/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://2130706433/", // 127.0.0.1 written as a number
    "http://0x7f.1/",
    "http://017700000001/",
    "http://10.0.0.1/",
    "http://[::ffff:7f00:1]/",
    "http://example.com:8080/",
    "http://example.com:22/",
    "http://user:pass@example.com/",
    "file:///etc/passwd",
    "ftp://example.com/",
    "javascript:alert(1)",
    "gopher://example.com/",
  ])("refuses %s", (url) => {
    expect(blocked(url)).toBe("blocked");
  });

  it("accepts public http(s) links on standard ports", () => {
    expect(blocked("https://example.com/page?x=1")).toBe("allowed");
    expect(blocked("http://example.com:80/")).toBe("allowed");
    expect(blocked("https://93.184.216.34/")).toBe("allowed");
  });

  it("reports malformed links as invalid", () => {
    expect(blocked("not a url")).toBe("invalid");
  });
});
