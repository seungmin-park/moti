import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toLinkSaveCommand } from "../../src/features/library/application/commands";
import type { Collection, Product } from "../../src/features/library/domain/library";
import { createSupabaseLibraryStore } from "../../src/features/library/infrastructure/supabase-library-store";
import { createDatabaseFixture, type DatabaseFixture } from "../support/database";

let fixture: DatabaseFixture;
beforeEach(async () => { fixture = await createDatabaseFixture(); });
afterEach(async () => {
  if (!fixture) return;
  try { await fixture.cleanup(); } finally { await fixture.close(); }
});

const library = () => createSupabaseLibraryStore(fixture.owner.client);

async function rpc<T = unknown>(name: string, parameters: Record<string, unknown>, client: SupabaseClient = fixture.owner.client) {
  const { data, error } = await client.rpc(name, parameters);
  return { data: data as T, code: error?.code ?? null };
}

async function saved(collectionIds: string[] = []): Promise<Product> {
  return (await library().saveLink(toLinkSaveCommand({ url: `https://shop.example/${randomUUID()}`, option: "", collectionIds }))).product;
}

const remove = (collection: { id: string }, revision: number, client?: SupabaseClient) =>
  rpc<{ id: string }>("moti_delete_collection", { p_collection_id: collection.id, p_revision: revision }, client);

async function rows(collection: { id: string }) {
  const { rows: [counts] } = await fixture.admin.query<{ collections: number; memberships: number }>(
    `select (select count(*)::int from moti.collections where id = $1) as collections,
            (select count(*)::int from moti.product_collections where collection_id = $1) as memberships`,
    [collection.id],
  );
  return counts;
}

async function stored(product: Product) {
  const { rows: [row] } = await fixture.admin.query<{ revision: number; updated_at: Date }>(
    "select revision, updated_at from moti.products where id = $1", [product.id],
  );
  return row;
}

describe("컬렉션 삭제", () => {
  it("화면이 본 revision으로 지우면 컬렉션과 그 소속만 사라지고 상품·다른 소속은 남으며 id를 돌려준다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    const room = await library().createCollection({ name: "방" });
    const lamp = await saved([desk.id]);
    const chair = await saved([desk.id, room.id]);
    const sofa = await saved([room.id]);
    expect(await rows(desk)).toEqual({ collections: 1, memberships: 2 });

    expect(await remove(desk, 1)).toEqual({ data: { id: desk.id }, code: null });

    expect(await rows(desk)).toEqual({ collections: 0, memberships: 0 });
    const snapshot = await library().snapshot();
    expect(snapshot.collections).toEqual([room]);
    expect(snapshot.products.map(({ id, collectionIds }) => ({ id, collectionIds })).toSorted((a, b) => a.id.localeCompare(b.id)))
      .toEqual([
        { id: lamp.id, collectionIds: [] },
        { id: chair.id, collectionIds: [room.id] },
        { id: sofa.id, collectionIds: [room.id] },
      ].toSorted((a, b) => a.id.localeCompare(b.id)));
  });

  it("소속은 컬렉션 외래키의 on delete cascade로 함께 지운다", async () => {
    const { rows: constraints } = await fixture.admin.query<{ table: string; action: string }>(
      `select c.conrelid::regclass::text as table, c.confdeltype as action from pg_constraint c
       where c.contype = 'f' and c.confrelid = 'moti.collections'::regclass order by 1`,
    );
    expect(constraints).toEqual([{ table: "moti.product_collections", action: "c" }]);
  });

  it("소속 상품의 revision과 바뀐 시각은 그대로여서 화면이 본 revision으로 상품을 계속 고칠 수 있다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    const room = await library().createCollection({ name: "방" });
    const lamp = await saved([desk.id, room.id]);
    const before = await stored(lamp);

    await remove(desk, 1);

    expect(await stored(lamp)).toEqual(before);
    const edited = await rpc<{ revision: number; collection_ids: string[] }>("moti_edit_product", {
      p_product_id: lamp.id, p_revision: 1, p_title: null, p_note: "삭제 뒤 메모", p_collection_ids: [room.id],
    });
    expect(edited).toMatchObject({ code: null, data: { revision: 2, collection_ids: [room.id] } });
    expect((await rpc("moti_purchase_product", { p_product_id: lamp.id, p_revision: 2 })).code).toBeNull();
  });

  it("지운 컬렉션을 담은 채 상품을 고치면 M0003이고 상품은 바뀌지 않는다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    const lamp = await saved([desk.id]);
    await remove(desk, 1);

    const late = await rpc("moti_edit_product", {
      p_product_id: lamp.id, p_revision: 1, p_title: null, p_note: "다른 탭", p_collection_ids: [desk.id],
    });

    expect(late.code).toBe("M0003");
    expect(await stored(lamp)).toMatchObject({ revision: 1 });
  });

  it("다른 곳에서 이름이 바뀐 컬렉션을 오래된 revision으로 지우면 M0008이고 지우지 않으며, 최신 revision이면 지운다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    await saved([desk.id]);
    await rpc("moti_rename_collection", { p_collection_id: desk.id, p_revision: 1, p_name: "작업 공간" });

    expect(await remove(desk, 1)).toEqual({ data: null, code: "M0008" });
    expect(await rows(desk)).toEqual({ collections: 1, memberships: 1 });
    expect((await remove(desk, 3)).code).toBe("M0008");
    expect(await remove(desk, 2)).toEqual({ data: { id: desk.id }, code: null });
  });

  it("없는 컬렉션, 이미 지운 컬렉션, 다른 소유자의 컬렉션은 M0003이고 다른 소유자의 컬렉션은 그대로다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    await remove(desk, 1);
    const foreign = await fixture.admin.query<{ id: string }>(
      "insert into moti.collections (owner_id, name) values ($1, '다른 소유자') returning id", [fixture.stranger.id],
    );

    for (const id of [randomUUID(), desk.id, foreign.rows[0].id]) {
      expect(await remove({ id }, 1)).toEqual({ data: null, code: "M0003" });
    }
    expect((await rows(foreign.rows[0])).collections).toBe(1);
  });

  it.each([0, -1, null])("revision %s는 M0002이고 지우지 않는다", async (revision) => {
    const desk = await library().createCollection({ name: "책상" });
    expect((await remove(desk, revision as number)).code).toBe("M0002");
    expect((await rows(desk)).collections).toBe(1);
  });

  it("같은 revision으로 동시에 8번 지우면 하나만 성공하고 나머지는 M0003이다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    await saved([desk.id]);
    const results = await Promise.all(Array.from({ length: 8 }, () => remove(desk, 1)));
    expect(results.filter((result) => result.code === null)).toHaveLength(1);
    expect(results.filter((result) => result.code === "M0003")).toHaveLength(7);
  });

  it("지운 뒤 같은 이름으로 다시 만들면 새 id·revision 1의 빈 컬렉션이 된다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    await saved([desk.id]);
    await remove(desk, 1);

    const again: Collection = await library().createCollection({ name: "책상" });

    expect(again).toMatchObject({ name: "책상", revision: 1 });
    expect(again.id).not.toBe(desk.id);
    expect((await library().snapshot()).products[0].collectionIds).toEqual([]);
  });

  it("지운 컬렉션은 백업 파일의 컬렉션과 상품 소속에서도 빠진다", async () => {
    const desk = await library().createCollection({ name: "책상" });
    const room = await library().createCollection({ name: "방" });
    await saved([desk.id, room.id]);
    await remove(desk, 1);

    const backup = await library().exportLibrary();

    expect(backup.collections.map(({ name }) => name)).toEqual(["방"]);
    expect(backup.products.map(({ collectionNames }) => collectionNames)).toEqual([["방"]]);
  });

  it("삭제와 이름 바꾸기를 같은 revision으로 동시에 6쌍 보내도 교착 없이 한쪽만 이긴다", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, async (_, index) => {
      const collection = await library().createCollection({ name: `컬렉션 ${index}` });
      await saved([collection.id]);
      const [deleted, renamed] = await Promise.all([
        remove(collection, 1),
        rpc("moti_rename_collection", { p_collection_id: collection.id, p_revision: 1, p_name: `바뀐 이름 ${index}` }),
      ]);
      return { deleted: deleted.code, renamed: renamed.code, left: (await rows(collection)).collections };
    }));
    for (const result of results) {
      expect([
        { deleted: null, renamed: "M0003", left: 0 },
        { deleted: "M0008", renamed: null, left: 1 },
      ]).toContainEqual(result);
    }
  });
});

describe("컬렉션 삭제의 소유자 경계", () => {
  it.each(["anonymous", "stranger"] as const)("%s는 삭제 RPC를 실행하지 못하고 컬렉션과 소속이 남는다", async (who) => {
    const desk = await library().createCollection({ name: "책상" });
    await saved([desk.id]);
    const client = who === "anonymous" ? fixture.anonymous : fixture.stranger.client;
    expect((await remove(desk, 1, client)).code).toBe(who === "anonymous" ? "42501" : "M0001");
    expect(await rows(desk)).toEqual({ collections: 1, memberships: 1 });
  });
});
