import sourceList from "../../../scripts/unkernel-sources.json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeBucket, type FakeBucket } from "../test/fake-r2";
import { handleRequest, init } from "./handler";
import { parseSimpleRange } from "./http";
import type { Env } from "./r2";
import { resolveRoute } from "./route";

const HOST = "https://runtime-images.fukuemon.dev";
const PLAY = "https://play.fukuemon.dev";
const UPLOADED = new Date("2026-12-01T00:00:00.789Z");
const LAST_MODIFIED = "Tue, 01 Dec 2026 00:00:00 GMT";
const ETAG = '"0123456789abcdef"';
const ETAG_BARE = "0123456789abcdef";
const IMMUTABLE = "public, max-age=31536000, immutable";

const EROFS = "/images/os/node/os01/pruned.erofs";
const NM = "/images/nm/react/nm01/nm-pb.erofs";
const KERNEL = "/images/kernel/0.3.0/unkernel-smp.wasm";
const MANIFEST = "/images/node/react.json";
const SOURCE = "/images/sources/gcc/15.2.0-r5-0123abcd.tar";

const bytes = Uint8Array.from({ length: 100 }, (_, index) => index);

let bucket: FakeBucket;
let env: Env;

beforeEach(() => {
  bucket = createFakeBucket();
  for (const path of [EROFS, NM, KERNEL, MANIFEST, SOURCE]) {
    bucket.put(path.slice(1), bytes, ETAG, UPLOADED);
  }
  for (const dir of ["os/node/os01", "nm/react/nm01", "kernel/0.3.0"]) {
    bucket.put(`images/${dir}/NOTICE.md`, bytes, ETAG, UPLOADED);
    bucket.put(`images/${dir}/sbom.json`, bytes, ETAG, UPLOADED);
  }
  env = { IMAGES: bucket, ALLOWED_ORIGIN: PLAY };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return handleRequest(new Request(`${HOST}${path}`, init), env);
}

async function body(response: Response): Promise<Uint8Array> {
  return new Uint8Array(await response.arrayBuffer());
}

describe("200 の応答", () => {
  it.each([
    [EROFS, "application/octet-stream", IMMUTABLE],
    [NM, "application/octet-stream", IMMUTABLE],
    [SOURCE, "application/x-tar", IMMUTABLE],
    [MANIFEST, "application/json; charset=utf-8", "no-cache"],
    ["/images/os/node/os01/NOTICE.md", "text/markdown; charset=utf-8", "no-cache"],
    ["/images/nm/react/nm01/NOTICE.md", "text/markdown; charset=utf-8", "no-cache"],
    ["/images/kernel/0.3.0/NOTICE.md", "text/markdown; charset=utf-8", "no-cache"],
    ["/images/os/node/os01/sbom.json", "application/json; charset=utf-8", "no-cache"],
    ["/images/nm/react/nm01/sbom.json", "application/json; charset=utf-8", "no-cache"],
    ["/images/kernel/0.3.0/sbom.json", "application/json; charset=utf-8", "no-cache"],
  ])(
    "%s は Content-Type と Cache-Control を返し、Content-Encoding を付けない",
    async (path, type, cache) => {
      const response = await call(path);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe(type);
      expect(response.headers.get("Cache-Control")).toBe(cache);
      expect(response.headers.get("Content-Encoding")).toBeNull();
      expect(response.headers.get("ETag")).toBe(ETAG);
      expect(response.headers.get("Last-Modified")).toBe(LAST_MODIFIED);
      expect(response.headers.get("Accept-Ranges")).toBe("bytes");
      expect(response.headers.get("Content-Length")).toBe("100");
      expect(await body(response)).toEqual(bytes);
    },
  );

  it("カーネルは application/wasm と Content-Encoding: br で返す", async () => {
    const response = await call(KERNEL);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/wasm");
    expect(response.headers.get("Content-Encoding")).toBe("br");
    expect(response.headers.get("Cache-Control")).toBe(IMMUTABLE);
    expect(response.headers.get("ETag")).toBe(ETAG);
    expect(response.headers.get("Content-Length")).toBe("100");
  });

  it(".erofs は Accept-Encoding に gzip と br があっても Content-Encoding を付けない", async () => {
    const response = await call(EROFS, { headers: { "Accept-Encoding": "gzip, br" } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Encoding")).toBeNull();
  });

  it("弱い ETag の R2 の値は、強い ETag にして返す", async () => {
    bucket.put(EROFS.slice(1), bytes, `W/${ETAG}`, UPLOADED);
    const response = await call(EROFS);
    expect(response.headers.get("ETag")).toBe(ETAG);
  });

  it("本文の無い R2 のオブジェクトの HEAD は、Content-Length を返し本文を返さない", async () => {
    const response = await call(EROFS, { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe("100");
    expect(await body(response)).toHaveLength(0);
    expect(bucket.getCalls).toHaveLength(0);
  });

  it("オブジェクトが無いときは 404 を返す", async () => {
    bucket.objects.delete(EROFS.slice(1));
    expect((await call(EROFS)).status).toBe(404);
  });
});

describe("Range", () => {
  it.each([
    ["bytes=0-9", 0, 9, { offset: 0, length: 10 }, false],
    ["bytes=90-", 90, 99, { offset: 90 }, false],
    ["bytes=-10", 90, 99, { offset: 90, length: 10 }, true],
    ["bytes=95-200", 95, 99, { offset: 95, length: 106 }, false],
    ["bytes=-500", 0, 99, { offset: 0, length: 100 }, true],
    ["bytes=0-0", 0, 0, { offset: 0, length: 1 }, false],
  ])("%s は 206 と Content-Range を返す", async (range, start, end, expectedRange, usesHead) => {
    const response = await call(EROFS, { headers: { Range: range } });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe(`bytes ${start}-${end}/100`);
    expect(response.headers.get("Content-Length")).toBe(String(end - start + 1));
    expect(response.headers.get("ETag")).toBe(ETAG);
    expect(await body(response)).toEqual(bytes.slice(start, end + 1));
    expect(bucket.headCalls).toEqual(usesHead ? [EROFS.slice(1)] : []);
    expect(bucket.getCalls).toEqual([
      {
        key: EROFS.slice(1),
        range: expectedRange,
        ...(usesHead ? { etagMatches: ETAG_BARE } : {}),
      },
    ]);
  });

  it.each(["bytes=100-", "bytes=200-300", "bytes=-0"])("%s は 416 を返す", async (range) => {
    const response = await call(MANIFEST, { headers: { Range: range } });
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */100");
    expect(bucket.getCalls).toHaveLength(0);
  });

  it("大きさ 0 のオブジェクトへの末尾の Range は 416 を返す", async () => {
    bucket.put(EROFS.slice(1), new Uint8Array(0), ETAG, UPLOADED);
    const response = await call(EROFS, { headers: { Range: "bytes=-5" } });
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */0");
  });

  it.each(["bytes=0-1,5-6", "items=0-1", "bytes=abc", "bytes=-", "bytes=9-3"])(
    "%s は無視して 200 で全体を返す",
    async (range) => {
      const response = await call(EROFS, { headers: { Range: range } });
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Range")).toBeNull();
      expect(await body(response)).toEqual(bytes);
    },
  );

  it("HEAD の Range は 206 と Content-Range を返し、本文を返さない", async () => {
    const response = await call(EROFS, { method: "HEAD", headers: { Range: "bytes=10-19" } });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 10-19/100");
    expect(response.headers.get("Content-Length")).toBe("10");
    expect(bucket.getCalls).toHaveLength(0);
  });
});

describe("ソースの控え", () => {
  it("一覧の全ての組の tar を許可し、キーはパスから先頭の / を除いた値にする", () => {
    expect(sourceList.groups).toHaveLength(10);
    for (const { name, version, tar } of sourceList.groups) {
      const key = `images/sources/${name}/${version}-${tar.sha256.slice(0, 8)}.tar`;
      expect(resolveRoute(`${HOST}/${key}`)).toMatchObject({ kind: "route", route: { key } });
    }
  });

  it.each(["bytes=0-9", "bytes=90-", "bytes=-10"])("%s は 206 を返す", async (range) => {
    const response = await call(SOURCE, { headers: { Range: range } });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toMatch(/^bytes \d+-\d+\/100$/);
  });

  it("HEAD は Content-Length を返し、本文を返さない", async () => {
    const response = await call(SOURCE, { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe("100");
    expect(await body(response)).toHaveLength(0);
    expect(bucket.getCalls).toHaveLength(0);
  });

  it.each([
    "/images/sources/openssl/3.5.9.tar",
    "/images/sources/gcc-extra/15.2.0.tar",
    "/images/sources/gcc/15.2.0.tar.gz",
    "/images/sources/gcc/15.2.0",
    "/images/sources/gcc/aports/APKBUILD",
    "/images/sources/gcc/.tar",
    "/images/sources/gcc.tar",
  ])("%s は 404 を返す", async (path) => {
    expect((await call(path)).status).toBe(404);
  });

  it.each([
    "/images/sources/gcc/..%2f15.2.0.tar",
    "/images/sources/gcc/15%2e2.tar",
    "/images/sources/gcc/15..2.tar",
    "/images/sources//15.2.0.tar",
  ])("%s は 400 を返す", (path) => {
    expect(resolveRoute(`${HOST}${path}`)).toEqual({ kind: "bad" });
  });
});

describe("If-Range", () => {
  it("強い ETag が一致すると 206 を返す", async () => {
    const response = await call(EROFS, { headers: { Range: "bytes=0-9", "If-Range": ETAG } });
    expect(response.status).toBe(206);
  });

  it("Last-Modified が一致すると 206 を返す", async () => {
    const response = await call(EROFS, {
      headers: { Range: "bytes=0-9", "If-Range": LAST_MODIFIED },
    });
    expect(response.status).toBe(206);
  });

  it.each([
    ['"other"', "別の ETag"],
    [`W/${ETAG}`, "弱い ETag"],
    ["Mon, 30 Nov 2026 00:00:00 GMT", "別の日付"],
    ["not-a-date", "読めない値"],
  ])("%s（%s）は一致せず、200 で全体を返す", async (ifRange) => {
    const response = await call(EROFS, { headers: { Range: "bytes=0-9", "If-Range": ifRange } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Range")).toBeNull();
    expect(await body(response)).toEqual(bytes);
  });

  it("Range が無いときの If-Range は無視して 200 を返す", async () => {
    const response = await call(EROFS, { headers: { "If-Range": ETAG } });
    expect(response.status).toBe(200);
  });
});

describe("If-None-Match", () => {
  it.each([ETAG, `W/${ETAG}`, `"x", ${ETAG}`, "*"])("%s は 304 を返す", async (value) => {
    const response = await call(EROFS, { headers: { "If-None-Match": value } });
    expect(response.status).toBe(304);
    expect(response.headers.get("ETag")).toBe(ETAG);
    expect(response.headers.get("Cache-Control")).toBe(IMMUTABLE);
    expect(await body(response)).toHaveLength(0);
    expect(bucket.getCalls).toHaveLength(0);
  });

  it("一致しない ETag は 200 を返す", async () => {
    const response = await call(EROFS, { headers: { "If-None-Match": '"other"' } });
    expect(response.status).toBe(200);
  });

  it("Range より先に If-None-Match を判定する", async () => {
    const response = await call(EROFS, {
      headers: { Range: "bytes=0-9", "If-None-Match": ETAG },
    });
    expect(response.status).toBe(304);
  });
});

describe("CORS", () => {
  it("許可する origin には Allow-Origin と Expose-Headers を返す", async () => {
    const response = await call(EROFS, { headers: { Origin: PLAY } });
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
    expect(response.headers.get("Access-Control-Expose-Headers")).toBe(
      "ETag, Last-Modified, Content-Range, Content-Length, Accept-Ranges",
    );
    expect(response.headers.get("Vary")).toBe("Origin");
  });

  it.each([
    "https://dev-play.fukuemon.dev",
    "https://play.fukuemon.dev.evil.example",
    "http://play.fukuemon.dev",
    "https://PLAY.fukuemon.dev",
  ])("許可しない origin（%s）には Allow-Origin を返さない", async (origin) => {
    const response = await call(EROFS, { headers: { Origin: origin } });
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(response.headers.get("Access-Control-Expose-Headers")).toBeNull();
    expect(response.headers.get("Vary")).toBe("Origin");
  });

  it("Origin が無い要求にも Vary: Origin を返す", async () => {
    const response = await call(EROFS);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(response.headers.get("Vary")).toBe("Origin");
  });

  it("ALLOWED_ORIGIN が空のときは、どの origin も許可しない", async () => {
    env = { IMAGES: bucket, ALLOWED_ORIGIN: "" };
    const response = await call(EROFS, { headers: { Origin: "" } });
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("エラー応答にも CORS のヘッダを返す", async () => {
    const notFound = await call("/images/os/node/none/pruned.erofs", { headers: { Origin: PLAY } });
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
    const unsatisfiable = await call(EROFS, { headers: { Origin: PLAY, Range: "bytes=500-" } });
    expect(unsatisfiable.status).toBe(416);
    expect(unsatisfiable.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
  });

  it("preflight は 204 と許可するメソッドとヘッダを返す", async () => {
    const response = await call(KERNEL, {
      method: "OPTIONS",
      headers: {
        Origin: PLAY,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "range, if-range, if-none-match",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET, HEAD, OPTIONS");
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe(
      "Range, If-Range, If-None-Match",
    );
    expect(response.headers.get("Access-Control-Max-Age")).toBe("86400");
    expect(response.headers.get("Vary")).toBe("Origin");
    expect(bucket.headCalls).toHaveLength(0);
  });

  it("許可しない origin の preflight には Allow-Origin を付けない", async () => {
    const response = await call(KERNEL, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(response.headers.get("Access-Control-Allow-Methods")).toBeNull();
    expect(response.headers.get("Vary")).toBe("Origin");
  });
});

describe("パスと method", () => {
  it.each([
    ["/images/%2e%2e/os/node/os01/pruned.erofs", 404],
    ["/images/os/node/%2e%2e/pruned.erofs", 404],
    ["/images/os/node/os01%2fx/pruned.erofs", 400],
    ["/images/os/node/os..01/pruned.erofs", 400],
    ["/images/os//node/os01/pruned.erofs", 400],
    ["/images/os/node/os01/", 400],
    ["/images/%252e%252e/x", 400],
  ])(
    "正規化後に危険（400）か対象外（404）になるパス（%s）は %i を返し、R2 を読まない",
    async (path, status) => {
      const response = await call(path);
      expect(response.status).toBe(status);
      expect(bucket.headCalls).toHaveLength(0);
    },
  );

  it("\\ は URL の解析で / になるので、許可するパターンに一致したキーだけを読む", async () => {
    const response = await call("/images/os/node/os01\\pruned.erofs");
    expect(response.status).toBe(200);
    expect(bucket.headCalls).toHaveLength(0);
    expect(bucket.getCalls).toEqual([{ key: EROFS.slice(1) }]);
  });

  it("生の URL の %2e%2e と空のセグメントと \\ は 400 を返す", () => {
    for (const path of [
      "/images/%2e%2e/x",
      "/images/os/../x",
      "/images/os//x",
      "/images/os\\x",
      "/images/./x",
      "/images/os/",
    ]) {
      expect(resolveRoute(`${HOST}${path}`)).toEqual({ kind: "bad" });
    }
  });

  it.each([
    "/",
    "/other/file",
    "/images/os/node/os01/other.erofs",
    "/images/os/node/os01/pruned.erofs/extra",
    "/images/nm/react/nm-pb.erofs",
    "/images/node/react.erofs",
    "/images/kernel/0.3.0/unkernel.wasm",
    "/images/os/node/.hidden/pruned.erofs",
  ])("対象外のパス（%s）は 404 を返す", async (path) => {
    expect((await call(path)).status).toBe(404);
  });

  it("クエリとフラグメントは、パスの判定に含めない", () => {
    expect(resolveRoute(`${HOST}${EROFS}?x=%2e%2e#a`)).toMatchObject({ kind: "route" });
    expect(resolveRoute(`${HOST}${EROFS}#a`)).toMatchObject({ kind: "route" });
    expect(resolveRoute(HOST)).toEqual({ kind: "none" });
  });

  it.each(["POST", "PUT", "DELETE", "PATCH"])("%s は 405 と Allow を返す", async (method) => {
    const response = await call(EROFS, { method, headers: { Origin: PLAY } });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD, OPTIONS");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
  });
});

describe("R2 の読み取りの失敗", () => {
  it("head の後にオブジェクトが消えたときは 404 を返す", async () => {
    bucket.getMissing = true;
    expect((await call(MANIFEST)).status).toBe(404);
  });

  it("2 回続けて入れ替わったときは 503 と Retry-After と no-store と CORS を返す", async () => {
    bucket.getEtagOverride = '"replaced"';
    const response = await call(MANIFEST, { headers: { Origin: PLAY } });
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
    expect(response.headers.get("Vary")).toBe("Origin");
    expect(bucket.headCalls).toHaveLength(2);
    expect(bucket.getCalls).toHaveLength(2);
  });

  it("1 回目の get で入れ替わっても、head からやり直して 2 回目で成功する", async () => {
    let swaps = 0;
    bucket.beforeGet = () => {
      if (swaps++ === 0) bucket.put(MANIFEST.slice(1), bytes, '"swapped"', UPLOADED);
    };
    const response = await call(MANIFEST);
    expect(response.status).toBe(200);
    expect(response.headers.get("ETag")).toBe('"swapped"');
    expect(await body(response)).toEqual(bytes);
    expect(bucket.headCalls).toHaveLength(2);
    expect(bucket.getCalls).toEqual([
      { key: MANIFEST.slice(1), etagMatches: ETAG_BARE },
      { key: MANIFEST.slice(1), etagMatches: "swapped" },
    ]);
  });

  it("やり直しの head でオブジェクトが消えていたら 404 を返す", async () => {
    bucket.beforeGet = () => {
      bucket.put(MANIFEST.slice(1), bytes, '"swapped"', UPLOADED);
      bucket.objects.delete(MANIFEST.slice(1));
    };
    expect((await call(MANIFEST)).status).toBe(404);
  });

  it("get には、引用符を外した ETag を onlyIf で渡す", async () => {
    await call(MANIFEST);
    expect(bucket.getCalls).toEqual([{ key: MANIFEST.slice(1), etagMatches: ETAG_BARE }]);
  });

  it("onlyIf に合わず R2 が本文を返さない状態が続くと 503 を返す", async () => {
    let swaps = 0;
    bucket.beforeGet = () => bucket.put(MANIFEST.slice(1), bytes, `"swapped-${swaps++}"`, UPLOADED);
    expect((await call(MANIFEST)).status).toBe(503);
  });

  it("get が本文を返さない状態が続くと 503 を返す", async () => {
    bucket.getWithoutBody = true;
    expect((await call(MANIFEST)).status).toBe(503);
  });
});

describe("事前 head 省略（1 往復経路とフォールバック）", () => {
  it("parseSimpleRange は単純な単一 Range だけを解析する", () => {
    expect(parseSimpleRange("bytes=0-9")).toEqual({ kind: "bounded", start: 0, end: 9 });
    expect(parseSimpleRange("bytes=90-")).toEqual({ kind: "open", start: 90 });
    expect(parseSimpleRange("bytes=0-0")).toEqual({ kind: "bounded", start: 0, end: 0 });
    expect(parseSimpleRange("bytes=-10")).toBeUndefined();
    expect(parseSimpleRange("bytes=9-3")).toBeUndefined();
    expect(parseSimpleRange("bytes=0-1,5-6")).toBeUndefined();
    expect(parseSimpleRange("items=0-9")).toBeUndefined();
    expect(parseSimpleRange("bytes=abc")).toBeUndefined();
    expect(parseSimpleRange("bytes=-")).toBeUndefined();
    expect(parseSimpleRange("bytes=9007199254740992-")).toBeUndefined();
    expect(parseSimpleRange("bytes=0-9007199254740992")).toBeUndefined();
  });

  it("全範囲 200 は head を呼ばず R2 get 1 往復で返す", async () => {
    const response = await call(EROFS, { headers: { Origin: PLAY } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe("100");
    expect(response.headers.get("ETag")).toBe(ETAG);
    expect(response.headers.get("Access-Control-Expose-Headers")).toBe(
      "ETag, Last-Modified, Content-Range, Content-Length, Accept-Ranges",
    );
    expect(await body(response)).toEqual(bytes);
    expect(bucket.headCalls).toHaveLength(0);
    expect(bucket.getCalls).toEqual([{ key: EROFS.slice(1) }]);
  });

  it.each([
    ["bytes=0-9", 0, 9, { offset: 0, length: 10 }],
    ["bytes=90-", 90, 99, { offset: 90 }],
    ["bytes=95-200", 95, 99, { offset: 95, length: 106 }],
  ])("%s は head を呼ばず 206 を返す", async (range, start, end, expectedRange) => {
    const response = await call(EROFS, { headers: { Origin: PLAY, Range: range } });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe(`bytes ${start}-${end}/100`);
    expect(response.headers.get("Content-Length")).toBe(String(end - start + 1));
    expect(response.headers.get("Access-Control-Expose-Headers")).toBe(
      "ETag, Last-Modified, Content-Range, Content-Length, Accept-Ranges",
    );
    expect(await body(response)).toEqual(bytes.slice(start, end + 1));
    expect(bucket.headCalls).toHaveLength(0);
    expect(bucket.getCalls).toEqual([{ key: EROFS.slice(1), range: expectedRange }]);
  });

  it("1 往復経路でオブジェクトが無いときは head を呼ばず 404 と CORS を返す", async () => {
    bucket.objects.delete(EROFS.slice(1));
    const response = await call(EROFS, { headers: { Origin: PLAY, Range: "bytes=0-9" } });
    expect(response.status).toBe(404);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
    expect(bucket.headCalls).toHaveLength(0);
    expect(bucket.getCalls).toEqual([{ key: EROFS.slice(1), range: { offset: 0, length: 10 } }]);
  });

  it.each(["bytes=100-", "bytes=200-300"])(
    "1 往復経路で範囲外（%s）は get 例外から head 経由へフォールバックして 416 を返す",
    async (range) => {
      const response = await call(EROFS, { headers: { Origin: PLAY, Range: range } });
      expect(response.status).toBe(416);
      expect(response.headers.get("Content-Range")).toBe("bytes */100");
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
      expect(bucket.headCalls).toEqual([EROFS.slice(1)]);
      expect(bucket.getCalls).toHaveLength(1);
      expect(bucket.canceledBodies).toBe(0);
    },
  );

  it("1 往復経路で大きさ 0 のオブジェクトへの単純 Range は get 例外から head 経由へフォールバックして 416 を返す", async () => {
    bucket.put(EROFS.slice(1), new Uint8Array(0), ETAG, UPLOADED);
    const response = await call(EROFS, { headers: { Range: "bytes=0-0" } });
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */0");
    expect(bucket.headCalls).toEqual([EROFS.slice(1)]);
    expect(bucket.getCalls).toHaveLength(1);
    expect(bucket.canceledBodies).toBe(0);
  });

  it.each(["bytes=100-", "bytes=200-300"])(
    "1 往復経路で範囲外（%s）に本文が返ったときはストリームを閉じて 416 を返す",
    async (range) => {
      bucket.returnBodyOnOutOfRange = true;
      const response = await call(EROFS, { headers: { Origin: PLAY, Range: range } });
      expect(response.status).toBe(416);
      expect(response.headers.get("Content-Range")).toBe("bytes */100");
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe(PLAY);
      expect(bucket.headCalls).toHaveLength(0);
      expect(bucket.getCalls).toHaveLength(1);
      expect(bucket.canceledBodies).toBe(1);
    },
  );

  it("1 往復経路で大きさ 0 のオブジェクトへの単純 Range に本文が返ったときはストリームを閉じて 416 を返す", async () => {
    bucket.put(EROFS.slice(1), new Uint8Array(0), ETAG, UPLOADED);
    bucket.returnBodyOnOutOfRange = true;
    const response = await call(EROFS, { headers: { Range: "bytes=0-0" } });
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */0");
    expect(bucket.headCalls).toHaveLength(0);
    expect(bucket.getCalls).toHaveLength(1);
    expect(bucket.canceledBodies).toBe(1);
  });

  it("Brotli カーネルの 1 往復経路でも head を呼ばず encodeBody: manual を維持する", async () => {
    const OriginalResponse = globalThis.Response;
    const capturedInits: (ResponseInit | undefined)[] = [];
    vi.stubGlobal(
      "Response",
      new Proxy(OriginalResponse, {
        construct(target, args: ConstructorParameters<typeof Response>): Response {
          capturedInits.push(args[1]);
          return new target(...args);
        },
      }),
    );

    const response = await call(KERNEL, { headers: { Origin: PLAY } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Encoding")).toBe("br");
    expect(response.headers.get("Content-Length")).toBe("100");
    expect(await body(response)).toEqual(bytes);
    expect(bucket.headCalls).toHaveLength(0);
    expect(bucket.getCalls).toEqual([{ key: KERNEL.slice(1) }]);
    expect(capturedInits).toContainEqual(expect.objectContaining({ encodeBody: "manual" }));
  });

  it.each<[string, string, RequestInit, number]>([
    ["HEAD", EROFS, { method: "HEAD" }, 200],
    ["no-cache JSON", MANIFEST, {}, 200],
    ["NOTICE.md", "/images/os/node/os01/NOTICE.md", {}, 200],
    ["sbom.json", "/images/os/node/os01/sbom.json", {}, 200],
    ["If-None-Match", EROFS, { headers: { "If-None-Match": ETAG } }, 304],
    ["If-Range", EROFS, { headers: { Range: "bytes=0-9", "If-Range": ETAG } }, 206],
    ["suffix Range", EROFS, { headers: { Range: "bytes=-10" } }, 206],
    ["不正 Range（逆転）", EROFS, { headers: { Range: "bytes=9-3" } }, 200],
    ["不正 Range（複数）", EROFS, { headers: { Range: "bytes=0-1,5-6" } }, 200],
  ])("%s は既存の head 経由経路へフォールバックする", async (_, path, requestInit, status) => {
    const response = await call(path, requestInit);
    expect(response.status).toBe(status);
    expect(bucket.headCalls).toEqual([path.slice(1)]);
  });

  it("1 往復経路の get が例外を投げたときは head 経由へフォールバックして 416 を返す", async () => {
    let calls = 0;
    bucket.beforeGet = () => {
      if (calls++ === 0) throw new Error("The requested range is not satisfiable (10039)");
    };
    const response = await call(EROFS, { headers: { Range: "bytes=200-300" } });
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */100");
    expect(bucket.headCalls).toEqual([EROFS.slice(1)]);
    expect(bucket.getCalls).toHaveLength(1);
  });

  it("1 往復経路の get が通常取得で例外を投げたときは head 経由へフォールバックして 200 を返す", async () => {
    let calls = 0;
    bucket.beforeGet = () => {
      if (calls++ === 0) throw new Error("transient R2 error");
    };
    const response = await call(EROFS);
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual(bytes);
    expect(bucket.headCalls).toEqual([EROFS.slice(1)]);
    expect(bucket.getCalls).toEqual([
      { key: EROFS.slice(1) },
      { key: EROFS.slice(1), etagMatches: ETAG_BARE },
    ]);
  });

  it("1 往復経路の get で body が欠落したときは head 経由へフォールバックする", async () => {
    let calls = 0;
    bucket.beforeGet = () => {
      bucket.getWithoutBody = calls++ === 0;
    };
    const response = await call(EROFS);
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual(bytes);
    expect(bucket.headCalls).toEqual([EROFS.slice(1)]);
    expect(bucket.getCalls).toEqual([
      { key: EROFS.slice(1) },
      { key: EROFS.slice(1), etagMatches: ETAG_BARE },
    ]);
  });

  it("1 往復経路でもフォールバック後でも body 欠落が続くと 503 を返す", async () => {
    bucket.getWithoutBody = true;
    const response = await call(EROFS);
    expect(response.status).toBe(503);
    expect(bucket.headCalls).toEqual([EROFS.slice(1), EROFS.slice(1)]);
  });
});

describe("Response の初期値", () => {
  it("Content-Encoding があるときは encodeBody を manual にする", () => {
    const headers = new Headers({ "Content-Encoding": "br" });
    expect(init(200, headers)).toEqual({ status: 200, headers, encodeBody: "manual" });
  });

  it("Content-Encoding が無いときは encodeBody を付けない", () => {
    const headers = new Headers();
    expect(init(206, headers)).toEqual({ status: 206, headers });
  });
});
