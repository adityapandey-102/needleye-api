-- Free stage movement for Owner / Designer / Accountant (ADR 0009).
--
-- Those three roles may now move an order from any stage to any stage --
-- backwards, and into or out of Delivered. The API decides who may (capability
-- orders:status:any); this changes only the database's own guard, which until
-- now refused <anything> -> 'delivered' except from 'ready' for everyone.
--
-- The guard stays on for every other path (other roles, scripts, manual SQL):
-- it is lifted only inside a transaction that has set
--   needleye.free_stage_move = 'on'
-- with set_config(..., true) -- transaction-local, so it ends with that
-- transaction. The API sets it only for a stage change it has already
-- authorised as free (DrizzleOrdersRepository.updateStatus).
--
-- Safe to run before or after the API that uses it is deployed: with the old
-- API nothing sets the flag, so the guard behaves exactly as before.

create or replace function public.orders_guard_stage_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.production_status = 'delivered'
     and old.production_status is distinct from 'ready'
     and old.production_status is distinct from 'delivered'
     and coalesce(current_setting('needleye.free_stage_move', true), '') <> 'on' then
    raise exception 'An order can only be delivered from Ready (it is at %)', old.production_status
      using errcode = 'check_violation', constraint = 'orders_deliver_requires_ready';
  end if;
  return new;
end;
$$;
