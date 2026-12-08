// Deleting a collection drops every membership, wish and purchased alike, so the count ignores the current view.
export function membersOf(products: readonly { collectionIds: readonly string[] }[], collectionId: string): number {
  return products.filter((product) => product.collectionIds.includes(collectionId)).length;
}

export function collectionDeleteQuestion(members: number): string {
  return members === 0
    ? "이 컬렉션을 삭제할까요? 담긴 상품은 없어요."
    : `이 컬렉션을 삭제할까요? 담긴 상품 ${members}개는 지워지지 않고 이 컬렉션에서만 빠져요.`;
}
