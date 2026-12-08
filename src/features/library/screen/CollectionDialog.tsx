"use client";

import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { Trash2 } from "lucide-react";
import { Dialog } from "../../wishlist/Dialog";
import { FieldError, fieldProps } from "./AddLinkDialog";
import { collectionDeleteQuestion } from "./collection-view";
import type { FormError, ScreenEvent } from "./screen-state";

// 컬렉션 삭제 asks inside the dialog first. The focus starts on 취소; 취소 or Escape closes only the question and
// gives the focus back to 컬렉션 삭제. Only 삭제하기 sends the delete.
function DeleteCollection({ id, members, deleting, blocked, send }: {
  id: string;
  members: number;
  deleting: "asking" | "sending" | null;
  blocked: boolean;
  send: (event: ScreenEvent) => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  const confirming = deleting !== null;
  useEffect(() => {
    if (confirming) {
      asked.current = true;
      return;
    }
    if (asked.current) opener.current?.focus();
    asked.current = false;
  }, [confirming]);
  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || deleting === "sending") return;
    event.preventDefault();
    send({ type: "collection.deleteCancel" });
  };
  const messageId = `${id}-delete-message`;
  return (
    <div className="delete-collection">
      {confirming ? (
        <div className="share-confirm delete-confirm" role="group" aria-labelledby={messageId} onKeyDown={cancelOnEscape}>
          <p id={messageId}>{collectionDeleteQuestion(members)}</p>
          <div className="share-key-actions">
            <button className="button secondary" type="button" autoFocus disabled={deleting === "sending"}
              onClick={() => send({ type: "collection.deleteCancel" })}>
              취소
            </button>
            <button className="button primary" type="button" disabled={blocked || deleting === "sending"}
              onClick={() => send({ type: "collection.delete" })}>
              {deleting === "sending" ? "삭제하는 중…" : "삭제하기"}
            </button>
          </div>
        </div>
      ) : (
        <button ref={opener} className="text-button delete-button" type="button" disabled={blocked}
          onClick={() => send({ type: "collection.deleteAsk" })}>
          <Trash2 size={15} aria-hidden="true" />
          컬렉션 삭제
        </button>
      )}
    </div>
  );
}

export function CollectionDialog({
  renaming,
  members,
  name,
  saving,
  deleting,
  refreshing,
  writing,
  error,
  send,
}: {
  renaming: boolean;
  // Products in the collection being renamed, wish and purchased: the delete question names how many drop out.
  members: number;
  name: string;
  saving: boolean;
  deleting: "asking" | "sending" | null;
  refreshing: boolean;
  // A product write in flight: a delete waits for it, so its answer cannot bring the collection back.
  writing: boolean;
  error: FormError | null;
  send: (event: ScreenEvent) => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const sending = saving || deleting === "sending";
  return (
    <Dialog title={renaming ? "컬렉션 이름 바꾸기" : "새로운 컬렉션"} onClose={() => send({ type: "dialog.close" })}>
      <p className="dialog-intro">함께 두고 싶은 물건들에 이름을 붙여주세요.</p>
      <form
        noValidate
        aria-busy={sending}
        onSubmit={(event) => {
          event.preventDefault();
          send({ type: "collection.submit" });
        }}
      >
        <label className="field">
          <span>컬렉션 이름</span>
          <input
            autoFocus
            placeholder="예: 오래 머물고 싶은 방"
            value={name}
            readOnly={sending}
            onChange={(event) => send({ type: "collection.edit", name: event.target.value })}
            {...fieldProps(error, "collection", errorId)}
          />
        </label>
        <FieldError id={errorId} error={error} field="collection" />
        <FieldError id={`${id}-form-error`} error={error} field={null} />
        <button className="button primary full" type="submit" disabled={sending || refreshing}>
          {renaming ? (saving ? "저장하는 중…" : "이름 저장") : saving ? "만드는 중…" : "만들기"}
        </button>
      </form>
      {renaming && <DeleteCollection id={id} members={members} deleting={deleting} blocked={sending || refreshing || writing} send={send} />}
    </Dialog>
  );
}
