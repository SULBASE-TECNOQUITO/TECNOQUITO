-- Garantiza a nivel SQL que no existan dos fichas con el mismo RUC/Cédula (ignorando guiones y espacios).
create unique index if not exists companies_ruc_normalized_uidx
  on companies (replace(replace(ruc, '-', ''), ' ', ''))
  where ruc is not null and trim(ruc) != '';
