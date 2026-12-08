import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { toLinkSaveCommand } from "../../src/features/library/application/commands";
import type { Collection, Product } from "../../src/features/library/domain/library";
import { createSupabaseLibraryStore } from "../../src/features/library/infrastructure/supabase-library-store";
import { createSupabaseCollectionStore } from "../../src/features/metadata/infrastructure/supabase-collection-store";
import { createDatabaseFixture, type DatabaseFixture } from "../support/database";
import { HTTP_OWNER_SUBJECT, readDatabaseConfig } from "../support/database-config";
import { expectNeutral } from "../support/neutral";
import { signInCookies } from "../support/session";

const { appUrl } = readDatabaseConfig();

let current: DatabaseFixture | undefined;

function fixture(): DatabaseFixture {
  if (!current) throw new Error("DB fixture가 준비되지 않았습니다.");
  return current;
}

test.beforeEach(async () => {
  current = await createDatabaseFixture({ ownerGoogleSubject: HTTP_OWNER_SUBJECT });
});

test.afterEach(async () => {
  const done = current;
  current = undefined;
  if (!done) return;
  try {
    await done.cleanup();
  } finally {
    await done.close();
  }
});

const library = () => createSupabaseLibraryStore(fixture().owner.client);

async function signIn(context: BrowserContext) {
  const jar = await signInCookies(fixture().owner);
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, url: appUrl, sameSite: "Lax" as const })));
}

// A product whose collection already settled, so the screen has nothing to poll for.
async function saved(title: string, collections: Collection[] = []): Promise<Product> {
  const product = (await library().saveLink(toLinkSaveCommand({
    url: `https://shop.example/${randomUUID()}`, option: "", collectionIds: collections.map(({ id }) => id),
  }))).product;
  const jobs = createSupabaseCollectionStore(fixture().owner.client);
  const claim = await jobs.claim({ productId: product.id, generation: 1 });
  if (claim.kind !== "claimed") throw new Error(`작업을 맡지 못했습니다: ${JSON.stringify(claim)}`);
  const settlement = await jobs.complete(claim.job, { title, price: { amountMinor: 59000, currency: "KRW" }, imageSourceUrl: null }, { outcome: "absent" });
  if (settlement.kind !== "applied") throw new Error("수집 결과를 남기지 못했습니다.");
  return settlement.product;
}

async function stored(collection: Collection) {
  const { rows } = await fixture().admin.query<{ collections: number; memberships: number }>(
    `select (select count(*)::int from moti.collections where id = $1) as collections,
            (select count(*)::int from moti.product_collections where collection_id = $1) as memberships`,
    [collection.id],
  );
  return rows[0];
}

const cards = (page: Page) => page.getByRole("button", { name: /상세 보기$/ });
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const renameDialog = (page: Page) => page.getByRole("dialog", { name: "컬렉션 이름 바꾸기" });
const openRename = (page: Page) => page.getByRole("button", { name: "컬렉션 이름 바꾸기", exact: true }).click();
const confirmation = (page: Page) => renameDialog(page).getByRole("group", { name: /이 컬렉션을 삭제할까요\?/ });
const deleteButton = (page: Page) => renameDialog(page).getByRole("button", { name: "컬렉션 삭제", exact: true });
const confirmButton = (page: Page) => confirmation(page).getByRole("button", { name: "삭제하기", exact: true });
// The status region stays mounted around a fixed-position toast, so the region itself has no box to be visible.
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text }).locator(".toast");
const visibleButton = (page: Page, name: RegExp) => page.getByRole("button", { name }).filter({ visible: true });
const analyze = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;

test("소유자는 이름 바꾸기 창 안에서 확인한 뒤 컬렉션을 삭제하고, 상품은 남은 채 전체 보기로 돌아가며 새로고침해도 없다", async ({ page, context }) => {
  const desk = await library().createCollection({ name: "책상" });
  const room = await library().createCollection({ name: "방" });
  await saved("책상 조명", [desk]);
  await saved("겸용 의자", [desk, room]);
  await saved("거실 러그");
  // A purchased member: the wish chip counts 2, but the delete drops 3 memberships and the question says so.
  const drawer = await saved("책상 서랍", [desk]);
  await library().changeProduct({ productId: drawer.id, revision: drawer.revision, change: { type: "purchase" } });
  await signIn(context);
  await page.goto("/");

  await visibleButton(page, /^책상 2$/).click();
  await expect(heading(page)).toHaveText("책상");
  await expect(cards(page)).toHaveCount(2);
  await openRename(page);
  await deleteButton(page).click();
  await expect(confirmation(page)).toHaveText(/담긴 상품 3개는 지워지지 않고 이 컬렉션에서만 빠져요\./);
  await expect(confirmation(page).getByRole("button", { name: "취소", exact: true })).toBeFocused();
  expect(await analyze(page)).toEqual([]);
  await expectNeutral(confirmButton(page), ["background-color", "color"]);
  await expectNeutral(confirmation(page), ["border-top-color"]);

  await page.keyboard.press("Escape");
  await expect(confirmation(page)).toHaveCount(0);
  await expect(renameDialog(page)).toBeVisible();
  await expect(deleteButton(page)).toBeFocused();
  await expectNeutral(deleteButton(page), ["color"]);
  expect(await stored(desk)).toEqual({ collections: 1, memberships: 3 });

  await page.keyboard.press("Enter");
  await expect(confirmation(page).getByRole("button", { name: "취소", exact: true })).toBeFocused();
  await confirmButton(page).focus();
  await page.keyboard.press("Enter");

  await expect(renameDialog(page)).toHaveCount(0);
  await expect(toast(page, "컬렉션을 삭제했어요")).toBeVisible();
  await expect(heading(page)).toHaveText("나의 위시리스트");
  await expect(cards(page)).toHaveCount(3);
  await expect(visibleButton(page, /^책상 \d+$/)).toHaveCount(0);
  await expect(visibleButton(page, /^방 1$/)).toBeVisible();
  expect(await stored(desk)).toEqual({ collections: 0, memberships: 0 });
  const { rows } = await fixture().admin.query<{ revision: number }>(
    "select revision from moti.products where owner_id = $1", [fixture().owner.id],
  );
  expect(rows.map(({ revision }) => revision).sort()).toEqual([1, 1, 1, 2]);

  await page.reload();
  await expect(cards(page)).toHaveCount(3);
  await expect(visibleButton(page, /^책상 \d+$/)).toHaveCount(0);
  await expect(visibleButton(page, /^방 1$/)).toBeVisible();
});

test("다른 곳에서 이름이 바뀐 컬렉션을 삭제하면 창에서 충돌을 알리고 남겨 두며, 바뀐 컬렉션을 본 뒤에는 삭제한다", async ({ page, context }) => {
  const desk = await library().createCollection({ name: "책상" });
  await saved("책상 조명", [desk]);
  await signIn(context);
  await page.goto("/");

  await visibleButton(page, /^책상 1$/).click();
  await openRename(page);
  await deleteButton(page).click();
  await library().renameCollection({ collectionId: desk.id, revision: 1, name: "작업 공간" });
  await confirmButton(page).click();

  const alert = renameDialog(page).getByRole("alert");
  await expect(alert).toHaveText("다른 곳에서 먼저 바뀌었어요. 최신 내용을 불러왔어요. 확인 후 다시 삭제해 주세요.");
  await expect(confirmation(page)).toHaveCount(0);
  await expect(heading(page)).toHaveText("작업 공간");
  expect(await stored(desk)).toEqual({ collections: 1, memberships: 1 });
  expect(await alert.evaluate((element) => getComputedStyle(element).color)).toBe("rgb(162, 57, 32)");

  await deleteButton(page).click();
  await confirmButton(page).click();
  await expect(renameDialog(page)).toHaveCount(0);
  await expect(toast(page, "컬렉션을 삭제했어요")).toBeVisible();
  await expect(heading(page)).toHaveText("나의 위시리스트");
  await expect(cards(page)).toHaveCount(1);
  expect(await stored(desk)).toEqual({ collections: 0, memberships: 0 });
});

test("다른 곳에서 이미 지운 컬렉션을 삭제하면 창을 닫고 찾을 수 없다고 알린 뒤 전체 보기로 돌아간다", async ({ page, context }) => {
  const desk = await library().createCollection({ name: "책상" });
  await saved("책상 조명", [desk]);
  await saved("거실 러그");
  await signIn(context);
  await page.goto("/");

  await visibleButton(page, /^책상 1$/).click();
  await openRename(page);
  await deleteButton(page).click();
  await library().deleteCollection({ collectionId: desk.id, revision: 1 });
  await confirmButton(page).click();

  await expect(renameDialog(page)).toHaveCount(0);
  await expect(toast(page, "컬렉션을 찾을 수 없어요. 목록을 새로 불러왔어요.")).toBeVisible();
  await expect(heading(page)).toHaveText("나의 위시리스트");
  await expect(cards(page)).toHaveCount(2);
  await expect(visibleButton(page, /^책상 \d+$/)).toHaveCount(0);
});
