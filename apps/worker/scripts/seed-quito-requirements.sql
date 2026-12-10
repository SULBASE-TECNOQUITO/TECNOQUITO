-- 5 clientes distintos en Quito con requerimientos abiertos (bandeja Dashboard).

INSERT OR IGNORE INTO companies (id, name, ruc, company_type, created_at) VALUES
  ('quito-co-clinica', 'Clínica Metropolitana', '1792145836001', 'juridica', '2026-05-01T10:00:00.000Z'),
  ('quito-co-banco', 'Banco ProCredit', '1791256345001', 'juridica', '2026-05-01T10:00:00.000Z'),
  ('quito-co-constructora', 'Constructora Hidalgo e Hidalgo', '1790012345001', 'juridica', '2026-05-01T10:00:00.000Z'),
  ('quito-co-hotel', 'Hotel Quito', '1790456789001', 'juridica', '2026-05-01T10:00:00.000Z'),
  ('quito-co-uce', 'Universidad Central del Ecuador', '1760001560001', 'juridica', '2026-05-01T10:00:00.000Z');

INSERT OR IGNORE INTO locations (
  id, company_id, label, address, province_id, canton_id, notes, phone, latitude, longitude, created_at
) VALUES
  (
    'quito-loc-clinica', 'quito-co-clinica', 'Sede Carcelén',
    'Av. Galo Plaza Lasso y de la Prensa, Carcelén, Quito',
    'pichincha', 'quito', 'Ingreso por emergencia, pedir a recepción',
    '022555010', -0.1235, -78.4872, '2026-05-01T10:05:00.000Z'
  ),
  (
    'quito-loc-banco', 'quito-co-banco', 'Agencia Amazonas',
    'Av. Amazonas N36-111 y Naciones Unidas, Quito',
    'pichincha', 'quito', 'Reportarse con seguridad del edificio',
    '023333220', -0.1765, -78.4851, '2026-05-01T10:05:00.000Z'
  ),
  (
    'quito-loc-constructora', 'quito-co-constructora', 'Oficina La Floresta',
    'Av. 12 de Octubre N24-528 y Cordero, La Floresta, Quito',
    'pichincha', 'quito', 'Piso 8, oficina de proyectos',
    '022444880', -0.2108, -78.4916, '2026-05-01T10:05:00.000Z'
  ),
  (
    'quito-loc-hotel', 'quito-co-hotel', 'Sucursal Quitumbe',
    'Av. Mariscal Sucre y Morán Valverde, Quitumbe, Quito',
    'pichincha', 'quito', 'Pasar por recepción y pedir a mantenimiento',
    '022966900', -0.2389, -78.5214, '2026-05-01T10:05:00.000Z'
  ),
  (
    'quito-loc-uce', 'quito-co-uce', 'Campus Cumbayá',
    'Av. Interoceánica km 12.5, Cumbayá, Quito',
    'pichincha', 'quito', 'Edificio principal, planta baja',
    '022522032', -0.3142, -78.4486, '2026-05-01T10:05:00.000Z'
  );

INSERT OR IGNORE INTO equipment (
  id, company_id, model_id, serial, status, contract_preventive, created_at, location_id
) VALUES
  ('quito-eq-clinica', 'quito-co-clinica', 'im-c3000', 'Quito-CM-3000-01', 'attention', 1, '2026-05-01T10:10:00.000Z', 'quito-loc-clinica'),
  ('quito-eq-banco', 'quito-co-banco', 'mp-c2004', 'Quito-BP-2004-01', 'down', 1, '2026-05-01T10:10:00.000Z', 'quito-loc-banco'),
  ('quito-eq-constructora', 'quito-co-constructora', 'mp-c6503', 'Quito-HH-6503-01', 'attention', 0, '2026-05-01T10:10:00.000Z', 'quito-loc-constructora'),
  ('quito-eq-hotel', 'quito-co-hotel', 'mp-c407', 'Quito-HQ-407-01', 'operational', 1, '2026-05-01T10:10:00.000Z', 'quito-loc-hotel'),
  ('quito-eq-uce', 'quito-co-uce', 'mp-c306', 'Quito-UCE-306-01', 'down', 0, '2026-05-01T10:10:00.000Z', 'quito-loc-uce');

INSERT OR REPLACE INTO tickets (
  id, number, type, company_id, location_id, equipment_id,
  visit_status, supply_status, notes, urgency, parts_bringing_json,
  request_photos_json, created_by, created_at, updated_at
) VALUES
  (
    'quito-tk-1', 'TQ-QUITO-01', 'corrective',
    'quito-co-clinica', 'quito-loc-clinica', 'quito-eq-clinica',
    'requested', NULL,
    'Buenas, la multifunción de admisión no imprime en color desde esta mañana. Urgente para historias clínicas.',
    'urgent', '[]', '[]', '14ac4892-849f-45bb-9e7c-d0e9748f0913',
    '2026-12-08T04:10:00.000Z', '2026-12-08T04:10:00.000Z'
  ),
  (
    'quito-tk-2', 'TQ-QUITO-02', 'corrective',
    'quito-co-banco', 'quito-loc-banco', 'quito-eq-banco',
    'requested', NULL,
    'Atasco constante en bandeja 2. El cajero no puede entregar comprobantes.',
    'urgent', '[]', '[]', '14ac4892-849f-45bb-9e7c-d0e9748f0913',
    '2026-12-08T03:40:00.000Z', '2026-12-08T03:40:00.000Z'
  ),
  (
    'quito-tk-3', 'TQ-QUITO-03', 'supplies',
    'quito-co-constructora', 'quito-loc-constructora', 'quito-eq-constructora',
    NULL, 'requested',
    'Necesitamos toner negro y cyan para la MP C6503 de planos. Queda para 1 día.',
    'normal', '[]', '[]', '14ac4892-849f-45bb-9e7c-d0e9748f0913',
    '2026-12-08T02:55:00.000Z', '2026-12-08T02:55:00.000Z'
  ),
  (
    'quito-tk-4', 'TQ-QUITO-04', 'preventive',
    'quito-co-hotel', 'quito-loc-hotel', 'quito-eq-hotel',
    'requested', NULL,
    'Solicito mantenimiento preventivo de la impresora de recepción antes del fin de semana.',
    'normal', '[]', '[]', '14ac4892-849f-45bb-9e7c-d0e9748f0913',
    '2026-12-08T01:20:00.000Z', '2026-12-08T01:20:00.000Z'
  ),
  (
    'quito-tk-5', 'TQ-QUITO-05', 'corrective',
    'quito-co-uce', 'quito-loc-uce', 'quito-eq-uce',
    'requested', NULL,
    'La copiadora de Ingeniería muestra código SC545 y no enciende el scanner.',
    'normal', '[]', '[]', '14ac4892-849f-45bb-9e7c-d0e9748f0913',
    '2026-12-07T22:05:00.000Z', '2026-12-07T22:05:00.000Z'
  );

INSERT OR IGNORE INTO ticket_events (id, ticket_id, status, at, actor_id, note) VALUES
  ('quito-ev-1', 'quito-tk-1', 'requested', '2026-12-08T04:10:00.000Z', '14ac4892-849f-45bb-9e7c-d0e9748f0913', NULL),
  ('quito-ev-2', 'quito-tk-2', 'requested', '2026-12-08T03:40:00.000Z', '14ac4892-849f-45bb-9e7c-d0e9748f0913', NULL),
  ('quito-ev-3', 'quito-tk-3', 'requested', '2026-12-08T02:55:00.000Z', '14ac4892-849f-45bb-9e7c-d0e9748f0913', NULL),
  ('quito-ev-4', 'quito-tk-4', 'requested', '2026-12-08T01:20:00.000Z', '14ac4892-849f-45bb-9e7c-d0e9748f0913', NULL),
  ('quito-ev-5', 'quito-tk-5', 'requested', '2026-12-07T22:05:00.000Z', '14ac4892-849f-45bb-9e7c-d0e9748f0913', NULL);
