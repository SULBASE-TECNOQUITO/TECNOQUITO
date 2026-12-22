-- El alta guarda solo dígitos; el índice y la búsqueda deben ignorar puntos y otros separadores.
drop index if exists companies_ruc_normalized_uidx;

create unique index if not exists companies_ruc_normalized_uidx
  on companies (
    replace(replace(replace(replace(replace(ruc, '-', ''), ' ', ''), '.', ''), '_', ''), '/', '')
  )
  where ruc is not null and trim(ruc) != '';
