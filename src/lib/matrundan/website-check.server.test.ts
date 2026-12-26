import { describe, expect, test } from "bun:test";

import { checkWebsiteReachable } from "./website-check.server";

type Page = { status: number; location?: string } | "hang" | "refuse";

/** Låtsasnät: namnuppslag och sidor. Loggar varje sida som faktiskt hämtas. */
function network(
  dns: Record<string, string[] | "servfail">,
  pages: Record<string, Page>,
  brokenIpv6: string[] = [],
) {
  const fetched: string[] = [];
  const inits: RequestInit[] = [];
  const fetcher = async (input: string, init: RequestInit): Promise<Response> => {
    const url = new URL(input);
    if (url.hostname === "cloudflare-dns.com") {
      const entry = dns[url.searchParams.get("name")!];
      if (entry === "servfail") return Response.json({ Status: 2 });
      if (!entry) return Response.json({ Status: 3 });
      const v6 = url.searchParams.get("type") === "AAAA";
      if (v6 && brokenIpv6.includes(url.searchParams.get("name")!))
        return Response.json({ Status: 3 });
      const answers = entry
        .filter((data) => data.includes(":") === v6)
        .map((data) => ({ type: v6 ? 28 : 1, data }));
      return Response.json({ Status: 0, Answer: [{ type: 5, data: "alias." }, ...answers] });
    }
    fetched.push(input);
    inits.push(init);
    const page = pages[input];
    if (page === "hang")
      return new Promise((_, reject) =>
        init.signal!.addEventListener("abort", () => reject(new Error("avbruten"))),
      );
    if (!page || page === "refuse") throw new Error("anslutningen nekades");
    return new Response(null, {
      status: page.status,
      headers: page.location ? { location: page.location } : {},
    });
  };
  return { fetcher, fetched, inits };
}

const PUBLIC = ["93.184.216.34"];

describe("kontroll av att en webbplats fungerar (#590)", () => {
  test("en sida som svarar är ok, även efter vidarebefordran", async () => {
    const net = network(
      { "krogen.se": PUBLIC, "www.krogen.se": ["2606:4700::1111"] },
      {
        "http://krogen.se/": { status: 301, location: "https://www.krogen.se/" },
        "https://www.krogen.se/": { status: 302, location: "/start" },
        "https://www.krogen.se/start": { status: 200 },
      },
    );
    expect(await checkWebsiteReachable("http://krogen.se/", net.fetcher)).toBe("ok");
    expect(net.fetched).toHaveLength(3);
  });

  test("en felstavad domän och en borttagen sida fungerar inte", async () => {
    const net = network(
      { "krogen.se": PUBLIC, "bara-mejl.se": [] },
      { "https://krogen.se/meny": { status: 404 }, "https://krogen.se/gammal": { status: 410 } },
    );
    expect(await checkWebsiteReachable("https://krogenn.se/", net.fetcher)).toBe("broken");
    expect(await checkWebsiteReachable("https://bara-mejl.se/", net.fetcher)).toBe("broken");
    expect(net.fetched).toHaveLength(0);
    expect(await checkWebsiteReachable("https://krogen.se/meny", net.fetcher)).toBe("broken");
    expect(await checkWebsiteReachable("https://krogen.se/gammal", net.fetcher)).toBe("broken");
  });

  test("en namnserver som svarar fel om IPv6 ger inget falskt larm", async () => {
    const net = network({ "krogen.se": PUBLIC }, { "https://krogen.se/": { status: 200 } }, [
      "krogen.se",
    ]);
    expect(await checkWebsiteReachable("https://krogen.se/", net.fetcher)).toBe("ok");
  });

  test("nekade besök, tillfälliga fel och långsamma sidor ger inget falskt larm", async () => {
    const statuses = [401, 403, 405, 429, 500, 503, 530];
    const net = network(
      { "krogen.se": PUBLIC, "osaker.se": "servfail" },
      {
        ...Object.fromEntries(statuses.map((s) => [`https://krogen.se/${s}`, { status: s }])),
        "https://krogen.se/nere": "refuse",
        "https://krogen.se/seg": "hang",
        "https://krogen.se/runt": { status: 302, location: "/runt" },
        "https://krogen.se/tom": { status: 302 },
      },
    );
    for (const path of [...statuses, "nere", "runt", "tom"]) {
      expect(await checkWebsiteReachable(`https://krogen.se/${path}`, net.fetcher)).toBe("unknown");
    }
    expect(await checkWebsiteReachable("https://krogen.se/seg", net.fetcher, 20)).toBe("unknown");
    expect(await checkWebsiteReachable("https://osaker.se/", net.fetcher)).toBe("unknown");
    expect(await checkWebsiteReachable("https://krogen.se:8443/", net.fetcher)).toBe("unknown");
  });

  test("privata adresser hämtas aldrig", async () => {
    const privateAddresses = [
      "10.0.0.1",
      "127.0.0.1",
      "0.0.0.0",
      "100.64.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "192.168.1.1",
      "224.0.0.1",
      "::1",
      "::ffff:10.0.0.1",
      "fc00::1",
      "fe80::1",
      "2001::1",
      "2001:db8::1",
      "2002:a00:1::",
    ];
    for (const address of privateAddresses) {
      const net = network({ "lurig.se": ["93.184.216.34", address] }, {});
      expect(await checkWebsiteReachable("https://lurig.se/", net.fetcher)).toBe("broken");
      expect(net.fetched).toHaveLength(0);
    }
    const net = network({}, {});
    for (const url of [
      "http://127.0.0.1/",
      "http://2130706433/",
      "http://0x7f.1/",
      "http://[::1]/",
      "http://localhost/",
      "http://skrivare.local/",
      "http://metadata.google.internal/",
      "http://intern/",
    ]) {
      expect(await checkWebsiteReachable(url, net.fetcher)).toBe("broken");
    }
    expect(net.fetched).toHaveLength(0);
  });

  test("en vidarebefordran till ett privat nät följs inte", async () => {
    const net = network(
      { "krogen.se": PUBLIC, "intern.krogen.se": ["10.0.0.5"] },
      {
        "https://krogen.se/a": { status: 302, location: "http://169.254.169.254/latest" },
        "https://krogen.se/b": { status: 302, location: "https://intern.krogen.se/" },
        "https://krogen.se/c": { status: 302, location: "file:///etc/passwd" },
      },
    );
    for (const path of ["a", "b", "c"]) {
      expect(await checkWebsiteReachable(`https://krogen.se/${path}`, net.fetcher)).not.toBe("ok");
    }
    expect(net.fetched).toEqual([
      "https://krogen.se/a",
      "https://krogen.se/b",
      "https://krogen.se/c",
    ]);
  });

  test("inget om användaren skickas med", async () => {
    const net = network({ "krogen.se": PUBLIC }, { "https://krogen.se/": { status: 200 } });
    await checkWebsiteReachable("https://krogen.se/", net.fetcher);
    expect(Object.keys(net.inits[0].headers as Record<string, string>).sort()).toEqual([
      "accept",
      "user-agent",
    ]);
    expect(net.inits[0].redirect).toBe("manual");
  });
});
