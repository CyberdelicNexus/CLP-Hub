-- =============================================================================
-- CLP Hub · Migration 0035 · Courier tracking on a headset assignment (D-154)
-- Columns: device_assignments.shipment_tracking, return_tracking
--
-- The headsets now travel by courier with a return label instead of being
-- handed over at a home visit. These are the two references staff type in.
-- Asset data, not research data. A courier's tracking page can show where a
-- parcel went, so the values are never copied into an audit snapshot.
-- =============================================================================

alter table device_assignments
  add column if not exists shipment_tracking text,
  add column if not exists return_tracking text;

alter table device_assignments drop constraint if exists device_assignments_tracking_length;
alter table device_assignments add constraint device_assignments_tracking_length
  check (
    (shipment_tracking is null or char_length(shipment_tracking) <= 64)
    and (return_tracking is null or char_length(return_tracking) <= 64)
  );
