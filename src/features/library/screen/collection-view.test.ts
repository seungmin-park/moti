import { describe, expect, it } from "vitest";
import { collectionDeleteQuestion, membersOf } from "./collection-view";

const product = (collectionIds: string[], status: "wish" | "purchased" = "wish") => ({ collectionIds, purchase: { status } });

describe("컬렉션 삭제 확인 문구", () => {
  it("Given 상품이 담긴 컬렉션 When 삭제를 물으면 Then 빠지는 상품 수와 상품은 남는다는 것을 말한다", () => {
    expect(collectionDeleteQuestion(3)).toBe("이 컬렉션을 삭제할까요? 담긴 상품 3개는 지워지지 않고 이 컬렉션에서만 빠져요.");
  });

  it("Given 빈 컬렉션 When 삭제를 물으면 Then 담긴 상품이 없다고 말한다", () => {
    expect(collectionDeleteQuestion(0)).toBe("이 컬렉션을 삭제할까요? 담긴 상품은 없어요.");
  });
});

describe("컬렉션에 담긴 상품 수", () => {
  it("Given 위시와 구매완료 상품 When 셈하면 Then 보기와 관계없이 삭제로 소속이 빠질 상품을 모두 센다", () => {
    const products = [product(["desk"]), product(["desk", "room"], "purchased"), product(["room"]), product([])];
    expect(membersOf(products, "desk")).toBe(2);
    expect(membersOf(products, "none")).toBe(0);
  });
});
