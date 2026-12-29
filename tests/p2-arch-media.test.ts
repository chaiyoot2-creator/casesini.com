import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { GET as getMedia, HEAD as headMedia } from "@/app/api/media/[...path]/route";
import { saveMediaFromBuffer, MAX_MEDIA_BYTES } from "@/mcp/media";
import { getPublishedProductsByCategory } from "@/app/[locale]/_lib/catalog";

describe("P2 Architecture, HTTP 206 Media Streaming & Query Helpers", () => {
  let tempUploadDir = "";
  let savedFilename = "";
  let savedBytes: Buffer = Buffer.alloc(0);
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "casesini-p2-"));
    process.env.DATABASE_URL = "pglite://memory";
    process.env.UPLOAD_DIR = tempUploadDir;
    process.env.SEED_DEMO_DATA = "false";
    await ensureDbReady();

    savedBytes = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: { r: 10, g: 140, b: 210, alpha: 1 },
      },
    })
      .webp()
      .toBuffer();

    const saved = await saveMediaFromBuffer(
      savedBytes,
      "p2-stream-test",
      "image/webp"
    );
    savedFilename = saved.filename;
  });

  afterAll(async () => {
    await closeDb();
    process.env = savedEnv;
    if (tempUploadDir) {
      await fs.rm(tempUploadDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it("saveMediaFromBuffer validates magic bytes and enforces size caps", async () => {
    await expect(
      saveMediaFromBuffer(Buffer.from("not-an-image"), "bad", "image/webp")
    ).rejects.toThrow();

    await expect(
      saveMediaFromBuffer(Buffer.alloc(0), "empty", "image/webp")
    ).rejects.toThrow();

    await expect(
      saveMediaFromBuffer(
        Buffer.alloc(MAX_MEDIA_BYTES + 1),
        "too-big",
        "image/webp"
      )
    ).rejects.toThrow(/exceeds maximum/);
  });

  it("serves full 200 stream and HEAD metadata with Accept-Ranges: bytes", async () => {
    const req = new Request(
      `https://casesini.com/api/media/products/${savedFilename}`
    );
    const res = await getMedia(req, {
      params: Promise.resolve({ path: ["products", savedFilename] }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(Number(res.headers.get("content-length"))).toBe(savedBytes.length);
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.equals(savedBytes)).toBe(true);

    const headRes = await headMedia(
      new Request(`https://casesini.com/api/media/products/${savedFilename}`, {
        method: "HEAD",
      }),
      { params: Promise.resolve({ path: ["products", savedFilename] }) }
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("accept-ranges")).toBe("bytes");
    expect(Number(headRes.headers.get("content-length"))).toBe(savedBytes.length);
    expect((await headRes.arrayBuffer()).byteLength).toBe(0);
  });

  it("supports HTTP 206 byte ranges (explicit, open-ended, suffix) and 416 out-of-bounds", async () => {
    const total = savedBytes.length;

    // Explicit range: 0-15
    const r1 = await getMedia(
      new Request(`https://casesini.com/api/media/products/${savedFilename}`, {
        headers: { range: "bytes=0-15" },
      }),
      { params: Promise.resolve({ path: ["products", savedFilename] }) }
    );
    expect(r1.status).toBe(206);
    expect(r1.headers.get("content-range")).toBe(`bytes 0-15/${total}`);
    expect(r1.headers.get("content-length")).toBe("16");
    expect(Buffer.from(await r1.arrayBuffer()).equals(savedBytes.subarray(0, 16))).toBe(true);

    // Open-ended range: 10-
    const r2 = await getMedia(
      new Request(`https://casesini.com/api/media/products/${savedFilename}`, {
        headers: { range: "bytes=10-" },
      }),
      { params: Promise.resolve({ path: ["products", savedFilename] }) }
    );
    expect(r2.status).toBe(206);
    expect(r2.headers.get("content-range")).toBe(`bytes 10-${total - 1}/${total}`);
    expect(Buffer.from(await r2.arrayBuffer()).equals(savedBytes.subarray(10))).toBe(true);

    // Suffix range: -8
    const r3 = await getMedia(
      new Request(`https://casesini.com/api/media/products/${savedFilename}`, {
        headers: { range: "bytes=-8" },
      }),
      { params: Promise.resolve({ path: ["products", savedFilename] }) }
    );
    expect(r3.status).toBe(206);
    expect(r3.headers.get("content-range")).toBe(`bytes ${total - 8}-${total - 1}/${total}`);
    expect(Buffer.from(await r3.arrayBuffer()).equals(savedBytes.subarray(total - 8))).toBe(true);

    // Out-of-bounds range -> 416
    const r4 = await getMedia(
      new Request(`https://casesini.com/api/media/products/${savedFilename}`, {
        headers: { range: "bytes=999999-" },
      }),
      { params: Promise.resolve({ path: ["products", savedFilename] }) }
    );
    expect(r4.status).toBe(416);
    expect(r4.headers.get("content-range")).toBe(`bytes */${total}`);
  });

  it("filters published products by category in SQL via getPublishedProductsByCategory", async () => {
    const db = await ensureDbReady();
    const now = new Date();
    const baseContent = {
      title: "Sample",
      meta_title: "Sample",
      meta_description: "Sample desc",
      intro: "Intro",
      bullets: ["A"],
      specs: {},
      target_audience: "All",
      keywords: [],
    };

    await db.insert(schema.products).values([
      {
        id: "prod_p2_minipc",
        slug: "p2-mini-pc-pub",
        category: "mini-pc",
        status: "published",
        th_content: baseContent,
        en_content: baseContent,
        images: [],
        created_at: now,
        updated_at: now,
      },
      {
        id: "prod_p2_minipc_draft",
        slug: "p2-mini-pc-draft",
        category: "mini-pc",
        status: "draft",
        th_content: baseContent,
        en_content: baseContent,
        images: [],
        created_at: now,
        updated_at: now,
      },
      {
        id: "prod_p2_edge",
        slug: "p2-edge-ai-pub",
        category: "edge-ai",
        status: "published",
        th_content: baseContent,
        en_content: baseContent,
        images: [],
        created_at: now,
        updated_at: now,
      },
    ]);

    const miniPcs = await getPublishedProductsByCategory("mini-pc");
    expect(miniPcs.map((p) => p.slug)).toEqual(["p2-mini-pc-pub"]);
  });
});
