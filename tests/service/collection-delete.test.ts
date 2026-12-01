import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  toCollectionDeleteCommand,
  toCollectionRenameCommand,
  toLinkSaveCommand,
  toProductChangeCommand,
} from "../../src/features/library/application/commands";
import { createLibraryService } from "../../src/features/library/application/library-service";
import { createSupabaseLibraryStore } from "../../src/features/library/infrastructure/supabase-library-store";
import { createDatabaseFixture, type DatabaseFixture } from "../support/database";

let fixture: DatabaseFixture;
beforeEach(async () => { fixture = await createDatabaseFixture(); });
// No transaction wraps a test: each one commits for real and cleanup deletes the owner's rows afterwards.
afterEach(async () => {
  if (!fixture) return;
  try { await fixture.cleanup(); } finally { await fixture.close(); }
});

const service = (client = fixture.owner.client) => createLibraryService(createSupabaseLibraryStore(client));

async function saved(collectionIds: string[] = []) {
  return (await service().saveLink(toLinkSaveCommand({ url: `https://shop.example/${randomUUID()}`, option: "", collectionIds }))).product;
}

describe("실제 저장소를 쓰는 컬렉션 삭제 서비스", () => {
  it("컬렉션을 지우면 새로 읽은 보관함에서 컬렉션과 그 소속만 사라지고 상품과 revision은 남는다", async () => {
    const desk = await service().createCollection({ name: "책상" });
    const room = await service().createCollection({ name: "방" });
    const lamp = await saved([desk.id, room.id]);

    expect(await service().deleteCollection(toCollectionDeleteCommand(desk.id.toUpperCase(), { revision: 1 })))
      .toEqual({ collectionId: desk.id });

    const library = await service().snapshot();
    expect(library.collections).toEqual([room]);
    expect(library.products).toEqual([{ ...lamp, collectionIds: [room.id] }]);
  });

  it("다른 곳에서 이름이 바뀐 컬렉션을 오래된 revision으로 지우면 revision_conflict이고 컬렉션은 남는다", async () => {
    const desk = await service().createCollection({ name: "책상" });
    const renamed = await service().renameCollection(toCollectionRenameCommand(desk.id, { revision: 1, name: "작업 공간" }));

    await expect(service().deleteCollection(toCollectionDeleteCommand(desk.id, { revision: 1 })))
      .rejects.toMatchObject({ code: "revision_conflict" });
    expect((await service().snapshot()).collections).toEqual([renamed]);
  });

  it("이미 지운 컬렉션을 다시 지우면 collection_missing이다", async () => {
    const desk = await service().createCollection({ name: "책상" });
    await service().deleteCollection(toCollectionDeleteCommand(desk.id, { revision: 1 }));
    await expect(service().deleteCollection(toCollectionDeleteCommand(desk.id, { revision: 1 })))
      .rejects.toMatchObject({ code: "collection_missing" });
  });

  it("허용하지 않은 사용자는 서비스에서도 컬렉션을 지우지 못한다", async () => {
    const desk = await service().createCollection({ name: "책상" });
    await expect(service(fixture.stranger.client).deleteCollection(toCollectionDeleteCommand(desk.id, { revision: 1 })))
      .rejects.toMatchObject({ code: "unauthorized" });
    expect((await service().snapshot()).collections).toEqual([desk]);
  });

  it("지운 뒤에도 소속이던 상품은 화면이 본 revision으로 고치고, 지운 컬렉션을 담아 고치면 collection_missing이다", async () => {
    const desk = await service().createCollection({ name: "책상" });
    const lamp = await saved([desk.id]);
    await service().deleteCollection(toCollectionDeleteCommand(desk.id, { revision: 1 }));

    const stale = toProductChangeCommand(lamp.id, { revision: 1, change: { type: "details", title: null, note: "메모", collectionIds: [desk.id] } }, "2026-12-02");
    await expect(service().changeProduct(stale)).rejects.toMatchObject({ code: "collection_missing" });

    const fresh = toProductChangeCommand(lamp.id, { revision: 1, change: { type: "details", title: null, note: "메모", collectionIds: [] } }, "2026-12-02");
    expect(await service().changeProduct(fresh)).toMatchObject({ revision: 2, note: "메모", collectionIds: [] });
  });
});
