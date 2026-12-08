import { describe, expect, test } from "bun:test";
import { buildZipBuffer, parseZipBuffer } from "./zip";
import { parseUniversalPluginArchive } from "./plugin-parser";
import {
  isBlockedIp,
  signBridgeRequest,
  validateAndResolveBridgeTarget,
  verifyBridgeSignature,
} from "./plugin-bridge";

describe("plugin-parser", () => {
  test("parses Pelican plugin.json and detects admin + user placement", () => {
    const zip = buildZipBuffer([
      {
        path: "plugin.json",
        content: JSON.stringify({
          id: "pelican-announcements",
          name: "Announcements",
          author: "PelicanDev",
          version: "1.0.0",
          category: "plugin",
          namespace: "Pelican\\Announcements",
          class: "AnnouncementsPlugin",
          panels: ["admin", "server"],
          panel_version: "^1.0.0",
        }),
      },
      { path: "src/AnnouncementsPlugin.php", content: "<?php" },
    ]);

    const res = parseUniversalPluginArchive(parseZipBuffer(zip));
    expect(res.sourceFormat).toBe("pelican");
    expect(res.manifest.ecosystem).toBe("Pelican");
    expect(res.manifest.bridge?.adminSidebar).toBe(true);
    expect(res.manifest.bridge?.userSidebar).toBe(true);
    expect(res.manifest.bridge?.bridgeMode).toBe("adaptive-view");
  });

  test("parses Blueprint conf.yml with admin, dashboard, and requests.routers", () => {
    const zip = buildZipBuffer([
      {
        path: "conf.yml",
        content: [
          "info:",
          '  name: "Nebula"',
          '  identifier: "nebula"',
          '  version: "2.0.0"',
          '  target: "beta-2024-05"',
          "admin:",
          '  view: "admin/view.blade.php"',
          "dashboard:",
          '  wrapper: "dashboard/wrapper.blade.php"',
          "requests:",
          "  routers:",
          '    client: "routers/client.php"',
          '    application: "routers/app.php"',
        ].join("\n"),
      },
      { path: "admin/view.blade.php", content: "<div>Admin</div>" },
      { path: "dashboard/wrapper.blade.php", content: "<div>Dash</div>" },
      { path: "routers/client.php", content: "<?php" },
    ]);

    const res = parseUniversalPluginArchive(parseZipBuffer(zip));
    expect(res.sourceFormat).toBe("blueprint");
    expect(res.manifest.bridge?.adminSidebar).toBe(true);
    expect(res.manifest.bridge?.userSidebar).toBe(true);
    expect(res.manifest.bridge?.endpoints?.length).toBe(2);
    expect(res.manifest.bridge?.bridgeMode).toBe("adaptive-view");
  });

  test("rejects path traversal entries", () => {
    const entries = [
      { path: "../evil.txt", data: Buffer.from("bad") },
      { path: "plugin.json", data: Buffer.from('{"id":"ok-id","name":"Ok","version":"1.0.0"}') },
    ];
    expect(() => parseUniversalPluginArchive(entries)).toThrow();
  });

  test("rejects non-text binary manifest", () => {
    const entries = [
      { path: "plugin.json", data: Buffer.from([0x7b, 0x00, 0x7d]) },
    ];
    expect(() => parseUniversalPluginArchive(entries)).toThrow();
  });
});

describe("plugin-bridge HMAC & SSRF", () => {
  test("verifies valid signature and rejects expired timestamp (>300s)", () => {
    const secret = "a1b2c3d4e5f6";
    const now = 1_700_000_000;
    const body = JSON.stringify({ hello: "world" });
    const sig = signBridgeRequest({
      secret,
      timestamp: String(now),
      method: "POST",
      path: "/status",
      body,
    });

    expect(
      verifyBridgeSignature({
        secret,
        timestamp: String(now),
        method: "POST",
        path: "/status",
        body,
        signature: sig,
        nowSec: now + 60,
      }),
    ).toEqual({ ok: true });

    expect(
      verifyBridgeSignature({
        secret,
        timestamp: String(now),
        method: "POST",
        path: "/status",
        body,
        signature: sig,
        nowSec: now + 400,
      }),
    ).toEqual({ ok: false, reason: "TIMESTAMP_EXPIRED" });
  });

  test("blocks loopback, link-local, and private IPs", async () => {
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("10.0.0.5")).toBe(true);
    expect(isBlockedIp("172.16.0.1")).toBe(true);
    expect(isBlockedIp("192.168.1.10")).toBe(true);
    expect(isBlockedIp("::1")).toBe(true);
    expect(isBlockedIp("8.8.8.8")).toBe(false);

    await expect(
      validateAndResolveBridgeTarget("http://127.0.0.1:8080/hook"),
    ).rejects.toThrow();
    await expect(
      validateAndResolveBridgeTarget("http://169.254.169.254/latest/meta-data"),
    ).rejects.toThrow();
    await expect(
      validateAndResolveBridgeTarget("http://10.10.10.10/api"),
    ).rejects.toThrow();
  });
});
