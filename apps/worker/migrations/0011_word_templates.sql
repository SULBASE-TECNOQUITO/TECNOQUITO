-- Sustituye plantillas Markdown por ranuras Word (3 correctivo + 3 preventivo) con prompt editable.
drop table if exists visit_reports;
drop table if exists report_templates;

create table report_templates (
  id text primary key,
  kind text not null check (kind in ('corrective', 'preventive')),
  slot integer not null check (slot between 1 and 3),
  name text not null,
  file_key text,
  file_name text,
  extracted_text text not null default '',
  prompt text not null,
  selected integer not null default 0 check (selected in (0, 1)),
  updated_at text not null,
  updated_by text references "user" (id),
  unique (kind, slot)
);

create table visit_reports (
  ticket_id text primary key references tickets (id) on delete cascade,
  template_id text references report_templates (id),
  symptom text not null default '',
  tasks_json text not null default '[]',
  technical_notes text not null default '',
  parts text not null default '',
  counter_bn integer,
  counter_color integer,
  minutes integer,
  photos_json text not null default '[]',
  signature_key text,
  signer_name text not null default '',
  signer_title text not null default '',
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  rendered_md text not null default '',
  output_docx_key text,
  created_at text not null,
  updated_at text not null
);

insert into report_templates (id, kind, slot, name, prompt, selected, updated_at) values
(
  'word-corrective-1',
  'corrective',
  1,
  'Correctivo 1',
  'Eres un asistente técnico de TecnoQuito. Usa el documento Word de plantilla (texto extraído abajo) y la información de la visita para completar un informe de servicio correctivo formal en español. Respeta la estructura del Word. No inventes citas ni referencias bibliográficas. Devuelve: 1) lista de trabajos realizados, 2) notas técnicas, 3) texto completo del informe listo para el cliente.',
  1,
  datetime('now')
),
(
  'word-corrective-2',
  'corrective',
  2,
  'Correctivo 2',
  'Completa el informe correctivo con los datos de la visita siguiendo la plantilla Word. Español formal, sin citas ni referencias. Incluye problema, trabajos, contadores, partes y conformidad.',
  0,
  datetime('now')
),
(
  'word-corrective-3',
  'corrective',
  3,
  'Correctivo 3',
  'Genera el informe correctivo a partir de la plantilla Word y los datos operativos. Mantén tono profesional TecnoQuito. Sin referencias APA.',
  0,
  datetime('now')
),
(
  'word-preventive-1',
  'preventive',
  1,
  'Preventivo 1',
  'Eres un asistente técnico de TecnoQuito. Usa el documento Word de plantilla y los datos de la visita para completar un informe de mantenimiento preventivo formal en español. Respeta la estructura del Word. Sin citas ni referencias. Devuelve trabajos, observaciones y el informe completo.',
  1,
  datetime('now')
),
(
  'word-preventive-2',
  'preventive',
  2,
  'Preventivo 2',
  'Completa el informe preventivo con la plantilla Word y los datos de la visita. Español formal, sin bibliografía.',
  0,
  datetime('now')
),
(
  'word-preventive-3',
  'preventive',
  3,
  'Preventivo 3',
  'Genera el informe preventivo siguiendo el Word cargado y la información del ticket. Sin citas ni referencias.',
  0,
  datetime('now')
);
