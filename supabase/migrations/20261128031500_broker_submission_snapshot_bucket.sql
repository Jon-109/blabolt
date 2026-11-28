begin;

insert into storage.buckets (id, name, public, file_size_limit)
values ('broker-submission-snapshots', 'broker-submission-snapshots', false, 104857600)
on conflict (id) do nothing;

commit;
