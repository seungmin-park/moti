import type { z } from "zod";
import { loginPath } from "../../auth/presentation/login-error";
import {
  shareKeyIssueResponseSchema,
  shareKeyReadResponseSchema,
  shareKeyRevokeResponseSchema,
  type ShareKeyIssueRequest,
  type ShareKeyIssueResponse,
  type ShareKeyReadResponse,
  type ShareKeyRevokeResponse,
} from "../../share/presentation/share-dto";
import {
  workerKeyIssueResponseSchema,
  workerKeyRevokeResponseSchema,
  workerReadResponseSchema,
  type WorkerKeyIssueRequest,
  type WorkerKeyIssueResponse,
  type WorkerKeyRevokeResponse,
  type WorkerReadResponse,
} from "../../worker/presentation/worker-dto";
import { MAX_BACKUP_BYTES, backupFileName, readLibraryBackup, type BackupCounts } from "../presentation/library-backup";
import {
  collectionCreateResponseSchema,
  collectionDeleteResponseSchema,
  collectionRenameResponseSchema,
  errorResponseSchema,
  libraryReadResponseSchema,
  linkSaveResponseSchema,
  metadataRetryResponseSchema,
  metadataWakeResponseSchema,
  productChangeResponseSchema,
  productDeleteResponseSchema,
  type CollectionCreateRequest,
  type CollectionCreateResponse,
  type CollectionDeleteRequest,
  type CollectionDeleteResponse,
  type CollectionRenameRequest,
  type CollectionRenameResponse,
  type ErrorCode,
  type ErrorResponse,
  type LibraryReadResponse,
  type LinkSaveRequest,
  type LinkSaveResponse,
  type MetadataRetryRequest,
  type MetadataRetryResponse,
  type MetadataWakeResponse,
  type ProductChangeRequest,
  type ProductChangeResponse,
  type ProductDeleteRequest,
  type ProductDeleteResponse,
} from "../presentation/library-dto";

export type FieldName = "url" | "option" | "collection" | "title" | "note" | "date" | "price" | "wishPrice" | "picture";
export type ApiFailure =
  | { kind: "redirect"; to: string }
  | { kind: "invalid"; field: FieldName | null; message: string }
  | { kind: "stale"; message: string }
  | { kind: "unavailable"; message: string };
export type ApiOutcome<T> = { ok: true; value: T } | { ok: false; failure: ApiFailure };
export type Endpoint =
  | "library.read"
  | "link.save"
  | "collection.create"
  | "collection.rename"
  | "collection.delete"
  | "metadata.retry"
  | "metadata.wake"
  | "product.change"
  | "product.delete"
  | "picture.paste"
  | "picture.clear"
  | "library.backup"
  | "library.restore"
  | "share.read"
  | "share.issue"
  | "share.revoke"
  | "worker.read"
  | "worker.issue"
  | "worker.revoke";
// A backup the server made and the reader accepted, kept as the exact text the owner downloads.
export type BackupFile = { name: string; text: string; counts: BackupCounts; restorable: boolean };
export type LibraryApi = {
  read(): Promise<ApiOutcome<LibraryReadResponse>>;
  saveLink(body: LinkSaveRequest): Promise<ApiOutcome<LinkSaveResponse>>;
  createCollection(body: CollectionCreateRequest): Promise<ApiOutcome<CollectionCreateResponse>>;
  renameCollection(collectionId: string, body: CollectionRenameRequest): Promise<ApiOutcome<CollectionRenameResponse>>;
  deleteCollection(collectionId: string, body: CollectionDeleteRequest): Promise<ApiOutcome<CollectionDeleteResponse>>;
  retryMetadata(productId: string, body: MetadataRetryRequest): Promise<ApiOutcome<MetadataRetryResponse>>;
  changeProduct(productId: string, body: ProductChangeRequest): Promise<ApiOutcome<ProductChangeResponse>>;
  deleteProduct(productId: string, body: ProductDeleteRequest): Promise<ApiOutcome<ProductDeleteResponse>>;
  // Sends the prepared picture's bytes; the server sniffs and re-encodes them.
  pastePicture(productId: string, image: Blob): Promise<ApiOutcome<ProductChangeResponse>>;
  clearPicture(productId: string): Promise<ApiOutcome<ProductChangeResponse>>;
  exportBackup(): Promise<ApiOutcome<BackupFile>>;
  // Sends the chosen file's text unchanged, so the server checks exactly what the screen checked.
  restore(text: string): Promise<ApiOutcome<LibraryReadResponse>>;
  wake(): Promise<ApiOutcome<MetadataWakeResponse>>;
  readShareKey(): Promise<ApiOutcome<ShareKeyReadResponse>>;
  issueShareKey(body: ShareKeyIssueRequest): Promise<ApiOutcome<ShareKeyIssueResponse>>;
  revokeShareKey(keyId: string): Promise<ApiOutcome<ShareKeyRevokeResponse>>;
  readWorker(): Promise<ApiOutcome<WorkerReadResponse>>;
  issueWorkerKey(body: WorkerKeyIssueRequest): Promise<ApiOutcome<WorkerKeyIssueResponse>>;
  revokeWorkerKey(keyId: string): Promise<ApiOutcome<WorkerKeyRevokeResponse>>;
};

const connection: ApiFailure = { kind: "unavailable", message: "연결을 확인하고 다시 시도해 주세요." };
const unavailable = (message: string) => (): ApiFailure => ({ kind: "unavailable", message });
const redirect = (to: string) => (): ApiFailure => ({ kind: "redirect", to });
const stale = (message: string) => (): ApiFailure => ({ kind: "stale", message });
// A field the endpoint's form has; any other field name from the server is shown as a form-level error.
const invalidIn = (fields: readonly FieldName[], fallback: string) => (error: ErrorResponse): ApiFailure => {
  const field = fields.find((name) => name === error.field) ?? null;
  return { kind: "invalid", field, message: field ? error.message : fallback };
};

type Mapping = Record<ErrorCode, (error: ErrorResponse) => ApiFailure>;

const session = {
  signed_out: redirect(loginPath()),
  forbidden: redirect(loginPath("forbidden")),
  unconfigured: redirect(loginPath("unconfigured")),
};
const readFailed = unavailable("보관함을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.");
const retryLater = unavailable("잠시 뒤 다시 시도해 주세요.");
const reload = unavailable("화면을 새로고침한 뒤 다시 시도해 주세요.");
const changedElsewhere = stale("다른 곳에서 먼저 바뀌었어요. 최신 내용을 불러왔어요. 확인 후 다시 저장해 주세요.");
const backupFailed = unavailable("백업을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.");
// The server refused before or inside the rolled-back transaction, so the library is known to be unchanged.
const unchanged = (message: string) => (): ApiFailure => ({ kind: "invalid", field: null, message: `${message} 보관함은 바뀌지 않았어요.` });
// A commit can precede a lost answer, so the screen re-reads instead of saying nothing changed.
const restoreUnknown = unavailable("복원을 마쳤는지 확인하지 못했어요.");

const readFailures: Mapping = {
  ...session,
  storage_unavailable: readFailed,
  cross_origin: readFailed,
  unsupported_media_type: readFailed,
  payload_too_large: readFailed,
  invalid_input: readFailed,
  collection_missing: readFailed,
  collection_duplicate: readFailed,
  identity_conflict: readFailed,
  product_missing: readFailed,
  metadata_not_retryable: readFailed,
  revision_conflict: readFailed,
  picture_missing: readFailed,
  share_key_missing: readFailed,
  worker_key_missing: readFailed,
};

const every = (failure: () => ApiFailure) => ({
  storage_unavailable: failure,
  cross_origin: failure,
  unsupported_media_type: failure,
  payload_too_large: failure,
  invalid_input: failure,
  collection_missing: failure,
  collection_duplicate: failure,
  identity_conflict: failure,
  product_missing: failure,
  metadata_not_retryable: failure,
  revision_conflict: failure,
  picture_missing: failure,
  share_key_missing: failure,
  worker_key_missing: failure,
});
const keyChanged = stale("다른 곳에서 키가 바뀌었어요. 최신 상태를 불러왔어요.");
// A key write whose answer is lost may still have committed, so the panel re-reads after any of these.
const keyWrite = (unknown: string): Mapping => ({
  ...session,
  ...every(unavailable(unknown)),
  cross_origin: reload,
  revision_conflict: keyChanged,
  share_key_missing: keyChanged,
  worker_key_missing: keyChanged,
});

const failures: Record<Endpoint, Mapping> = {
  "share.read": { ...session, ...every(unavailable("저장 키를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.")) },
  "share.issue": keyWrite("새 키를 받지 못했어요. 최신 상태를 불러왔어요."),
  "share.revoke": keyWrite("키를 폐기했는지 확인하지 못했어요. 최신 상태를 불러왔어요."),
  "worker.read": { ...session, ...every(unavailable("자동 확인 상태를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.")) },
  "worker.issue": keyWrite("새 키를 받지 못했어요. 최신 상태를 불러왔어요."),
  "worker.revoke": keyWrite("키를 폐기했는지 확인하지 못했어요. 최신 상태를 불러왔어요."),
  // The screen shows nothing when a wake fails: the library it read is still right, and the retry button remains.
  "metadata.wake": readFailures,
  "library.read": readFailures,
  "link.save": {
    ...session,
    storage_unavailable: retryLater,
    cross_origin: reload,
    unsupported_media_type: retryLater,
    payload_too_large: () => ({ kind: "invalid", field: "url", message: "링크가 너무 길어요." }),
    invalid_input: invalidIn(["url", "option", "collection"], "입력을 확인해 주세요."),
    collection_missing: stale("선택한 컬렉션을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    collection_duplicate: retryLater,
    identity_conflict: unavailable("같은 링크를 확인하지 못했어요. 다시 시도해 주세요."),
    product_missing: retryLater,
    metadata_not_retryable: retryLater,
    revision_conflict: retryLater,
    picture_missing: retryLater,
    share_key_missing: retryLater,
    worker_key_missing: retryLater,
  },
  "collection.create": {
    ...session,
    storage_unavailable: retryLater,
    cross_origin: reload,
    unsupported_media_type: retryLater,
    payload_too_large: () => ({ kind: "invalid", field: "collection", message: "컬렉션 이름이 너무 길어요." }),
    invalid_input: (error) => ({
      kind: "invalid",
      field: "collection",
      message: error.field === "collection" ? error.message : "입력을 확인해 주세요.",
    }),
    collection_missing: retryLater,
    collection_duplicate: stale("같은 이름의 컬렉션이 이미 있어요."),
    identity_conflict: retryLater,
    product_missing: retryLater,
    metadata_not_retryable: retryLater,
    revision_conflict: retryLater,
    picture_missing: retryLater,
    share_key_missing: retryLater,
    worker_key_missing: retryLater,
  },
  "collection.rename": {
    ...session,
    storage_unavailable: retryLater,
    cross_origin: reload,
    unsupported_media_type: retryLater,
    payload_too_large: () => ({ kind: "invalid", field: "collection", message: "컬렉션 이름이 너무 길어요." }),
    invalid_input: (error) => ({
      kind: "invalid",
      field: "collection",
      message: error.field === "collection" ? error.message : "입력을 확인해 주세요.",
    }),
    collection_missing: stale("컬렉션을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    collection_duplicate: stale("같은 이름의 컬렉션이 이미 있어요."),
    identity_conflict: retryLater,
    product_missing: retryLater,
    metadata_not_retryable: retryLater,
    revision_conflict: changedElsewhere,
    picture_missing: retryLater,
    share_key_missing: retryLater,
    worker_key_missing: retryLater,
  },
  // As a product delete: nothing to point at, and a missing or changed collection re-reads the library.
  "collection.delete": {
    ...session,
    ...every(retryLater),
    cross_origin: reload,
    invalid_input: reload,
    collection_missing: stale("컬렉션을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    revision_conflict: stale("다른 곳에서 먼저 바뀌었어요. 최신 내용을 불러왔어요. 확인 후 다시 삭제해 주세요."),
  },
  "metadata.retry": {
    ...session,
    storage_unavailable: retryLater,
    cross_origin: reload,
    unsupported_media_type: retryLater,
    payload_too_large: retryLater,
    invalid_input: reload,
    collection_missing: retryLater,
    collection_duplicate: retryLater,
    identity_conflict: retryLater,
    product_missing: stale("상품을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    metadata_not_retryable: stale("상품 상태가 바뀌었어요. 목록을 새로 불러왔어요."),
    revision_conflict: retryLater,
    picture_missing: retryLater,
    share_key_missing: retryLater,
    worker_key_missing: retryLater,
  },
  "product.change": {
    ...session,
    storage_unavailable: retryLater,
    cross_origin: reload,
    unsupported_media_type: retryLater,
    payload_too_large: () => ({ kind: "invalid", field: "note", message: "메모가 너무 길어요." }),
    invalid_input: invalidIn(["title", "note", "collection", "date", "price", "wishPrice"], "화면을 새로고침한 뒤 다시 시도해 주세요."),
    collection_missing: stale("선택한 컬렉션을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    collection_duplicate: retryLater,
    identity_conflict: retryLater,
    product_missing: stale("상품을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    metadata_not_retryable: retryLater,
    revision_conflict: changedElsewhere,
    picture_missing: retryLater,
    share_key_missing: retryLater,
    worker_key_missing: retryLater,
  },
  // A delete has no field to point at, so a refused input means the screen is out of date.
  "product.delete": {
    ...session,
    ...every(retryLater),
    cross_origin: reload,
    invalid_input: reload,
    product_missing: stale("상품을 찾을 수 없어요. 목록을 새로 불러왔어요."),
    revision_conflict: stale("다른 곳에서 먼저 바뀌었어요. 최신 내용을 불러왔어요. 확인 후 다시 삭제해 주세요."),
  },
  // The server's own words for a refused picture: they say what to copy instead.
  "picture.paste": {
    ...session,
    ...every(retryLater),
    // With `picture`, the server says the reservation lapsed and the owner pastes again.
    storage_unavailable: (error) => ({
      kind: "unavailable",
      message: error.field === "picture" ? error.message : "사진을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    }),
    cross_origin: reload,
    unsupported_media_type: (error) => ({ kind: "invalid", field: "picture", message: error.message }),
    payload_too_large: (error) => ({ kind: "invalid", field: "picture", message: error.message }),
    invalid_input: invalidIn(["picture"], "화면을 새로고침한 뒤 다시 시도해 주세요."),
    product_missing: stale("상품을 찾을 수 없어요. 목록을 새로 불러왔어요."),
  },
  "picture.clear": {
    ...session,
    ...every(retryLater),
    cross_origin: reload,
    invalid_input: reload,
    product_missing: stale("상품을 찾을 수 없어요. 목록을 새로 불러왔어요."),
  },
  "library.backup": {
    ...session,
    storage_unavailable: backupFailed,
    cross_origin: backupFailed,
    unsupported_media_type: backupFailed,
    payload_too_large: backupFailed,
    invalid_input: backupFailed,
    collection_missing: backupFailed,
    collection_duplicate: backupFailed,
    identity_conflict: backupFailed,
    product_missing: backupFailed,
    metadata_not_retryable: backupFailed,
    revision_conflict: backupFailed,
    picture_missing: backupFailed,
    share_key_missing: backupFailed,
    worker_key_missing: backupFailed,
  },
  "library.restore": {
    ...session,
    storage_unavailable: restoreUnknown,
    cross_origin: unchanged("화면을 새로고침한 뒤 다시 시도해 주세요."),
    unsupported_media_type: unchanged("복원 요청을 보내지 못했어요."),
    payload_too_large: unchanged("4MB보다 큰 백업은 한 번에 복원할 수 없어요."),
    invalid_input: (error) => unchanged(error.message)(),
    collection_missing: restoreUnknown,
    collection_duplicate: restoreUnknown,
    identity_conflict: restoreUnknown,
    product_missing: restoreUnknown,
    metadata_not_retryable: restoreUnknown,
    revision_conflict: restoreUnknown,
    picture_missing: restoreUnknown,
    share_key_missing: restoreUnknown,
    worker_key_missing: restoreUnknown,
  },
};

export function toApiFailure(endpoint: Endpoint, status: number, body: unknown): ApiFailure {
  const error = errorResponseSchema.safeParse(body);
  if (error.success) return failures[endpoint][error.data.error](error.data);
  return status === 401 ? session.signed_out() : connection;
}

type Success<T> = { status: number; parse: (body: unknown) => T | null };

// A large restore runs one transaction and the route allows 60 s; every other request gives up after 15 s.
const RESTORE_TIMEOUT_MS = 60_000;
// A paste uploads up to 4 MiB from a phone, then sharp and four bounded Storage or database calls run.
const PASTE_TIMEOUT_MS = 60_000;

export function createLibraryApi(fetcher: typeof fetch = (input, init) => fetch(input, init), timeoutMs = 15_000): LibraryApi {
  async function request<T>(
    endpoint: Endpoint, path: string, init: RequestInit, success: Success<T>[], timeout = timeoutMs,
  ): Promise<ApiOutcome<T>> {
    try {
      const response = await fetcher(path, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeout) });
      const body: unknown = await response.json().catch(() => undefined);
      if (!response.ok) return { ok: false, failure: toApiFailure(endpoint, response.status, body) };
      const value = success.find((expected) => expected.status === response.status)?.parse(body) ?? null;
      return value === null ? { ok: false, failure: connection } : { ok: true, value };
    } catch {
      return { ok: false, failure: connection };
    }
  }

  const write = (method: "POST" | "PATCH" | "DELETE", body: unknown): RequestInit => ({
    method,
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const parsed = <T>(schema: z.ZodType<T>) => (body: unknown): T | null => {
    const result = schema.safeParse(body);
    return result.success ? result.data : null;
  };
  const savedAs = (kind: LinkSaveResponse["kind"]) => (body: unknown) => {
    const value = parsed(linkSaveResponseSchema)(body);
    return value?.kind === kind ? value : null;
  };
  const segment = encodeURIComponent;

  return {
    read: () => request("library.read", "/api/library", { method: "GET", headers: { accept: "application/json" } }, [
      { status: 200, parse: parsed(libraryReadResponseSchema) },
    ]),
    saveLink: (body) => request("link.save", "/api/links", write("POST", body), [
      { status: 201, parse: savedAs("added") },
      { status: 200, parse: savedAs("duplicate") },
    ]),
    createCollection: (body) => request("collection.create", "/api/collections", write("POST", body), [
      { status: 201, parse: parsed(collectionCreateResponseSchema) },
    ]),
    renameCollection: (collectionId, body) => request("collection.rename", `/api/collections/${segment(collectionId)}`, write("PATCH", body), [
      { status: 200, parse: parsed(collectionRenameResponseSchema) },
    ]),
    deleteCollection: (collectionId, body) => request("collection.delete", `/api/collections/${segment(collectionId)}`, write("DELETE", body), [
      { status: 200, parse: parsed(collectionDeleteResponseSchema) },
    ]),
    retryMetadata: (productId, body) => request("metadata.retry", `/api/products/${segment(productId)}/metadata`, write("POST", body), [
      { status: 202, parse: parsed(metadataRetryResponseSchema) },
    ]),
    changeProduct: (productId, body) => request("product.change", `/api/products/${segment(productId)}`, write("PATCH", body), [
      { status: 200, parse: parsed(productChangeResponseSchema) },
    ]),
    deleteProduct: (productId, body) => request("product.delete", `/api/products/${segment(productId)}`, write("DELETE", body), [
      { status: 200, parse: parsed(productDeleteResponseSchema) },
    ]),
    pastePicture: (productId, image) => request("picture.paste", `/api/products/${segment(productId)}/picture`, {
      method: "PUT",
      headers: { "content-type": image.type || "application/octet-stream", accept: "application/json" },
      body: image,
    }, [{ status: 200, parse: parsed(productChangeResponseSchema) }], PASTE_TIMEOUT_MS),
    clearPicture: (productId) => request("picture.clear", `/api/products/${segment(productId)}/picture`, {
      method: "DELETE",
      headers: { accept: "application/json" },
    }, [{ status: 200, parse: parsed(productChangeResponseSchema) }]),
    async exportBackup() {
      try {
        const response = await fetcher("/api/library/backup", {
          method: "GET", headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(timeoutMs),
        });
        const text = await response.text();
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          body = undefined;
        }
        if (!response.ok) return { ok: false, failure: toApiFailure("library.backup", response.status, body) };
        const reading = readLibraryBackup(body);
        if (!reading.ok) return { ok: false, failure: backupFailed() };
        return {
          ok: true,
          value: {
            name: backupFileName(new Date(reading.document.exportedAt)),
            text,
            counts: reading.counts,
            restorable: new TextEncoder().encode(text).byteLength <= MAX_BACKUP_BYTES,
          },
        };
      } catch {
        return { ok: false, failure: connection };
      }
    },
    restore: (text) => request("library.restore", "/api/library/restore", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: text,
    }, [{ status: 200, parse: parsed(libraryReadResponseSchema) }], RESTORE_TIMEOUT_MS),
    wake: () => request("metadata.wake", "/api/library/metadata", write("POST", {}), [
      { status: 202, parse: parsed(metadataWakeResponseSchema) },
    ]),
    readShareKey: () => request("share.read", "/api/share-keys", { method: "GET", headers: { accept: "application/json" } }, [
      { status: 200, parse: parsed(shareKeyReadResponseSchema) },
    ]),
    issueShareKey: (body) => request("share.issue", "/api/share-keys", write("POST", body), [
      { status: 201, parse: parsed(shareKeyIssueResponseSchema) },
    ]),
    revokeShareKey: (keyId) => request("share.revoke", `/api/share-keys/${segment(keyId)}`, {
      method: "DELETE",
      headers: { accept: "application/json" },
    }, [{ status: 200, parse: parsed(shareKeyRevokeResponseSchema) }]),
    readWorker: () => request("worker.read", "/api/worker-keys", { method: "GET", headers: { accept: "application/json" } }, [
      { status: 200, parse: parsed(workerReadResponseSchema) },
    ]),
    issueWorkerKey: (body) => request("worker.issue", "/api/worker-keys", write("POST", body), [
      { status: 201, parse: parsed(workerKeyIssueResponseSchema) },
    ]),
    revokeWorkerKey: (keyId) => request("worker.revoke", `/api/worker-keys/${segment(keyId)}`, {
      method: "DELETE",
      headers: { accept: "application/json" },
    }, [{ status: 200, parse: parsed(workerKeyRevokeResponseSchema) }]),
  };
}
