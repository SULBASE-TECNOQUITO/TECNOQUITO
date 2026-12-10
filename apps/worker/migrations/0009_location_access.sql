-- Contacto e instrucciones de acceso por sede (pantalla Has Llegado del técnico).
alter table locations add column access_contact text;

-- Demo: rellenar sedes sin notas de acceso para que el técnico vea datos reales.
update locations
set
  access_contact = coalesce(nullif(trim(access_contact), ''), 'Sarah Chen'),
  notes = coalesce(
    nullif(trim(notes), ''),
    'Entrar por recepción principal.' || char(10) ||
    'Preguntar por Sarah Chen (recepcionista avisada).' || char(10) ||
    'Usar ascensor de servicio al piso indicado (requiere tarjeta — el contacto la proporciona).'
  )
where notes is null or trim(notes) = '';
