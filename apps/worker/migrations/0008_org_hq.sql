-- Sede central TecnoQuito (punto de partida / oficina en el mapa de ruta).
create table org_hq (
  id text primary key check (id = 'default'),
  label text not null,
  address text not null,
  latitude real not null,
  longitude real not null,
  updated_at text not null
);

insert into org_hq (id, label, address, latitude, longitude, updated_at)
values (
  'default',
  'TECNOQUITO Copiadoras Impresoras RICOH',
  'Av. de la Prensa, 170104 Quito, Ecuador',
  -0.133758,
  -78.494144,
  '2026-03-07T00:00:00.000Z'
);
