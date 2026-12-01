import { describe, expect, it, vi } from "vitest";
import type { Access } from "../../auth/domain/access";
import {
  toLinkSaveCommand,
  type CollectionDeleteCommand,
  type CollectionDeleteResult,
  type LibraryRestoreResult,
  type PictureViewResult,
  type ProductDeleteCommand,
  type ProductDeleteResult,
} from "../application/commands";
import {
  LibraryError,
  type Collection,
  type CollectionId,
  type Library,
  type LibraryBackup,
  type Product,
  type ProductId,
} from "../domain/library";
import type { PictureClearCommand, PicturePasteCommand, PicturePasteResult } from "../application/picture-paste";
import type { CollectionRequest } from "../../metadata/application/collection";
import type { MetadataRetryCommand, MetadataRetryResult, MetadataWakeCommand, MetadataWakeResult } from "../../metadata/application/commands";
import type { ShareKeyIssueCommand, ShareKeyIssueResult, ShareKeyRevokeCommand } from "../../share/application/commands";
import type { ShareKey, ShareKeyId, ShareSecret } from "../../share/domain/share-key";
import {
  shareKeyIssueResponseSchema,
  shareKeyReadResponseSchema,
  shareKeyRevokeResponseSchema,
} from "../../share/presentation/share-dto";
import type {
  WorkerKeyIssueCommand,
  WorkerKeyIssueResult,
  WorkerKeyRevokeCommand,
  WorkerReadResult,
} from "../../worker/application/commands";
import type { WorkerKey, WorkerKeyId, WorkerRun, WorkerSecret } from "../../worker/domain/worker";
import {
  workerKeyIssueResponseSchema,
  workerKeyRevokeResponseSchema,
  workerReadResponseSchema,
} from "../../worker/presentation/worker-dto";
import { MAX_BACKUP_BYTES, readLibraryBackup, toLibraryBackupDocument } from "./library-backup";
import { createLibraryHandlers } from "./library-handlers";
import {
  MAX_PICTURE_PASTE_BYTES,
  collectionCreateResponseSchema,
  errorResponseSchema,
  libraryReadResponseSchema,
  collectionRenameResponseSchema,
  linkSaveResponseSchema,
  metadataRetryResponseSchema,
  metadataWakeResponseSchema,
  productChangeResponseSchema,
  productDeleteResponseSchema,
  collectionDeleteResponseSchema,
} from "./library-dto";

const origin = "https://moti.test";
const signedUrl = "https://project.supabase.test/storage/v1/object/sign/product-pictures/a/b/c-1.webp?token=signed";
const allowed: Access = { kind: "allowed", userId: "user-1" };
const collection = {
  id: "11111111-1111-4111-8111-111111111111" as CollectionId,
  name: "책상",
  revision: 1,
  createdAt: "2026-11-11T00:00:00.000Z",
  updatedAt: "2026-11-11T00:00:00.000Z",
} satisfies Collection;
const product = {
  id: "22222222-2222-4222-8222-222222222222" as ProductId,
  sourceUrl: "https://example.com/item",
  identityUrl: "https://example.com/item",
  option: "",
  shop: "example.com",
  title: "새로 담은 상품",
  note: "",
  revision: 1,
  collectionIds: [],
  addedAt: "2026-11-11T00:00:00.000Z",
  updatedAt: "2026-11-11T00:00:00.000Z",
  purchase: { status: "wish" },
  metadata: { phase: "queued", generation: 1, attempts: 0, stalled: false },
  lastSuccessfulPrice: null,
  priceCheck: null,
  wishPrice: null,
  picture: null,
} satisfies Product;
const pastedProduct = {
  ...product,
  revision: 2,
  picture: { version: "77777777-7777-4777-8777-777777777777", pasted: true },
} satisfies Product;
const backup = {
  collections: [{ name: "책상", createdAt: "2026-11-11T00:00:00.000Z" }],
  products: [{
    sourceUrl: "https://example.com/item?utm_source=x",
    identityUrl: "https://example.com/item",
    option: "",
    shop: "example.com",
    collectedTitle: "무선 헤드폰",
    ownerTitle: "내 헤드폰",
    note: "선물용",
    collectionNames: ["책상"],
    addedAt: "2026-11-11T00:00:00.000Z",
    purchase: { status: "purchased", date: null, price: { amountMinor: 0, currency: "KRW" } },
    lastSuccessfulPrice: null,
    wishPrice: null,
  }],
} satisfies LibraryBackup;

const shareKey = {
  id: "44444444-4444-4444-8444-444444444444" as ShareKeyId,
  hint: "a1B2",
  createdAt: "2026-11-13T05:00:00.000Z",
  lastUsedAt: null,
  revokedAt: null,
} satisfies ShareKey;
const shareSecret = `moti_sk_${"AbcdEfghIjklMnopQrstUvwxYz0123456789-_Aa1B2"}` as ShareSecret;
const workerKey = {
  id: "55555555-5555-4555-8555-555555555555" as WorkerKeyId,
  hint: "Wk9_",
  createdAt: "2026-11-13T05:00:00.000Z",
  lastUsedAt: "2026-11-13T05:17:00.000Z",
  revokedAt: null,
} satisfies WorkerKey;
const workerSecret = `moti_wk_${"AbcdEfghIjklMnopQrstUvwxYz0123456789-_AWk9_"}` as WorkerSecret;
const workerRun = {
  id: "66666666-6666-4666-8666-666666666666",
  startedAt: "2026-11-13T05:17:00.000Z",
  finishedAt: "2026-11-13T05:17:40.000Z",
  state: "done",
  collections: { collected: 2, failed: 1 },
  prices: { confirmed: 0, kept: 0 },
  failures: { timeout: 1 },
} satisfies WorkerRun;

function given(access: Access) {
  const service = {
    snapshot: vi.fn(async (): Promise<Library> => ({ products: [product], collections: [collection] })),
    saveLink: vi.fn(async () => ({ kind: "added" as const, product })),
    createCollection: vi.fn(async () => collection),
    openPicture: vi.fn(async (): Promise<PictureViewResult> => ({ kind: "found", url: signedUrl })),
    changeProduct: vi.fn(async (): Promise<Product> => product),
    deleteProduct: vi.fn(async (command: ProductDeleteCommand): Promise<ProductDeleteResult> => ({ productId: command.productId })),
    renameCollection: vi.fn(async (): Promise<Collection> => collection),
    deleteCollection: vi.fn(async (command: CollectionDeleteCommand): Promise<CollectionDeleteResult> => ({ collectionId: command.collectionId })),
    exportLibrary: vi.fn(async (): Promise<LibraryBackup> => backup),
    restoreLibrary: vi.fn(async (): Promise<LibraryRestoreResult> => ({ library: { products: [product], collections: [collection] }, replacedPictures: [] })),
  };
  const signOut = vi.fn(async () => {});
  // collect is a mock: scheduling the collection is itself the requirement, its work happens after the response.
  const collect = vi.fn<(request: CollectionRequest) => void>();
  const retry = vi.fn(async (command: MetadataRetryCommand): Promise<MetadataRetryResult> => ({
    kind: "requeued",
    product: { ...product, id: command.productId, metadata: { phase: "queued", generation: 2, attempts: 0, stalled: false } },
  }));
  // settleRestore is a mock too: handing the result over after the response is the requirement.
  const settleRestore = vi.fn<(result: LibraryRestoreResult) => void>();
  const shareKeys = {
    read: vi.fn(async (): Promise<ShareKey | null> => shareKey),
    issue: vi.fn(async (command: ShareKeyIssueCommand): Promise<ShareKeyIssueResult> => {
      void command;
      return { key: shareKey, secret: shareSecret };
    }),
    revoke: vi.fn(async (command: ShareKeyRevokeCommand): Promise<ShareKey> => ({
      ...shareKey, id: command.keyId, revokedAt: "2026-11-13T06:00:00.000Z",
    })),
  };
  const workerKeys = {
    read: vi.fn(async (): Promise<WorkerReadResult> => ({ key: workerKey, runs: [workerRun] })),
    issue: vi.fn(async (command: WorkerKeyIssueCommand): Promise<WorkerKeyIssueResult> => {
      void command;
      return { key: workerKey, secret: workerSecret };
    }),
    revoke: vi.fn(async (command: WorkerKeyRevokeCommand): Promise<WorkerKey> => ({
      ...workerKey, id: command.keyId, revokedAt: "2026-11-13T06:00:00.000Z",
    })),
  };
  const wake = vi.fn(async (command: MetadataWakeCommand): Promise<MetadataWakeResult> => {
    void command;
    return { products: [product] };
  });
  // collectAll is a mock: handing the woken products to collection after the response is the requirement.
  const collectAll = vi.fn<(requests: CollectionRequest[]) => void>();
  // sweep is a mock too: scheduling the leftover-picture cleanup after the wake's response is the requirement.
  const sweep = vi.fn<() => void>();
  const pictures = {
    paste: vi.fn(async (command: PicturePasteCommand): Promise<PicturePasteResult> => {
      void command;
      return { kind: "pasted", product: pastedProduct };
    }),
    clear: vi.fn(async (command: PictureClearCommand): Promise<Product> => {
      void command;
      return product;
    }),
  };
  const handlers = createLibraryHandlers(async () => ({
    access, service, signOut, collect, retry, settleRestore, shareKeys, workerKeys, wake, collectAll, sweep, pictures,
  }));
  return { handlers, service, signOut, collect, retry, settleRestore, shareKeys, workerKeys, wake, collectAll, sweep, pictures };
}

const get = () => new Request(`${origin}/api/library`);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${origin}${path}`, {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const link = { url: "https://example.com/item", option: "", collectionIds: [] };

async function errorOf(response: Response) {
  return errorResponseSchema.parse(await response.json());
}

describe("GET /api/library", () => {
  it("Given 허용한 Google 계정 When 보관함을 읽으면 Then 200과 계약에 맞는 보관함을 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(libraryReadResponseSchema.parse(await response.json())).toEqual({ products: [product], collections: [collection] });
    expect(service.snapshot).toHaveBeenCalledOnce();
  });

  it("Given 사진 사본이 있는 상품 When 보관함을 읽으면 Then 같은 출처의 사진 주소와 이번 사진 결과만 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    const version = "33333333-3333-4333-8333-333333333333";
    service.snapshot.mockResolvedValueOnce({
      products: [{
        ...product,
        metadata: {
          phase: "ready", generation: 2, attempts: 1, completedAt: "2026-11-12T00:00:00.000Z",
          image: { outcome: "failed", errorCode: "upload_failed" },
        },
        picture: { version, pasted: false },
      }],
      collections: [],
    });

    const body = libraryReadResponseSchema.parse(await (await handlers.getLibrary(get())).json());

    expect(body.products[0]).toMatchObject({
      metadata: { phase: "ready", image: { outcome: "failed", errorCode: "upload_failed" } },
      picture: { src: `/api/products/${product.id}/picture?v=${version}`, pasted: false },
    });
  });

  it("Given 오늘 가격을 다시 확인하지 못한 상품 When 보관함을 읽으면 Then 마지막 확인 가격과 함께 그 확인의 시각과 이유를 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    const kept = {
      ...product,
      lastSuccessfulPrice: { amountMinor: 9000, currency: "KRW", checkedAt: "2026-11-12T00:00:00.000Z" },
      priceCheck: { checkedAt: "2026-11-14T05:17:03.000Z", code: "timeout" as const },
    };
    service.snapshot.mockResolvedValueOnce({ products: [kept, { ...product, id: "66666666-6666-4666-8666-666666666666" as ProductId }], collections: [] });

    const body = libraryReadResponseSchema.parse(await (await handlers.getLibrary(get())).json());

    expect(body.products.map(({ lastSuccessfulPrice, priceCheck }) => ({ lastSuccessfulPrice, priceCheck }))).toEqual([
      { lastSuccessfulPrice: kept.lastSuccessfulPrice, priceCheck: { checkedAt: "2026-11-14T05:17:03.000Z", code: "timeout" } },
      { lastSuccessfulPrice: null, priceCheck: null },
    ]);
  });

  it.each([
    { checkedAt: "2026-11-14T05:17:03.000Z", code: "attempts_exhausted" },
    { checkedAt: "2026-11-14T05:17:03.000Z", code: "other_currency", url: "https://shop.example" },
    { code: "timeout" },
  ])("Given 계약 밖의 가격 확인 $code When 계약으로 검증하면 Then 거절한다", (priceCheck) => {
    const body = { products: [{ ...JSON.parse(JSON.stringify(product)), priceCheck }], collections: [] };
    expect(libraryReadResponseSchema.safeParse(body).success).toBe(false);
  });

  it.each([
    { src: "https://cdn.shop.example/a.jpg" },
    { src: "/storage/v1/object/sign/product-pictures/a/b/c-1.webp?token=x" },
    { src: "//evil.example/api/products/22222222-2222-4222-8222-222222222222/picture?v=33333333-3333-4333-8333-333333333333" },
    { src: "/api/products/22222222-2222-4222-8222-222222222222/picture?v=33333333-3333-4333-8333-333333333333", pasted: false, url: "x" },
    { src: "/api/products/22222222-2222-4222-8222-222222222222/picture?v=33333333-3333-4333-8333-333333333333" },
  ])("Given 같은 출처 사진 경로가 아닌 $src When 계약으로 검증하면 Then 거절한다", (picture) => {
    const body = { products: [{ ...JSON.parse(JSON.stringify(product)), picture }], collections: [] };
    expect(libraryReadResponseSchema.safeParse(body).success).toBe(false);
  });

  it("Given 세션 없음 When 보관함을 읽으면 Then 401이고 서비스를 호출하지 않는다", async () => {
    const { handlers, service, signOut } = given({ kind: "signed_out" });
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(401);
    expect((await errorOf(response)).error).toBe("signed_out");
    expect(service.snapshot).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 보관함을 읽으면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, service, signOut } = given({ kind: "forbidden" });
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("forbidden");
    expect(signOut).toHaveBeenCalledOnce();
    expect(service.snapshot).not.toHaveBeenCalled();
  });

  it("Given 소유자 설정 누락 When 보관함을 읽으면 Then 503이고 데이터에 접근하지 않는다", async () => {
    const { handlers, service } = given({ kind: "unconfigured" });
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(503);
    expect((await errorOf(response)).error).toBe("unconfigured");
    expect(service.snapshot).not.toHaveBeenCalled();
  });

  it("Given 인증 서버 장애로 요청 정보를 만들 수 없음 When 보관함을 읽으면 Then 503을 돌려준다", async () => {
    const handlers = createLibraryHandlers(async () => { throw new Error("auth down"); });
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(503);
    expect((await errorOf(response)).error).toBe("storage_unavailable");
  });

  it("Given 허용 계정이지만 DB가 소유자를 거절 When 보관함을 읽으면 Then 403이고 세션을 종료한다", async () => {
    const { handlers, service, signOut } = given(allowed);
    service.snapshot.mockRejectedValueOnce(new LibraryError("unauthorized", "denied"));
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("forbidden");
    expect(signOut).toHaveBeenCalledOnce();
  });
});

describe("POST /api/links", () => {
  it("Given 허용한 Google 계정 When 새 링크를 저장하면 Then 201과 상품을 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postLink(post("/api/links", link));
    expect(response.status).toBe(201);
    expect(linkSaveResponseSchema.parse(await response.json())).toEqual({ kind: "added", product });
    expect(service.saveLink).toHaveBeenCalledWith(toLinkSaveCommand(link));
  });

  it("Given 수집 대기인 새 상품 When 링크를 저장하면 Then 응답 뒤에 그 세대의 수집을 한 번 예약한다", async () => {
    const { handlers, collect } = given(allowed);
    const response = await handlers.postLink(post("/api/links", link));
    expect(response.status).toBe(201);
    expect(collect).toHaveBeenCalledExactlyOnceWith({ productId: product.id, generation: 1 });
  });

  it("Given 아직 수집 대기인 중복 상품 When 다시 저장하면 Then 수집을 다시 예약한다", async () => {
    const { handlers, service, collect } = given(allowed);
    service.saveLink.mockResolvedValueOnce({ kind: "duplicate" as never, product });
    await handlers.postLink(post("/api/links", link));
    expect(collect).toHaveBeenCalledExactlyOnceWith({ productId: product.id, generation: 1 });
  });

  it.each<Product["metadata"]>([
    { phase: "ready", generation: 1, attempts: 1, completedAt: "2026-11-11T00:00:00.000Z", image: { outcome: "absent" } },
    { phase: "failed", generation: 1, attempts: 1, errorCode: "timeout" },
    { phase: "running", generation: 1, attempts: 1, stalled: false },
  ])("Given 수집 단계가 $phase인 중복 상품 When 다시 저장하면 Then 수집을 예약하지 않는다", async (metadata) => {
    const { handlers, service, collect } = given(allowed);
    service.saveLink.mockResolvedValueOnce({ kind: "duplicate" as never, product: { ...product, metadata } as never });
    const response = await handlers.postLink(post("/api/links", link));
    expect(response.status).toBe(200);
    expect(collect).not.toHaveBeenCalled();
  });

  it("Given 저장 실패 When 링크를 저장하면 Then 수집을 예약하지 않는다", async () => {
    const { handlers, service, collect } = given(allowed);
    service.saveLink.mockRejectedValueOnce(new LibraryError("collection_missing", "없어요."));
    await handlers.postLink(post("/api/links", link));
    expect(collect).not.toHaveBeenCalled();
  });

  it("Given 이미 저장한 링크 When 다시 저장하면 Then 200과 기존 상품을 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    service.saveLink.mockResolvedValueOnce({ kind: "duplicate" as never, product });
    const response = await handlers.postLink(post("/api/links", link));
    expect(response.status).toBe(200);
    expect((await response.json()).kind).toBe("duplicate");
  });

  it.each([
    ["다른 출처", { origin: "https://evil.test" }],
    ["Origin 없음", { origin: "" }],
  ])("Given %s의 쓰기 요청 When 링크를 저장하면 Then 403이고 세션과 서비스를 건드리지 않는다", async (_, headers) => {
    const { handlers, service, signOut } = given(allowed);
    const response = await handlers.postLink(post("/api/links", link, headers));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(service.saveLink).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("Given JSON이 아닌 Content-Type When 링크를 저장하면 Then 415이고 저장하지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postLink(post("/api/links", link, { "content-type": "text/plain" }));
    expect(response.status).toBe(415);
    expect(service.saveLink).not.toHaveBeenCalled();
  });

  it("Given 16KiB를 넘는 본문 When 링크를 저장하면 Then 413이고 저장하지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postLink(post("/api/links", { ...link, option: "가".repeat(6000) }));
    expect(response.status).toBe(413);
    expect(service.saveLink).not.toHaveBeenCalled();
  });

  it("Given 형식은 맞지만 업무 규칙에 맞지 않는 링크 When 저장하면 Then 400과 필드를 돌려주고 저장하지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postLink(post("/api/links", { ...link, url: "javascript:alert(1)" }));
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toMatchObject({ error: "invalid_input", field: "url" });
    expect(service.saveLink).not.toHaveBeenCalled();
  });

  it.each([
    ["깨진 JSON", "{"],
    ["배열 본문", "[]"],
    ["알 수 없는 필드", JSON.stringify({ ...link, owner: "someone" })],
    ["필드 누락", JSON.stringify({ url: link.url })],
  ])("Given %s When 링크를 저장하면 Then 400이고 저장하지 않는다", async (_, body) => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postLink(post("/api/links", body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(service.saveLink).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 링크를 저장하면 Then 본문을 읽기 전에 403으로 거절한다", async () => {
    const { handlers, service, signOut } = given({ kind: "forbidden" });
    const response = await handlers.postLink(post("/api/links", "{"));
    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
    expect(service.saveLink).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid_input", 400, "url"],
    ["collection_missing", 422, undefined],
    ["identity_conflict", 409, undefined],
    ["storage_unavailable", 503, undefined],
  ] as const)("Given 서비스가 %s로 실패 When 링크를 저장하면 Then %i을 돌려준다", async (code, status, field) => {
    const { handlers, service } = given(allowed);
    service.saveLink.mockRejectedValueOnce(new LibraryError(code, "실패 메시지", field));
    const response = await handlers.postLink(post("/api/links", link));
    expect(response.status).toBe(status);
    const body = await errorOf(response);
    expect(body).toMatchObject({ error: code, message: "실패 메시지" });
    expect(body.field).toBe(field);
  });

  it("Given 예상하지 못한 서비스 오류 When 링크를 저장하면 Then 내부 메시지를 숨기고 503을 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    service.saveLink.mockRejectedValueOnce(new Error("password=secret at db.internal"));
    const response = await handlers.postLink(post("/api/links", link));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("secret");
  });
});

describe("POST /api/collections", () => {
  it("Given 허용한 Google 계정 When 컬렉션을 만들면 Then 201과 컬렉션을 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postCollection(post("/api/collections", { name: "책상" }));
    expect(response.status).toBe(201);
    expect(collectionCreateResponseSchema.parse(await response.json())).toEqual(collection);
    expect(service.createCollection).toHaveBeenCalledWith({ name: "책상" });
  });

  it("Given 앞뒤 공백이 있는 이름 When 컬렉션을 만들면 Then 정규화한 명령으로 서비스를 호출한다", async () => {
    const { handlers, service } = given(allowed);
    await handlers.postCollection(post("/api/collections", { name: " 책상 " }));
    expect(service.createCollection).toHaveBeenCalledWith({ name: "책상" });
  });

  it("Given 같은 이름 When 컬렉션을 만들면 Then 409를 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    service.createCollection.mockRejectedValueOnce(new LibraryError("collection_duplicate", "이미 있어요."));
    const response = await handlers.postCollection(post("/api/collections", { name: "책상" }));
    expect(response.status).toBe(409);
    expect((await errorOf(response)).error).toBe("collection_duplicate");
  });

  it("Given 세션 없음 When 컬렉션을 만들면 Then 401이고 만들지 않는다", async () => {
    const { handlers, service } = given({ kind: "signed_out" });
    const response = await handlers.postCollection(post("/api/collections", { name: "책상" }));
    expect(response.status).toBe(401);
    expect(service.createCollection).not.toHaveBeenCalled();
  });
});

describe("POST /api/products/{productId}/metadata", () => {
  const productId = product.id;
  const retryRequest = (body: unknown = { generation: 1 }, headers: Record<string, string> = {}, id: string = productId) =>
    [post(`/api/products/${id}/metadata`, body, headers), { params: Promise.resolve({ productId: id }) }] as const;

  it("Given 실패한 상품 When 다시 가져오면 Then 202와 새 세대 상품을 돌려주고 그 세대의 수집을 예약한다", async () => {
    const { handlers, retry, collect } = given(allowed);
    const response = await handlers.postMetadataRetry(...retryRequest({ generation: 1 }, {}, productId.toUpperCase()));
    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = metadataRetryResponseSchema.parse(await response.json());
    expect(body.product).toMatchObject({ id: productId, metadata: { phase: "queued", generation: 2, stalled: false } });
    expect(retry).toHaveBeenCalledExactlyOnceWith({ productId, expectedGeneration: 1 });
    expect(collect).toHaveBeenCalledExactlyOnceWith({ productId, generation: 2 });
  });

  it("Given 멈춘 작업 When 다시 가져오면 Then 같은 세대의 수집을 다시 예약한다", async () => {
    const { handlers, retry, collect } = given(allowed);
    retry.mockResolvedValueOnce({ kind: "resumed", product: { ...product, metadata: { phase: "queued", generation: 1, attempts: 1, stalled: false } } });
    const response = await handlers.postMetadataRetry(...retryRequest());
    expect(response.status).toBe(202);
    expect(collect).toHaveBeenCalledExactlyOnceWith({ productId, generation: 1 });
  });

  it.each([
    ["product_missing", 404],
    ["metadata_not_retryable", 409],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 거절 When 다시 가져오면 Then %i이고 수집을 예약하지 않는다", async (code, status) => {
    const { handlers, retry, collect } = given(allowed);
    retry.mockRejectedValueOnce(new LibraryError(code, "거절"));
    const response = await handlers.postMetadataRetry(...retryRequest());
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(collect).not.toHaveBeenCalled();
  });

  it.each([
    ["UUID가 아닌 상품", { generation: 1 }, "not-a-uuid"],
    ["0 세대", { generation: 0 }, productId],
    ["소수 세대", { generation: 1.5 }, productId],
    ["저장할 수 있는 범위를 넘는 세대", { generation: 2147483648 }, productId],
    ["문자열 세대", { generation: "1" }, productId],
    ["세대 누락", {}, productId],
    ["알 수 없는 필드", { generation: 1, force: true }, productId],
    ["깨진 JSON", "{", productId],
  ])("Given %s When 다시 가져오면 Then 400이고 저장소를 부르지 않는다", async (_, body, id) => {
    const { handlers, retry, collect } = given(allowed);
    const response = await handlers.postMetadataRetry(...retryRequest(body, {}, id));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(retry).not.toHaveBeenCalled();
    expect(collect).not.toHaveBeenCalled();
  });

  it("Given 다른 출처의 요청 When 다시 가져오면 Then 403이고 세션과 저장소를 건드리지 않는다", async () => {
    const { handlers, retry, signOut } = given(allowed);
    const response = await handlers.postMetadataRetry(...retryRequest({ generation: 1 }, { origin: "https://evil.test" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(retry).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("Given 세션 없음 When 다시 가져오면 Then 401이고 저장소를 부르지 않는다", async () => {
    const { handlers, retry } = given({ kind: "signed_out" });
    const response = await handlers.postMetadataRetry(...retryRequest());
    expect(response.status).toBe(401);
    expect(retry).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 다시 가져오면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, retry, signOut, collect } = given({ kind: "forbidden" });
    const response = await handlers.postMetadataRetry(...retryRequest());
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("forbidden");
    expect(signOut).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
    expect(collect).not.toHaveBeenCalled();
  });

  it("Given JSON이 아닌 본문 When 다시 가져오면 Then 415다", async () => {
    const { handlers, retry } = given(allowed);
    const response = await handlers.postMetadataRetry(...retryRequest({ generation: 1 }, { "content-type": "text/plain" }));
    expect(response.status).toBe(415);
    expect(retry).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/products/{productId}", () => {
  const productId = product.id;
  const desk = collection.id;
  const patch = (body: unknown, headers: Record<string, string> = {}, id: string = productId) =>
    [new Request(`${origin}/api/products/${id}`, {
      method: "PATCH",
      headers: { origin, "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }), { params: Promise.resolve({ productId: id }) }] as const;

  it.each([
    [
      "이름·메모·컬렉션",
      { type: "details", title: "  책상 조명 ", note: "선물용", collectionIds: [desk.toUpperCase(), desk] },
      { type: "details", title: "책상 조명", note: "선물용", collectionIds: [desk] },
    ],
    ["이름을 두고 메모만", { type: "details", title: null, note: "", collectionIds: [] }, { type: "details", title: null, note: "", collectionIds: [] }],
    ["구매완료", { type: "purchase" }, { type: "purchase" }],
    [
      "구매 기록",
      { type: "purchase.record", date: "2026-11-01", price: { amountMinor: 0, currency: "KRW" } },
      { type: "purchase.record", date: "2026-11-01", price: { amountMinor: 0, currency: "KRW" } },
    ],
    ["빈 구매 기록", { type: "purchase.record", date: null, price: null }, { type: "purchase.record", date: null, price: null }],
    ["위시로 되돌리기", { type: "wish" }, { type: "wish" }],
    [
      "내가 살 가격",
      { type: "wish.price", price: { amountMinor: 3000, currency: "KRW" } },
      { type: "wish.price", price: { amountMinor: 3000, currency: "KRW" } },
    ],
    ["내가 살 가격 지우기", { type: "wish.price", price: null }, { type: "wish.price", price: null }],
  ] as const)("Given %s 변경 When 상품을 고치면 Then 200과 바뀐 상품을 돌려주고 정리한 명령으로 서비스를 부른다", async (_, change, expected) => {
    const { handlers, service } = given(allowed);
    const changed = { ...product, revision: 4, note: "선물용" };
    service.changeProduct.mockResolvedValueOnce(changed);

    const response = await handlers.patchProduct(...patch({ revision: 3, change }, {}, productId.toUpperCase()));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(productChangeResponseSchema.parse(await response.json())).toEqual({ product: changed });
    expect(service.changeProduct).toHaveBeenCalledExactlyOnceWith({ productId, revision: 3, change: expected });
  });

  it.each([
    ["깨진 JSON", "{", undefined],
    ["알 수 없는 필드", { revision: 1, change: { type: "purchase" }, force: true }, undefined],
    ["revision 누락", { change: { type: "purchase" } }, undefined],
    ["0 revision", { revision: 0, change: { type: "purchase" } }, undefined],
    ["소수 revision", { revision: 1.5, change: { type: "purchase" } }, undefined],
    ["저장할 수 있는 범위를 넘는 revision", { revision: 2147483648, change: { type: "purchase" } }, undefined],
    ["알 수 없는 변경", { revision: 1, change: { type: "delete" } }, undefined],
    ["구매완료에 붙은 값", { revision: 1, change: { type: "purchase", date: null } }, undefined],
    ["101개 컬렉션", { revision: 1, change: { type: "details", title: null, note: "", collectionIds: Array(101).fill(collection.id) } }, undefined],
    ["공백뿐인 이름", { revision: 1, change: { type: "details", title: "  ", note: "", collectionIds: [] } }, "title"],
    ["121자 이름", { revision: 1, change: { type: "details", title: "가".repeat(121), note: "", collectionIds: [] } }, "title"],
    ["3001자 메모", { revision: 1, change: { type: "details", title: null, note: "가".repeat(3001), collectionIds: [] } }, "note"],
    ["UUID가 아닌 컬렉션", { revision: 1, change: { type: "details", title: null, note: "", collectionIds: ["desk"] } }, "collection"],
    ["형식이 다른 구매일", { revision: 1, change: { type: "purchase.record", date: "2026/11/01", price: null } }, "date"],
    ["미래 구매일", { revision: 1, change: { type: "purchase.record", date: "2999-01-01", price: null } }, "date"],
    ["음수 실구매가", { revision: 1, change: { type: "purchase.record", date: null, price: { amountMinor: -1, currency: "KRW" } } }, "price"],
    ["소수 실구매가", { revision: 1, change: { type: "purchase.record", date: null, price: { amountMinor: 1.5, currency: "KRW" } } }, "price"],
    ["원화가 아닌 실구매가", { revision: 1, change: { type: "purchase.record", date: null, price: { amountMinor: 1000, currency: "USD" } } }, "price"],
    ["가격 없는 내가 살 가격", { revision: 1, change: { type: "wish.price" } }, undefined],
    ["문자열 내가 살 가격", { revision: 1, change: { type: "wish.price", price: { amountMinor: "3000", currency: "KRW" } } }, undefined],
    ["모르는 칸이 붙은 내가 살 가격", { revision: 1, change: { type: "wish.price", price: { amountMinor: 3000, currency: "KRW", source: "x" } } }, undefined],
    ["음수 내가 살 가격", { revision: 1, change: { type: "wish.price", price: { amountMinor: -1, currency: "KRW" } } }, "wishPrice"],
    ["소수 내가 살 가격", { revision: 1, change: { type: "wish.price", price: { amountMinor: 1.5, currency: "KRW" } } }, "wishPrice"],
    ["원화가 아닌 내가 살 가격", { revision: 1, change: { type: "wish.price", price: { amountMinor: 3000, currency: "USD" } } }, "wishPrice"],
  ])("Given %s When 상품을 고치면 Then 400이고 서비스를 부르지 않는다", async (_, body, field) => {
    const { handlers, service } = given(allowed);
    const response = await handlers.patchProduct(...patch(body));
    expect(response.status).toBe(400);
    const error = await errorOf(response);
    expect(error.error).toBe("invalid_input");
    expect(error.field).toBe(field);
    expect(service.changeProduct).not.toHaveBeenCalled();
  });

  it("Given 내가 살 가격 When 저장하면 Then 응답은 직접 입력한 가격과 자동 확인 가격을 따로 돌려준다", async () => {
    const { handlers, service } = given(allowed);
    const priced = {
      ...product,
      revision: 2,
      lastSuccessfulPrice: { amountMinor: 300, currency: "KRW", checkedAt: "2026-11-12T00:00:00.000Z" },
      wishPrice: { amountMinor: 3000, currency: "KRW" },
    };
    service.changeProduct.mockResolvedValueOnce(priced);

    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "wish.price", price: { amountMinor: 3000, currency: "KRW" } } }));

    const body = productChangeResponseSchema.parse(await response.json());
    expect(body.product).toMatchObject({
      wishPrice: { amountMinor: 3000, currency: "KRW" },
      lastSuccessfulPrice: { amountMinor: 300, currency: "KRW", checkedAt: "2026-11-12T00:00:00.000Z" },
    });
  });

  it("Given UUID가 아닌 상품 When 고치면 Then 400이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }, {}, "not-a-uuid"));
    expect(response.status).toBe(400);
    expect(service.changeProduct).not.toHaveBeenCalled();
  });

  it.each([
    ["revision_conflict", 409],
    ["product_missing", 404],
    ["collection_missing", 422],
    ["invalid_input", 400],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 거절 When 상품을 고치면 Then %i이다", async (code, status) => {
    const { handlers, service } = given(allowed);
    service.changeProduct.mockRejectedValueOnce(new LibraryError(code, "거절"));
    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
  });

  it("Given 다른 출처의 요청 When 상품을 고치면 Then 403이고 세션과 서비스를 건드리지 않는다", async () => {
    const { handlers, service, signOut } = given(allowed);
    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }, { origin: "https://evil.test" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(service.changeProduct).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given 접근 결과 $kind When 상품을 고치면 Then %i이고 서비스를 부르지 않는다", async (access, status, code) => {
    const { handlers, service } = given(access);
    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(service.changeProduct).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 상품을 고치면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, service, signOut } = given({ kind: "forbidden" });
    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }));
    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
    expect(service.changeProduct).not.toHaveBeenCalled();
  });

  it("Given 허용 계정이지만 DB가 소유자를 거절 When 상품을 고치면 Then 403이고 세션을 종료한다", async () => {
    const { handlers, service, signOut } = given(allowed);
    service.changeProduct.mockRejectedValueOnce(new LibraryError("unauthorized", "denied"));
    const response = await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }));
    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("Given JSON이 아니거나 16KiB를 넘는 본문 When 상품을 고치면 Then 415·413이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    expect((await handlers.patchProduct(...patch({ revision: 1, change: { type: "purchase" } }, { "content-type": "text/plain" }))).status).toBe(415);
    const large = { revision: 1, change: { type: "details", title: null, note: "가".repeat(6000), collectionIds: [] } };
    expect((await handlers.patchProduct(...patch(large))).status).toBe(413);
    expect(service.changeProduct).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/products/{productId}", () => {
  const productId = product.id;
  const remove = (body: unknown, headers: Record<string, string> = {}, id: string = productId) =>
    [new Request(`${origin}/api/products/${id}`, {
      method: "DELETE",
      headers: { origin, "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }), { params: Promise.resolve({ productId: id }) }] as const;

  it("Given 화면이 본 revision When 상품을 삭제하면 Then 200과 지운 상품 id를 돌려주고 소문자 id로 서비스를 부른다", async () => {
    const { handlers, service, collect } = given(allowed);

    const response = await handlers.deleteProduct(...remove({ revision: 3 }, {}, productId.toUpperCase()));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(productDeleteResponseSchema.parse(await response.json())).toEqual({ id: productId });
    expect(service.deleteProduct).toHaveBeenCalledExactlyOnceWith({ productId, revision: 3 });
    expect(collect).not.toHaveBeenCalled();
  });

  it.each([
    ["깨진 JSON", "{"],
    ["빈 본문", ""],
    ["revision 누락", {}],
    ["알 수 없는 필드", { revision: 1, force: true }],
    ["0 revision", { revision: 0 }],
    ["소수 revision", { revision: 1.5 }],
    ["문자열 revision", { revision: "1" }],
    ["저장할 수 있는 범위를 넘는 revision", { revision: 2147483648 }],
  ])("Given %s When 상품을 삭제하면 Then 400이고 서비스를 부르지 않는다", async (_, body) => {
    const { handlers, service } = given(allowed);
    const response = await handlers.deleteProduct(...remove(body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(service.deleteProduct).not.toHaveBeenCalled();
  });

  it("Given UUID가 아닌 상품 When 삭제하면 Then 400이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.deleteProduct(...remove({ revision: 1 }, {}, "not-a-uuid"));
    expect(response.status).toBe(400);
    expect(service.deleteProduct).not.toHaveBeenCalled();
  });

  it.each([
    ["revision_conflict", 409],
    ["product_missing", 404],
    ["invalid_input", 400],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 거절 When 상품을 삭제하면 Then %i이다", async (code, status) => {
    const { handlers, service } = given(allowed);
    service.deleteProduct.mockRejectedValueOnce(new LibraryError(code, "거절"));
    const response = await handlers.deleteProduct(...remove({ revision: 1 }));
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await errorOf(response)).error).toBe(code);
  });

  it("Given 다른 출처의 요청 When 상품을 삭제하면 Then 403이고 세션과 서비스를 건드리지 않는다", async () => {
    const { handlers, service, signOut } = given(allowed);
    const response = await handlers.deleteProduct(...remove({ revision: 1 }, { origin: "https://evil.test" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(service.deleteProduct).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given 거절된 접근 %# When 상품을 삭제하면 Then 서비스를 부르지 않는다", async (access, status, code) => {
    const { handlers, service } = given(access);
    const response = await handlers.deleteProduct(...remove({ revision: 1 }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(service.deleteProduct).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 상품을 삭제하면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, service, signOut } = given({ kind: "forbidden" });
    const response = await handlers.deleteProduct(...remove({ revision: 1 }));
    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
    expect(service.deleteProduct).not.toHaveBeenCalled();
  });

  it("Given 허용 계정이지만 DB가 소유자를 거절 When 상품을 삭제하면 Then 403이고 세션을 종료한다", async () => {
    const { handlers, service, signOut } = given(allowed);
    service.deleteProduct.mockRejectedValueOnce(new LibraryError("unauthorized", "denied"));
    const response = await handlers.deleteProduct(...remove({ revision: 1 }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("forbidden");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("Given JSON이 아닌 본문 When 상품을 삭제하면 Then 415이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    expect((await handlers.deleteProduct(...remove({ revision: 1 }, { "content-type": "text/plain" }))).status).toBe(415);
    expect(service.deleteProduct).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/collections/{collectionId}", () => {
  const collectionId = collection.id;
  const patch = (body: unknown, headers: Record<string, string> = {}, id: string = collectionId) =>
    [new Request(`${origin}/api/collections/${id}`, {
      method: "PATCH",
      headers: { origin, "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }), { params: Promise.resolve({ collectionId: id }) }] as const;

  it("Given 새 이름 When 컬렉션 이름을 바꾸면 Then 200과 컬렉션을 돌려주고 정리한 이름으로 서비스를 부른다", async () => {
    const { handlers, service } = given(allowed);
    const renamed = { ...collection, name: "작업 공간", revision: 2 };
    service.renameCollection.mockResolvedValueOnce(renamed);

    const response = await handlers.patchCollection(...patch({ revision: 1, name: " 작업 공간 " }, {}, collectionId.toUpperCase()));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(collectionRenameResponseSchema.parse(await response.json())).toEqual(renamed);
    expect(service.renameCollection).toHaveBeenCalledExactlyOnceWith({ collectionId, revision: 1, name: "작업 공간" });
  });

  it.each([
    ["빈 이름", { revision: 1, name: " " }, "collection"],
    ["41자 이름", { revision: 1, name: "가".repeat(41) }, "collection"],
    ["revision 누락", { name: "책상" }, undefined],
    ["알 수 없는 필드", { revision: 1, name: "책상", owner: "x" }, undefined],
    ["문자열이 아닌 이름", { revision: 1, name: 1 }, undefined],
  ])("Given %s When 컬렉션 이름을 바꾸면 Then 400이고 서비스를 부르지 않는다", async (_, body, field) => {
    const { handlers, service } = given(allowed);
    const response = await handlers.patchCollection(...patch(body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).field).toBe(field);
    expect(service.renameCollection).not.toHaveBeenCalled();
  });

  it("Given UUID가 아닌 컬렉션 When 이름을 바꾸면 Then 400이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.patchCollection(...patch({ revision: 1, name: "책상" }, {}, "desk"));
    expect(response.status).toBe(400);
    expect(service.renameCollection).not.toHaveBeenCalled();
  });

  it.each([
    ["collection_duplicate", 409],
    ["revision_conflict", 409],
    ["collection_missing", 422],
  ] as const)("Given 저장소가 %s로 거절 When 이름을 바꾸면 Then %i이다", async (code, status) => {
    const { handlers, service } = given(allowed);
    service.renameCollection.mockRejectedValueOnce(new LibraryError(code, "거절"));
    const response = await handlers.patchCollection(...patch({ revision: 1, name: "책상" }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
  });

  it("Given 다른 출처의 요청 When 이름을 바꾸면 Then 403이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.patchCollection(...patch({ revision: 1, name: "책상" }, { origin: "https://evil.test" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(service.renameCollection).not.toHaveBeenCalled();
  });

  it("Given 세션 없음 When 이름을 바꾸면 Then 401이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given({ kind: "signed_out" });
    const response = await handlers.patchCollection(...patch({ revision: 1, name: "책상" }));
    expect(response.status).toBe(401);
    expect(service.renameCollection).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/collections/{collectionId}", () => {
  const collectionId = collection.id;
  const remove = (body: unknown, headers: Record<string, string> = {}, id: string = collectionId) =>
    [new Request(`${origin}/api/collections/${id}`, {
      method: "DELETE",
      headers: { origin, "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }), { params: Promise.resolve({ collectionId: id }) }] as const;

  it("Given 화면이 본 revision When 컬렉션을 삭제하면 Then 200과 지운 컬렉션 id를 돌려주고 소문자 id로 서비스를 부른다", async () => {
    const { handlers, service } = given(allowed);

    const response = await handlers.deleteCollection(...remove({ revision: 2 }, {}, collectionId.toUpperCase()));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(collectionDeleteResponseSchema.parse(await response.json())).toEqual({ id: collectionId });
    expect(service.deleteCollection).toHaveBeenCalledExactlyOnceWith({ collectionId, revision: 2 });
  });

  it.each([
    ["깨진 JSON", "{"],
    ["빈 본문", ""],
    ["revision 누락", {}],
    ["알 수 없는 필드", { revision: 1, name: "책상" }],
    ["0 revision", { revision: 0 }],
    ["소수 revision", { revision: 1.5 }],
    ["문자열 revision", { revision: "1" }],
    ["저장할 수 있는 범위를 넘는 revision", { revision: 2147483648 }],
  ])("Given %s When 컬렉션을 삭제하면 Then 400이고 서비스를 부르지 않는다", async (_, body) => {
    const { handlers, service } = given(allowed);
    const response = await handlers.deleteCollection(...remove(body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(service.deleteCollection).not.toHaveBeenCalled();
  });

  it("Given UUID가 아닌 컬렉션 When 삭제하면 Then 필드 없는 400이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.deleteCollection(...remove({ revision: 1 }, {}, "desk"));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).field).toBeUndefined();
    expect(service.deleteCollection).not.toHaveBeenCalled();
  });

  it.each([
    ["revision_conflict", 409],
    ["collection_missing", 404],
    ["invalid_input", 400],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 거절 When 컬렉션을 삭제하면 Then %i이다", async (code, status) => {
    const { handlers, service } = given(allowed);
    service.deleteCollection.mockRejectedValueOnce(new LibraryError(code, "거절"));
    const response = await handlers.deleteCollection(...remove({ revision: 1 }));
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await errorOf(response)).error).toBe(code);
  });

  it("Given 없는 컬렉션 When 삭제하면 Then 404의 문구는 고를 컬렉션이 아니라 대상 컬렉션이 없다고 말한다", async () => {
    const { handlers, service } = given(allowed);
    service.deleteCollection.mockRejectedValueOnce(new LibraryError("collection_missing", "선택한 컬렉션을 찾을 수 없어요."));
    const response = await handlers.deleteCollection(...remove({ revision: 1 }));
    expect(await errorOf(response)).toEqual({ error: "collection_missing", message: "컬렉션을 찾을 수 없어요." });
  });

  it("Given 다른 출처의 요청 When 컬렉션을 삭제하면 Then 403이고 세션과 서비스를 건드리지 않는다", async () => {
    const { handlers, service, signOut } = given(allowed);
    const response = await handlers.deleteCollection(...remove({ revision: 1 }, { origin: "https://evil.test" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(service.deleteCollection).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given 거절된 접근 %# When 컬렉션을 삭제하면 Then 서비스를 부르지 않는다", async (access, status, code) => {
    const { handlers, service } = given(access);
    const response = await handlers.deleteCollection(...remove({ revision: 1 }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(service.deleteCollection).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 컬렉션을 삭제하면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, service, signOut } = given({ kind: "forbidden" });
    const response = await handlers.deleteCollection(...remove({ revision: 1 }));
    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
    expect(service.deleteCollection).not.toHaveBeenCalled();
  });

  it("Given 허용 계정이지만 DB가 소유자를 거절 When 컬렉션을 삭제하면 Then 403이고 세션을 종료한다", async () => {
    const { handlers, service, signOut } = given(allowed);
    service.deleteCollection.mockRejectedValueOnce(new LibraryError("unauthorized", "denied"));
    const response = await handlers.deleteCollection(...remove({ revision: 1 }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("forbidden");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("Given JSON이 아닌 본문 When 컬렉션을 삭제하면 Then 415이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    expect((await handlers.deleteCollection(...remove({ revision: 1 }, { "content-type": "text/plain" }))).status).toBe(415);
    expect(service.deleteCollection).not.toHaveBeenCalled();
  });

  it("Given 16KiB를 넘는 본문 When 컬렉션을 삭제하면 Then 413이고 서비스를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.deleteCollection(...remove(JSON.stringify({ revision: 1, padding: "x".repeat(17 * 1024) })));
    expect(response.status).toBe(413);
    expect(service.deleteCollection).not.toHaveBeenCalled();
  });
});

describe("배포 환경의 요청 주소", () => {
  it("Given 서버 내부 URL과 브라우저 Host가 다름 When 같은 Host에서 쓰기 요청 Then Host 헤더 기준으로 허용한다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postLink(new Request("http://localhost:3000/api/links", {
      method: "POST",
      headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "content-type": "application/json" },
      body: JSON.stringify(link),
    }));
    expect(response.status).toBe(201);
    expect(service.saveLink).toHaveBeenCalledOnce();
  });

  it("Given 프록시가 공개 Host를 전달 When 공개 주소에서 쓰기 요청 Then x-forwarded-host 기준으로 허용한다", async () => {
    const { handlers } = given(allowed);
    const response = await handlers.postLink(new Request("http://localhost:3000/api/links", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "x-forwarded-host": "moti.example.com",
        origin: "https://moti.example.com",
        "content-type": "application/json",
      },
      body: JSON.stringify(link),
    }));
    expect(response.status).toBe(201);
  });
});

describe("세션 종료 실패", () => {
  it("Given 다른 Google 계정이고 세션 종료가 실패 When 보관함을 읽으면 Then 그래도 403을 돌려준다", async () => {
    const { handlers, signOut } = given({ kind: "forbidden" });
    signOut.mockRejectedValueOnce(new Error("auth down"));
    const response = await handlers.getLibrary(get());
    expect(response.status).toBe(403);
  });
});

describe("GET /api/products/{productId}/picture", () => {
  const productId = product.id;
  const pictureRequest = (id: string = productId) =>
    [new Request(`${origin}/api/products/${id}/picture?v=33333333-3333-4333-8333-333333333333`),
      { params: Promise.resolve({ productId: id }) }] as const;

  it("Given 소유자와 저장한 사본 When 브라우저가 사진을 요청하면 Then 짧게 서명한 주소로 보내고 개인 캐시에만 50분 둔다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.getPicture(...pictureRequest(productId.toUpperCase()));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(signedUrl);
    expect(response.headers.get("cache-control")).toBe("private, max-age=3000");
    expect(await response.text()).toBe("");
    expect(service.openPicture).toHaveBeenCalledExactlyOnceWith({ productId });
  });

  it("Given 사본이 없는 상품 When 사진을 요청하면 Then 404이고 캐시하지 않는다", async () => {
    const { handlers, service } = given(allowed);
    service.openPicture.mockResolvedValueOnce({ kind: "missing" });
    const response = await handlers.getPicture(...pictureRequest());
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await errorOf(response)).error).toBe("picture_missing");
  });

  it("Given UUID가 아닌 상품 When 사진을 요청하면 Then 400이고 저장소를 부르지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.getPicture(...pictureRequest("not-a-uuid"));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(service.openPicture).not.toHaveBeenCalled();
  });

  it.each([
    ["product_missing", 404],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 답함 When 사진을 요청하면 Then %i이다", async (code, status) => {
    const { handlers, service } = given(allowed);
    service.openPicture.mockRejectedValueOnce(new LibraryError(code, "거절"));
    const response = await handlers.getPicture(...pictureRequest());
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given 접근 결과 $kind When 사진을 요청하면 Then %i이고 저장소를 부르지 않는다", async (access, status, code) => {
    const { handlers, service } = given(access);
    const response = await handlers.getPicture(...pictureRequest());
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(service.openPicture).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 사진을 요청하면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, service, signOut } = given({ kind: "forbidden" });
    const response = await handlers.getPicture(...pictureRequest());
    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
    expect(service.openPicture).not.toHaveBeenCalled();
  });
});

describe("PUT /api/products/{productId}/picture", () => {
  const productId = product.id;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const put = (body: BodyInit | null, headers: Record<string, string> = {}, id: string = productId) =>
    [new Request(`${origin}/api/products/${id}/picture`, {
      method: "PUT",
      headers: { origin, "content-type": "image/png", ...headers },
      body,
    }), { params: Promise.resolve({ productId: id }) }] as const;

  it("Given 소유자와 붙여 넣은 사진 바이트 When 올리면 Then 200과 붙여 넣은 사진을 가리키는 상품을 돌려준다", async () => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.putPicture(...put(png, {}, productId.toUpperCase()));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = productChangeResponseSchema.parse(await response.json());
    expect(body.product.picture).toEqual({
      src: `/api/products/${productId}/picture?v=77777777-7777-4777-8777-777777777777`, pasted: true,
    });
    expect(pictures.paste).toHaveBeenCalledExactlyOnceWith({ productId, bytes: png });
  });

  it("Given 이미지가 아닌 Content-Type When 올리면 Then 415이고 본문을 읽지 않는다", async () => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.putPicture(...put("hello", { "content-type": "text/plain" }));

    expect(response.status).toBe(415);
    expect(await errorOf(response)).toEqual({ error: "unsupported_media_type", message: "사진만 붙여 넣을 수 있어요." });
    expect(pictures.paste).not.toHaveBeenCalled();
  });

  it.each([
    ["선언한 크기", { "content-length": String(MAX_PICTURE_PASTE_BYTES + 1) }, png],
    ["실제 크기", {}, new Uint8Array(MAX_PICTURE_PASTE_BYTES + 1)],
  ])("Given 4MiB를 넘는 %s When 올리면 Then 413이고 저장소를 부르지 않는다", async (_name, headers, body) => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.putPicture(...put(body, headers));

    expect(response.status).toBe(413);
    expect(await errorOf(response)).toEqual({
      error: "payload_too_large", message: "사진이 너무 커요. 4MB보다 작은 사진을 붙여 넣어 주세요.", field: "picture",
    });
    expect(pictures.paste).not.toHaveBeenCalled();
  });

  it.each([
    ["unsupported_format", 400, "invalid_input", "JPEG·PNG·WebP·GIF·AVIF 사진만 붙여 넣을 수 있어요."],
    ["unreadable", 400, "invalid_input", "사진을 읽지 못했어요. 다른 사진을 복사해 주세요."],
    ["too_large", 413, "payload_too_large", "사진이 너무 커요. 더 작은 사진을 복사해 주세요."],
    ["timeout", 400, "invalid_input", "사진을 처리하는 데 너무 오래 걸렸어요. 더 작은 사진을 복사해 주세요."],
  ] as const)("Given 사진 처리가 %s로 거절 When 올리면 Then %i %s와 picture 칸의 안내다", async (problem, status, error, message) => {
    const { handlers, pictures } = given(allowed);
    pictures.paste.mockResolvedValueOnce({ kind: "refused", problem });

    const response = await handlers.putPicture(...put(png));

    expect(response.status).toBe(status);
    expect(await errorOf(response)).toEqual({ error, message, field: "picture" });
  });

  it("Given UUID가 아닌 상품 When 올리면 Then 400이고 사진을 처리하지 않는다", async () => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.putPicture(...put(png, {}, "not-a-uuid"));

    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(pictures.paste).not.toHaveBeenCalled();
  });

  it.each([
    ["product_missing", 404],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 답함 When 올리면 Then %i이다", async (code, status) => {
    const { handlers, pictures } = given(allowed);
    pictures.paste.mockRejectedValueOnce(new LibraryError(code, "거절"));

    const response = await handlers.putPicture(...put(png));

    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
  });

  it("Given 다른 출처 When 올리면 Then 403이고 세션도 읽지 않는다", async () => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.putPicture(...put(png, { origin: "https://evil.test" }));

    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(pictures.paste).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given 접근 결과 $kind When 올리면 Then %i이고 사진을 처리하지 않는다", async (access, status, code) => {
    const { handlers, pictures } = given(access);

    const response = await handlers.putPicture(...put(png));

    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(pictures.paste).not.toHaveBeenCalled();
  });

  it("Given 다른 Google 계정 When 올리면 Then 403이고 세션을 한 번 종료한다", async () => {
    const { handlers, pictures, signOut } = given({ kind: "forbidden" });

    const response = await handlers.putPicture(...put(png));

    expect(response.status).toBe(403);
    expect(signOut).toHaveBeenCalledOnce();
    expect(pictures.paste).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/products/{productId}/picture", () => {
  const productId = product.id;
  const remove = (headers: Record<string, string> = { origin }, id: string = productId) =>
    [new Request(`${origin}/api/products/${id}/picture`, { method: "DELETE", headers }),
      { params: Promise.resolve({ productId: id }) }] as const;

  it("Given 붙여 넣은 사진이 있는 상품 When 지우면 Then 200과 가져온 사진으로 돌아간 상품을 돌려준다", async () => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.deletePicture(...remove());

    expect(response.status).toBe(200);
    expect(productChangeResponseSchema.parse(await response.json()).product.picture).toBeNull();
    expect(pictures.clear).toHaveBeenCalledExactlyOnceWith({ productId });
  });

  it("Given 다른 출처 When 지우면 Then 403이고 지우지 않는다", async () => {
    const { handlers, pictures } = given(allowed);

    const response = await handlers.deletePicture(...remove({ origin: "https://evil.test" }));

    expect(response.status).toBe(403);
    expect(pictures.clear).not.toHaveBeenCalled();
  });

  it.each([
    ["product_missing", 404],
    ["storage_unavailable", 503],
  ] as const)("Given 저장소가 %s로 답함 When 지우면 Then %i이다", async (code, status) => {
    const { handlers, pictures } = given(allowed);
    pictures.clear.mockRejectedValueOnce(new LibraryError(code, "거절"));

    const response = await handlers.deletePicture(...remove());

    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
  });

  it("Given 로그인하지 않음 When 지우면 Then 401이다", async () => {
    const { handlers, pictures } = given({ kind: "signed_out" });

    const response = await handlers.deletePicture(...remove());

    expect(response.status).toBe(401);
    expect(pictures.clear).not.toHaveBeenCalled();
  });
});

describe("GET /api/library/backup", () => {
  const download = () => new Request(`${origin}/api/library/backup`);

  it("Given 허용한 Google 계정 When 백업을 받으면 Then 서울 시각 이름의 첨부 파일로 읽기 함수가 받는 백업을 돌려준다", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-13T05:12:30.000Z"), toFake: ["Date"] });
    try {
      const { handlers, service } = given(allowed);

      const response = await handlers.getBackup(download());

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(response.headers.get("content-disposition")).toBe('attachment; filename="moti-backup-20261113-1412.json"');
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      const reading = readLibraryBackup(JSON.parse(await response.text()));
      expect(reading).toMatchObject({ ok: true, counts: { products: 1, collections: 1 } });
      expect(reading.ok && reading.document).toMatchObject({
        exportedAt: "2026-11-13T05:12:30.000Z",
        products: [{ sourceUrl: "https://example.com/item?utm_source=x", collectedTitle: "무선 헤드폰", ownerTitle: "내 헤드폰", collections: ["책상"] }],
      });
      expect(service.exportLibrary).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("Given 다른 출처의 페이지 When 백업을 받으면 Then 읽기라 출처를 묻지 않고 세션으로 판단한다", async () => {
    const { handlers } = given(allowed);
    const response = await handlers.getBackup(new Request(`${origin}/api/library/backup`, { headers: { origin: "https://evil.test" } }));
    expect(response.status).toBe(200);
  });

  it.each([
    { access: { kind: "signed_out" } as Access, status: 401, error: "signed_out", signedOut: false },
    { access: { kind: "forbidden" } as Access, status: 403, error: "forbidden", signedOut: true },
    { access: { kind: "unconfigured" } as Access, status: 503, error: "unconfigured", signedOut: false },
  ])("Given $error When 백업을 받으면 Then $status JSON 오류이고 보관함을 읽지 않는다", async ({ access, status, error, signedOut }) => {
    const { handlers, service, signOut } = given(access);
    const response = await handlers.getBackup(download());
    expect(response.status).toBe(status);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect((await errorOf(response)).error).toBe(error);
    expect(service.exportLibrary).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(signedOut ? 1 : 0);
  });

  it("Given 저장소 오류 When 백업을 받으면 Then 503 JSON 오류이고 첨부 파일이 아니다", async () => {
    const { handlers, service } = given(allowed);
    service.exportLibrary.mockRejectedValueOnce(new LibraryError("storage_unavailable", "저장소를 사용할 수 없어요."));
    const response = await handlers.getBackup(download());
    expect(response.status).toBe(503);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect((await errorOf(response)).error).toBe("storage_unavailable");
  });
});

describe("POST /api/library/restore", () => {
  const file = () => toLibraryBackupDocument(backup, new Date("2026-11-13T05:12:00.000Z"));
  const restore = (body: unknown, headers: Record<string, string> = {}) => post("/api/library/restore", body, headers);
  const restored: Library = { products: [{ ...product, title: "내 헤드폰", revision: 2 }], collections: [collection] };

  it("Given 백업 파일 When 복원하면 Then 링크에서 판별 주소를 얻은 명령으로 바꾸고, 결과를 응답 뒤 정리에 넘기고, 바뀐 보관함을 돌려준다", async () => {
    const { handlers, service, settleRestore } = given(allowed);
    const result: LibraryRestoreResult = { library: restored, replacedPictures: [] };
    service.restoreLibrary.mockResolvedValueOnce(result);

    const response = await handlers.postRestore(restore(file()));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(libraryReadResponseSchema.parse(await response.json())).toEqual({
      products: [{ ...product, title: "내 헤드폰", revision: 2 }], collections: [collection],
    });
    expect(service.restoreLibrary).toHaveBeenCalledWith({ backup });
    expect(settleRestore).toHaveBeenCalledWith(result);
  });

  it("Given 16KiB를 넘지만 4MiB 이하인 백업 When 복원하면 Then 받는다", async () => {
    const { handlers, service } = given(allowed);
    const large = { ...file(), products: [{ ...file().products[0], note: "가".repeat(3000) }] };
    const body = JSON.stringify({ ...large, products: Array.from({ length: 10 }, (_, index) => ({ ...large.products[0], sourceUrl: `https://example.com/item/${index}` })) });
    expect(new TextEncoder().encode(body).byteLength).toBeGreaterThan(16 * 1024);

    expect((await handlers.postRestore(restore(body))).status).toBe(200);
    expect(service.restoreLibrary).toHaveBeenCalledOnce();
  });

  it.each([
    ["선언한 길이", (body: string) => restore(body, { "content-length": String(MAX_BACKUP_BYTES + 1) })],
    ["길이 없이 흘려보낸 본문", (body: string) => new Request(`${origin}/api/library/restore`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: new Blob([body]).stream(),
      duplex: "half",
    } as RequestInit)],
  ])("Given 4MiB를 넘는 %s When 복원하면 Then 413이고 바꾸지 않는다", async (_, request) => {
    const { handlers, service, settleRestore } = given(allowed);
    const response = await handlers.postRestore(request(" ".repeat(MAX_BACKUP_BYTES + 1)));
    expect(response.status).toBe(413);
    expect((await errorOf(response)).error).toBe("payload_too_large");
    expect(service.restoreLibrary).not.toHaveBeenCalled();
    expect(settleRestore).not.toHaveBeenCalled();
  });

  it("Given 다른 출처 When 복원하면 Then 403이고 본문을 읽지 않는다", async () => {
    const { handlers, service } = given(allowed);
    const response = await handlers.postRestore(restore(file(), { origin: "https://evil.test" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(service.restoreLibrary).not.toHaveBeenCalled();
  });

  it("Given JSON이 아닌 형식 When 복원하면 Then 415다", async () => {
    const { handlers, service } = given(allowed);
    expect((await handlers.postRestore(restore(file(), { "content-type": "text/plain" }))).status).toBe(415);
    expect(service.restoreLibrary).not.toHaveBeenCalled();
  });

  it.each([
    ["깨진 JSON", "{", undefined, "입력을 확인해 주세요."],
    ["moti 백업이 아닌 JSON", { products: [] }, undefined, "moti 백업 파일이 아니에요."],
    ["더 새로운 버전", { format: "moti.library-backup", version: 2 }, "version", "더 새로운 moti에서 만든 백업이에요. 화면을 새로고침한 뒤 다시 시도해 주세요."],
    ["바뀐 파일", { ...toLibraryBackupDocument(backup, new Date()), signature: "x" }, "signature", "백업 파일이 손상되었거나 바뀌었어요."],
    ["서버의 오늘보다 뒤의 구매일", {
      ...toLibraryBackupDocument({ ...backup, products: [{ ...backup.products[0], purchase: { status: "purchased", date: "2999-01-01", price: null } }] }, new Date()),
    }, "products.0.purchase.date", "구매일은 오늘까지 입력할 수 있어요."],
  ])("Given %s When 복원하면 Then 400과 첫 문제의 위치를 돌려주고 보관함을 바꾸지 않는다", async (_, body, field, message) => {
    const { handlers, service, settleRestore } = given(allowed);
    const response = await handlers.postRestore(restore(body));
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toEqual({ error: "invalid_input", message, ...(field && { field }) });
    expect(service.restoreLibrary).not.toHaveBeenCalled();
    expect(settleRestore).not.toHaveBeenCalled();
  });

  it.each([
    [new LibraryError("invalid_input", "보관함 요청을 처리하지 못했어요."), 400, "invalid_input"],
    [new LibraryError("storage_unavailable", "보관함 요청을 처리하지 못했어요."), 503, "storage_unavailable"],
    [new Error("network"), 503, "storage_unavailable"],
  ])("Given 저장소가 %s로 거절 When 복원하면 Then %i이고 응답 뒤 정리를 하지 않는다", async (error, status, code) => {
    const { handlers, service, settleRestore } = given(allowed);
    service.restoreLibrary.mockRejectedValueOnce(error);
    const response = await handlers.postRestore(restore(file()));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(settleRestore).not.toHaveBeenCalled();
  });

  it.each([
    { access: { kind: "signed_out" } as Access, status: 401, signedOut: false },
    { access: { kind: "forbidden" } as Access, status: 403, signedOut: true },
    { access: { kind: "unconfigured" } as Access, status: 503, signedOut: false },
  ])("Given $access.kind When 복원하면 Then $status 응답이고 보관함을 바꾸지 않는다", async ({ access, status, signedOut }) => {
    const { handlers, service, signOut } = given(access);
    expect((await handlers.postRestore(restore(file()))).status).toBe(status);
    expect(service.restoreLibrary).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(signedOut ? 1 : 0);
  });
});

describe("GET /api/share-keys", () => {
  const read = (headers: Record<string, string> = {}) => new Request(`${origin}/api/share-keys`, { headers });

  it("Given 허용한 Google 계정 When 저장 키를 읽으면 Then 200과 끝 네 글자·시각만 돌려주고 비밀은 없다", async () => {
    const { handlers, shareKeys } = given(allowed);
    const response = await handlers.getShareKey(read());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    expect(shareKeyReadResponseSchema.parse(JSON.parse(text))).toEqual({ key: shareKey });
    expect(text).not.toContain("moti_sk_");
    expect(shareKeys.read).toHaveBeenCalledOnce();
  });

  it("Given 키를 만든 적 없음 When 읽으면 Then key는 null이다", async () => {
    const { handlers, shareKeys } = given(allowed);
    shareKeys.read.mockResolvedValueOnce(null);
    expect(shareKeyReadResponseSchema.parse(await (await handlers.getShareKey(read())).json())).toEqual({ key: null });
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "forbidden" } as Access, 403, "forbidden"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given %j When 읽으면 Then %i %s이고 키를 읽지 않는다", async (access, status, code) => {
    const { handlers, shareKeys, signOut } = given(access);
    const response = await handlers.getShareKey(read({ authorization: `Bearer ${shareSecret}` }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(shareKeys.read).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(code === "forbidden" ? 1 : 0);
  });
});

describe("POST /api/share-keys", () => {
  it("Given 같은 출처의 소유자 When 화면에 키가 없던 상태로 만들면 Then 201과 비밀을 한 번 돌려주고 캐시하지 않는다", async () => {
    const { handlers, shareKeys } = given(allowed);
    const response = await handlers.postShareKey(post("/api/share-keys", { replaces: null }));
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(shareKeyIssueResponseSchema.parse(await response.json())).toEqual({ key: shareKey, secret: shareSecret });
    expect(shareKeys.issue).toHaveBeenCalledWith({ replaces: null });
  });

  it("Given 화면이 본 활성 키 When 새 키로 바꾸면 Then 그 키 ID를 소문자로 넘긴다", async () => {
    const { handlers, shareKeys } = given(allowed);
    await handlers.postShareKey(post("/api/share-keys", { replaces: shareKey.id.toUpperCase() }));
    expect(shareKeys.issue).toHaveBeenCalledWith({ replaces: shareKey.id });
  });

  it.each([
    ["다른 출처", { origin: "https://evil.example" }],
    ["Origin 없음", { origin: "" }],
  ])("Given %s When 키를 만들면 Then 403 cross_origin이고 키를 만들지 않는다", async (_name, headers) => {
    const { handlers, shareKeys } = given(allowed);
    const request = post("/api/share-keys", { replaces: null }, headers);
    if (!headers.origin) request.headers.delete("origin");
    const response = await handlers.postShareKey(request);
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(shareKeys.issue).not.toHaveBeenCalled();
  });

  it.each([
    ["UUID가 아닌 replaces", { replaces: "not-a-uuid" }],
    ["replaces 없음", {}],
    ["다른 필드", { replaces: null, label: "아이폰" }],
    ["숫자 replaces", { replaces: 1 }],
  ])("Given %s When 키를 만들면 Then 400이고 키를 만들지 않는다", async (_name, body) => {
    const { handlers, shareKeys } = given(allowed);
    const response = await handlers.postShareKey(post("/api/share-keys", body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(shareKeys.issue).not.toHaveBeenCalled();
  });

  it("Given 다른 곳에서 키가 바뀜 When 오래된 화면으로 만들면 Then 409 revision_conflict다", async () => {
    const { handlers, shareKeys } = given(allowed);
    shareKeys.issue.mockRejectedValueOnce(new LibraryError("revision_conflict", "stale"));
    const response = await handlers.postShareKey(post("/api/share-keys", { replaces: null }));
    expect(response.status).toBe(409);
    expect((await errorOf(response)).error).toBe("revision_conflict");
  });

  it("Given 세션 없음 When 키를 만들면 Then 401이고 키를 만들지 않는다", async () => {
    const { handlers, shareKeys } = given({ kind: "signed_out" });
    const response = await handlers.postShareKey(post("/api/share-keys", { replaces: null }, { authorization: `Bearer ${shareSecret}` }));
    expect(response.status).toBe(401);
    expect(shareKeys.issue).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/share-keys/{keyId}", () => {
  const revoke = (keyId: string, headers: Record<string, string> = { origin }) =>
    new Request(`${origin}/api/share-keys/${keyId}`, { method: "DELETE", headers });
  const route = (keyId: string) => ({ params: Promise.resolve({ keyId }) });

  it("Given 같은 출처의 소유자 When 키를 폐기하면 Then 200과 폐기 시각이 있는 키를 돌려준다", async () => {
    const { handlers, shareKeys } = given(allowed);
    const response = await handlers.deleteShareKey(revoke(shareKey.id), route(shareKey.id.toUpperCase()));
    expect(response.status).toBe(200);
    expect(shareKeyRevokeResponseSchema.parse(await response.json())).toEqual({
      key: { ...shareKey, revokedAt: "2026-11-13T06:00:00.000Z" },
    });
    expect(shareKeys.revoke).toHaveBeenCalledWith({ keyId: shareKey.id });
  });

  it("Given 다른 출처 When 키를 폐기하면 Then 403이고 폐기하지 않는다", async () => {
    const { handlers, shareKeys } = given(allowed);
    const response = await handlers.deleteShareKey(revoke(shareKey.id, { origin: "https://evil.example" }), route(shareKey.id));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(shareKeys.revoke).not.toHaveBeenCalled();
  });

  it("Given UUID가 아닌 키 ID When 폐기하면 Then 400이고 폐기하지 않는다", async () => {
    const { handlers, shareKeys } = given(allowed);
    const response = await handlers.deleteShareKey(revoke("abc"), route("abc"));
    expect(response.status).toBe(400);
    expect(shareKeys.revoke).not.toHaveBeenCalled();
  });

  it("Given 소유자에게 없는 키 When 폐기하면 Then 404 share_key_missing이다", async () => {
    const { handlers, shareKeys } = given(allowed);
    shareKeys.revoke.mockRejectedValueOnce(new LibraryError("share_key_missing", "missing"));
    const response = await handlers.deleteShareKey(revoke(shareKey.id), route(shareKey.id));
    expect(response.status).toBe(404);
    expect(await errorOf(response)).toEqual({ error: "share_key_missing", message: "missing" });
  });
});

describe("GET /api/worker-keys", () => {
  const read = (headers: Record<string, string> = {}) => new Request(`${origin}/api/worker-keys`, { headers });

  it("Given 허용한 Google 계정 When 작업 키를 읽으면 Then 200과 끝 네 글자·시각·최근 실행의 셈만 돌려주고 비밀은 없다", async () => {
    const { handlers, workerKeys } = given(allowed);
    const response = await handlers.getWorkerKey(read());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    expect(workerReadResponseSchema.parse(JSON.parse(text))).toEqual({ key: workerKey, runs: [workerRun] });
    expect(text).not.toContain("moti_wk_");
    expect(workerKeys.read).toHaveBeenCalledOnce();
  });

  it.each([
    [{ kind: "signed_out" } as Access, 401, "signed_out"],
    [{ kind: "forbidden" } as Access, 403, "forbidden"],
    [{ kind: "unconfigured" } as Access, 503, "unconfigured"],
  ])("Given %j When 작업 키만 보내 읽으면 Then %i %s이고 키를 읽지 않는다", async (access, status, code) => {
    const { handlers, workerKeys } = given(access);
    const response = await handlers.getWorkerKey(read({ authorization: `Bearer ${workerSecret}` }));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(workerKeys.read).not.toHaveBeenCalled();
  });
});

describe("POST /api/worker-keys", () => {
  it("Given 같은 출처의 소유자 When 화면에 키가 없던 상태로 만들면 Then 201과 비밀을 한 번 돌려주고 캐시하지 않는다", async () => {
    const { handlers, workerKeys } = given(allowed);
    const response = await handlers.postWorkerKey(post("/api/worker-keys", { replaces: null }));
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(workerKeyIssueResponseSchema.parse(await response.json())).toEqual({ key: workerKey, secret: workerSecret });
    expect(workerKeys.issue).toHaveBeenCalledWith({ replaces: null });
  });

  it("Given 화면이 본 활성 키 When 새 키로 바꾸면 Then 그 키 ID를 소문자로 넘긴다", async () => {
    const { handlers, workerKeys } = given(allowed);
    await handlers.postWorkerKey(post("/api/worker-keys", { replaces: workerKey.id.toUpperCase() }));
    expect(workerKeys.issue).toHaveBeenCalledWith({ replaces: workerKey.id });
  });

  it("Given 다른 출처 When 키를 만들면 Then 403 cross_origin이고 키를 만들지 않는다", async () => {
    const { handlers, workerKeys } = given(allowed);
    const response = await handlers.postWorkerKey(post("/api/worker-keys", { replaces: null }, { origin: "https://evil.example" }));
    expect(response.status).toBe(403);
    expect((await errorOf(response)).error).toBe("cross_origin");
    expect(workerKeys.issue).not.toHaveBeenCalled();
  });

  it.each([
    ["UUID가 아닌 replaces", { replaces: "not-a-uuid" }],
    ["replaces 없음", {}],
    ["다른 필드", { replaces: null, label: "github" }],
  ])("Given %s When 키를 만들면 Then 400이고 키를 만들지 않는다", async (_name, body) => {
    const { handlers, workerKeys } = given(allowed);
    const response = await handlers.postWorkerKey(post("/api/worker-keys", body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).error).toBe("invalid_input");
    expect(workerKeys.issue).not.toHaveBeenCalled();
  });

  it("Given 다른 곳에서 키가 바뀜 When 오래된 화면으로 만들면 Then 409 revision_conflict다", async () => {
    const { handlers, workerKeys } = given(allowed);
    workerKeys.issue.mockRejectedValueOnce(new LibraryError("revision_conflict", "stale"));
    const response = await handlers.postWorkerKey(post("/api/worker-keys", { replaces: null }));
    expect(response.status).toBe(409);
    expect((await errorOf(response)).error).toBe("revision_conflict");
  });

  it("Given 세션 없이 작업 키만 보냄 When 키를 만들면 Then 401이고 키를 만들지 않는다", async () => {
    const { handlers, workerKeys } = given({ kind: "signed_out" });
    const response = await handlers.postWorkerKey(post("/api/worker-keys", { replaces: null }, { authorization: `Bearer ${workerSecret}` }));
    expect(response.status).toBe(401);
    expect(workerKeys.issue).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/worker-keys/{keyId}", () => {
  const revoke = (keyId: string, headers: Record<string, string> = { origin }) =>
    new Request(`${origin}/api/worker-keys/${keyId}`, { method: "DELETE", headers });
  const route = (keyId: string) => ({ params: Promise.resolve({ keyId }) });

  it("Given 같은 출처의 소유자 When 키를 폐기하면 Then 200과 폐기 시각이 있는 키를 돌려준다", async () => {
    const { handlers, workerKeys } = given(allowed);
    const response = await handlers.deleteWorkerKey(revoke(workerKey.id), route(workerKey.id.toUpperCase()));
    expect(response.status).toBe(200);
    expect(workerKeyRevokeResponseSchema.parse(await response.json())).toEqual({
      key: { ...workerKey, revokedAt: "2026-11-13T06:00:00.000Z" },
    });
    expect(workerKeys.revoke).toHaveBeenCalledWith({ keyId: workerKey.id });
  });

  it("Given 다른 출처나 UUID가 아닌 ID When 폐기하면 Then 403·400이고 폐기하지 않는다", async () => {
    const { handlers, workerKeys } = given(allowed);
    expect((await handlers.deleteWorkerKey(revoke(workerKey.id, { origin: "https://evil.example" }), route(workerKey.id))).status).toBe(403);
    expect((await handlers.deleteWorkerKey(revoke("abc"), route("abc"))).status).toBe(400);
    expect(workerKeys.revoke).not.toHaveBeenCalled();
  });

  it("Given 소유자에게 없는 키 When 폐기하면 Then 404 worker_key_missing이다", async () => {
    const { handlers, workerKeys } = given(allowed);
    workerKeys.revoke.mockRejectedValueOnce(new LibraryError("worker_key_missing", "missing"));
    const response = await handlers.deleteWorkerKey(revoke(workerKey.id), route(workerKey.id));
    expect(response.status).toBe(404);
    expect(await errorOf(response)).toEqual({ error: "worker_key_missing", message: "missing" });
  });
});

describe("POST /api/library/metadata", () => {
  it("Given 같은 출처의 소유자 When 화면이 열리며 깨우면 Then 202와 깨운 상품을 돌려주고 응답 뒤 수집과 남은 사진 정리를 맡긴다", async () => {
    const { handlers, wake, collectAll, sweep } = given(allowed);
    const response = await handlers.postMetadataWake(post("/api/library/metadata", {}));
    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(metadataWakeResponseSchema.parse(await response.json())).toEqual({ products: [product] });
    expect(wake).toHaveBeenCalledWith({ limit: 8 });
    expect(collectAll).toHaveBeenCalledExactlyOnceWith([{ productId: product.id, generation: 1 }]);
    expect(sweep).toHaveBeenCalledExactlyOnceWith();
  });

  it("Given 깨울 상품 없음 When 깨우면 Then 빈 목록이고 수집은 맡기지 않지만 남은 사진 정리는 맡긴다", async () => {
    const { handlers, wake, collectAll, sweep } = given(allowed);
    wake.mockResolvedValueOnce({ products: [] });
    const response = await handlers.postMetadataWake(post("/api/library/metadata", {}));
    expect(metadataWakeResponseSchema.parse(await response.json())).toEqual({ products: [] });
    expect(collectAll).not.toHaveBeenCalled();
    expect(sweep).toHaveBeenCalledExactlyOnceWith();
  });

  it.each([
    ["다른 출처", () => post("/api/library/metadata", {}, { origin: "https://evil.example" }), 403, "cross_origin"],
    ["다른 필드", () => post("/api/library/metadata", { limit: 100 }), 400, "invalid_input"],
    ["JSON이 아닌 형식", () => post("/api/library/metadata", "{}", { "content-type": "text/plain" }), 415, "unsupported_media_type"],
  ] as const)("Given %s When 깨우면 Then 거절하고 깨우지도 정리하지도 않는다", async (_name, request, status, code) => {
    const { handlers, wake, collectAll, sweep } = given(allowed);
    const response = await handlers.postMetadataWake(request());
    expect(response.status).toBe(status);
    expect((await errorOf(response)).error).toBe(code);
    expect(wake).not.toHaveBeenCalled();
    expect(collectAll).not.toHaveBeenCalled();
    expect(sweep).not.toHaveBeenCalled();
  });

  it("Given 세션 없음 When 깨우면 Then 401이고 깨우지도 정리하지도 않는다", async () => {
    const { handlers, wake, sweep } = given({ kind: "signed_out" });
    expect((await handlers.postMetadataWake(post("/api/library/metadata", {}))).status).toBe(401);
    expect(wake).not.toHaveBeenCalled();
    expect(sweep).not.toHaveBeenCalled();
  });

  it("Given 저장소 오류 When 깨우면 Then 503이고 수집도 정리도 맡기지 않는다", async () => {
    const { handlers, wake, collectAll, sweep } = given(allowed);
    wake.mockRejectedValueOnce(new LibraryError("storage_unavailable", "down"));
    expect((await handlers.postMetadataWake(post("/api/library/metadata", {}))).status).toBe(503);
    expect(collectAll).not.toHaveBeenCalled();
    expect(sweep).not.toHaveBeenCalled();
  });
});
