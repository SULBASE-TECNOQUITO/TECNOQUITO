-- Demo local: técnico ficticio + ticket TQ-1797411359532 completado (sin fotos ni firmas reales).
INSERT OR IGNORE INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role, active, location_consent_at)
VALUES (
  'demo-tech-local',
  'Técnico Demo Local',
  'tecnico.demo@local.test',
  1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  'technician',
  1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);

INSERT OR IGNORE INTO technicians (user_id, specialty, active, face_photo_key, canton_ids_json)
VALUES ('demo-tech-local', 'Ricoh', 1, '', '[]');

UPDATE tickets
SET technician_id = 'demo-tech-local',
    visit_status = 'completed',
    scheduled_at = coalesce(scheduled_at, '2026-12-16T09:00:00.000Z'),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = '0df8c141-4826-4580-82a7-2ca7ea60fccf';

INSERT INTO ticket_events (id, ticket_id, status, at, actor_id, note)
SELECT lower(hex(randomblob(16))), '0df8c141-4826-4580-82a7-2ca7ea60fccf', s.status, s.at,
  'demo-tech-local', s.note
FROM (
  SELECT 'scheduled' AS status, '2026-12-16T09:05:00.000Z' AS at, 'Programación demo' AS note
  UNION ALL SELECT 'en_route', '2026-12-16T09:30:00.000Z', 'En camino (demo)'
  UNION ALL SELECT 'on_site', '2026-12-16T09:55:00.000Z', 'Llegada a sede'
  UNION ALL SELECT 'completed', '2026-12-16T10:45:00.000Z', 'Servicio finalizado (demo local, sin fotos/firmas)'
) AS s
WHERE NOT EXISTS (
  SELECT 1 FROM ticket_events WHERE ticket_id = '0df8c141-4826-4580-82a7-2ca7ea60fccf' AND status = 'completed'
);

INSERT INTO visit_reports (
  ticket_id, template_id, symptom, tasks_json, technical_notes, parts,
  counter_bn, counter_color, minutes, photos_json, signature_key,
  signer_name, signer_title, status, rendered_md,
  checklist_json, toner_levels_json, toner_type, worn_parts, observations, result,
  payment_method, payment_other, tech_signature_key,
  arrived_at, left_at, created_at, updated_at
) VALUES (
  '0df8c141-4826-4580-82a7-2ca7ea60fccf',
  'word-corrective-1',
  'algo esta mal',
  '["Inspección visual","Limpieza de ADF","Rodillos de bandejas"]',
  'Ajuste de bandeja y limpieza general. Equipo operativo al cierre.',
  'Rodillo alimentación (revisión)',
  125430,
  45210,
  50,
  '[]',
  NULL,
  '',
  '',
  'submitted',
  'Informe demo local — campos completados sin fotos ni firmas.',
  '{"Inspección visual":true,"Limpieza de ADF":true,"Tóner residual":true,"Vidrio de exposición":true,"Unidades de imagen (K, C, M, Y)":false,"Lubricación manga del fusor":false,"Rodillos de bandejas":true,"Unidad de transferencia":false,"Sensor ID":true}',
  '{"BK":"Alto","C":"Alto","M":"Medio","Y":"Bajo"}',
  'Originales',
  'Rodillo de alimentación con desgaste leve',
  'Cliente confirma funcionamiento correcto tras prueba de impresión.',
  'Equipo operativo',
  'No Pago',
  '',
  NULL,
  '2026-12-16T09:55:00.000Z',
  '2026-12-16T10:45:00.000Z',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
)
ON CONFLICT(ticket_id) DO UPDATE SET
  symptom = excluded.symptom,
  tasks_json = excluded.tasks_json,
  technical_notes = excluded.technical_notes,
  parts = excluded.parts,
  counter_bn = excluded.counter_bn,
  counter_color = excluded.counter_color,
  minutes = excluded.minutes,
  checklist_json = excluded.checklist_json,
  toner_levels_json = excluded.toner_levels_json,
  toner_type = excluded.toner_type,
  worn_parts = excluded.worn_parts,
  observations = excluded.observations,
  result = excluded.result,
  payment_method = excluded.payment_method,
  status = 'submitted',
  arrived_at = excluded.arrived_at,
  left_at = excluded.left_at,
  updated_at = excluded.updated_at;