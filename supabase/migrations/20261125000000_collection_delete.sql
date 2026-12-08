-- The owner deletes a collection. Its products stay; only their memberships in it go, through the product_collections
-- foreign key's on delete cascade. The products' revisions stay too: a membership leaving with its collection is not
-- an owner change to the product, so a screen that saw a product can still change it with the revision it saw.

-- Locks only the collection row, the lock rename_collection takes and the last one restore_library takes, so a delete
-- waits behind either or they wait behind it, with no cycle. A delete is never a no-op, so an old revision is always a
-- conflict: the owner deletes the collection the screen showed or sees the renamed one first.
create function moti.delete_collection(p_owner uuid, p_collection_id uuid, p_revision integer) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_collection moti.collections;
begin
  if p_revision is null or p_revision < 1 then
    raise exception using errcode = 'M0002', message = 'invalid revision';
  end if;
  select * into v_collection from moti.collections c where c.id = p_collection_id and c.owner_id = p_owner for update;
  if v_collection.id is null then
    raise exception using errcode = 'M0003', message = 'collection missing';
  end if;
  perform moti.require_revision(v_collection.revision, p_revision);
  delete from moti.collections c where c.id = v_collection.id;
  return jsonb_build_object('id', v_collection.id);
end
$$;

revoke all on function moti.delete_collection(uuid, uuid, integer) from public;
grant execute on function moti.delete_collection(uuid, uuid, integer) to moti_rpc;

create function public.moti_delete_collection(p_collection_id uuid, p_revision integer) returns jsonb
language sql security definer set search_path = '' as $$
  select moti.delete_collection(moti.require_owner(), p_collection_id, p_revision)
$$;

grant usage, create on schema public to moti_rpc;
alter function public.moti_delete_collection(uuid, integer) owner to moti_rpc;
revoke create on schema public from moti_rpc;

revoke all on function public.moti_delete_collection(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.moti_delete_collection(uuid, integer) to authenticated;
