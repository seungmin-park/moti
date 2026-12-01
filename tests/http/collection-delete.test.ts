import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  collectionCreateResponseSchema,
  collectionDeleteResponseSchema,
  collectionRenameResponseSchema,
  errorResponseSchema,
  libraryReadResponseSchema,
  linkSaveResponseSchema,
  productChangeResponseSchema,
} from "../../src/features/library/presentation/library-dto";
import { createDatabaseFixture, type DatabaseFixture } from "../support/database";
import { HTTP_OWNER_SUBJECT, readDatabaseConfig } from "../support/database-config";
import { cookieHeader, signInCookies } from "../support/session";

const { appUrl } = readDatabaseConfig();
const origin = new URL(appUrl).origin;

let fixture: DatabaseFixture;
let cookie: string;
beforeEach(async () => {
  fixture = await createDatabaseFixture({ ownerGoogleSubject: HTTP_OWNER_SUBJECT });
  cookie = cookieHeader(await signInCookies(fixture.owner));
});
afterEach(async () => {
  if (!fixture) return;
  try { await fixture.cleanup(); } finally { await fixture.close(); }
});

function send(method: "POST" | "PATCH" | "DELETE", path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(new URL(path, appUrl), {
    method,
    redirect: "manual",
    headers: { cookie, origin, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function read(session = cookie) {
  const response = await fetch(new URL("/api/library", appUrl), { headers: { cookie: session } });
  expect(response.status).toBe(200);
  return libraryReadResponseSchema.parse(await response.json());
}

async function created(name: string) {
  const response = await send("POST", "/api/collections", { name });
  expect(response.status).toBe(201);
  return collectionCreateResponseSchema.parse(await response.json());
}

async function savedProduct(path: string, collectionIds: string[] = []) {
  const response = await send("POST", "/api/links", { url: `http://127.0.0.1:9/${path}`, option: "", collectionIds });
  expect(response.status).toBe(201);
  return linkSaveResponseSchema.parse(await response.json()).product;
}

describe("실제 HTTP 컬렉션 삭제", () => {
  it("소유자가 화면이 본 revision으로 DELETE하면 200과 id를 받고 새 세션에서도 컬렉션과 소속만 사라지고 상품은 같은 revision으로 남는다", async () => {
    const desk = await created("책상");
    const room = await created("방");
    const lamp = await savedProduct("lamp", [desk.id, room.id]);

    const response = await send("DELETE", `/api/collections/${desk.id}`, { revision: 1 });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(collectionDeleteResponseSchema.parse(await response.json())).toEqual({ id: desk.id });
    const library = await read(cookieHeader(await signInCookies(fixture.owner)));
    expect(library.collections).toEqual([room]);
    expect(library.products).toEqual([expect.objectContaining({ id: lamp.id, revision: 1, collectionIds: [room.id] })]);
    const kept = await send("PATCH", `/api/products/${lamp.id}`, { revision: 1, change: { type: "purchase" } });
    expect(kept.status).toBe(200);
    expect(productChangeResponseSchema.parse(await kept.json()).product.revision).toBe(2);
  });

  it("다른 곳에서 이름이 바뀐 컬렉션을 오래된 revision으로 지우면 409 revision_conflict이고, 지운 컬렉션을 다시 지우면 404 collection_missing이다", async () => {
    const desk = await created("책상");
    const renamed = await send("PATCH", `/api/collections/${desk.id}`, { revision: 1, name: "작업 공간" });
    const latest = collectionRenameResponseSchema.parse(await renamed.json());

    const late = await send("DELETE", `/api/collections/${desk.id}`, { revision: 1 });
    expect(late.status).toBe(409);
    expect(late.headers.get("cache-control")).toContain("no-store");
    expect(errorResponseSchema.parse(await late.json()).error).toBe("revision_conflict");
    expect((await read()).collections).toEqual([latest]);

    expect((await send("DELETE", `/api/collections/${desk.id}`, { revision: latest.revision })).status).toBe(200);
    const again = await send("DELETE", `/api/collections/${desk.id}`, { revision: latest.revision });
    expect(again.status).toBe(404);
    expect(errorResponseSchema.parse(await again.json())).toEqual({ error: "collection_missing", message: "컬렉션을 찾을 수 없어요." });
  });

  it("지운 컬렉션을 담아 상품을 저장하면 422 collection_missing이다", async () => {
    const desk = await created("책상");
    const lamp = await savedProduct("stale", [desk.id]);
    expect((await send("DELETE", `/api/collections/${desk.id}`, { revision: 1 })).status).toBe(200);

    const stale = await send("PATCH", `/api/products/${lamp.id}`, {
      revision: 1, change: { type: "details", title: null, note: "다른 탭", collectionIds: [desk.id] },
    });

    expect(stale.status).toBe(422);
    expect(errorResponseSchema.parse(await stale.json()).error).toBe("collection_missing");
  });

  it.each([
    ["revision 없는 본문", {}, "application/json", 400, "invalid_input"],
    ["0 revision", { revision: 0 }, "application/json", 400, "invalid_input"],
    ["JSON이 아닌 본문", "revision=1", "text/plain", 415, "unsupported_media_type"],
    ["16KiB를 넘는 본문", JSON.stringify({ revision: 1, padding: "x".repeat(17 * 1024) }), "application/json", 413, "payload_too_large"],
  ])("Given %s When DELETE하면 Then 계약에 맞는 오류이고 컬렉션을 지우지 않는다", async (_, body, type, status, code) => {
    const desk = await created("책상");
    const response = await send("DELETE", `/api/collections/${desk.id}`, body, { "content-type": type });
    expect(response.status).toBe(status);
    expect(errorResponseSchema.parse(await response.json()).error).toBe(code);
    expect((await read()).collections).toEqual([desk]);
  });

  it("다른 출처의 DELETE는 소유자 세션이어도 403이고, 세션 없는 DELETE는 401이며 컬렉션은 남는다", async () => {
    const desk = await created("책상");

    const cross = await send("DELETE", `/api/collections/${desk.id}`, { revision: 1 }, { origin: "https://evil.example" });
    expect(cross.status).toBe(403);
    expect(errorResponseSchema.parse(await cross.json()).error).toBe("cross_origin");
    const anonymous = await send("DELETE", `/api/collections/${desk.id}`, { revision: 1 }, { cookie: "" });
    expect(anonymous.status).toBe(401);
    expect(errorResponseSchema.parse(await anonymous.json()).error).toBe("signed_out");

    expect((await read()).collections).toEqual([desk]);
  });
});
