-- A login type for the warranty council. (Kept in its own file: a new enum value cannot be used in the same transaction that adds it.)
alter type public.role_preset add value if not exists 'warranty_council';
