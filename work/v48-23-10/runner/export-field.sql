-- Read-only field-sample export for Lab-Sync. Never select person names, DOB or sex.
-- v48.23.10: adds event_id so lab-status rows can name the app event.
-- Bind :jobs as a text array of 7-digit job numbers, e.g. ARRAY['0019185','0019145'].
select
  t.payload->>'mediaId'                         as media_id,
  t.id                                          as train_id,
  t.event_id                                    as event_id,
  t.payload->>'sampleNo'                        as sample_no,
  left(t.payload->>'startUtc', 10)              as shift_date,
  t.payload->>'startUtc'                        as start_utc,
  t.payload->>'endUtc'                          as end_utc,
  t.payload->>'startFlow'                       as start_flow,
  t.payload->>'endFlow'                         as end_flow,
  t.payload->>'pump'                            as pump,
  t.payload->>'head'                            as head,
  t.payload->>'pouch'                           as pouch,
  t.payload->>'contam'                          as contam,
  (
    select string_agg(elem->>'code', '+')
    from jsonb_array_elements(coalesce(t.payload->'analyses', '[]'::jsonb)) elem
  )                                             as analyses,
  t.payload->>'location'                        as location,
  t.payload->>'locCode'                         as loc_code,
  t.payload->'person'->>'occupation'            as occupation,
  t.payload->'person'->>'hours'                 as hours,
  t.payload->'person'->>'daysOn'                as days_on,
  t.payload->'person'->>'daysOff'               as days_off,
  t.payload->>'status'                          as status,
  t.payload->>'mode'                            as mode,
  t.payload->>'seg'                             as seg,
  e.payload->>'code'                            as event_code,
  t.payload->>'kind'                            as train_kind,
  t.payload->>'rejectReason'                    as reject_reason,
  e.payload->>'podioItemId'                     as event_podio_item_id,
  left(e.payload->>'date', 10)                  as event_date
from envss_trains t
join envss_events e on e.id = t.event_id
where left(e.payload->>'code', 7) = any(:jobs)
order by e.payload->>'code', shift_date, media_id;
