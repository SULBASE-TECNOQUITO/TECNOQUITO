-- Informes de visita (borrador/enviado) y plantillas editables por el admin.
create table report_templates (
  id text primary key,
  kind text not null check (kind in ('corrective', 'preventive')),
  title text not null,
  body_md text not null,
  checklist_json text not null default '[]',
  updated_at text not null,
  updated_by text references "user" (id)
);

create table visit_reports (
  ticket_id text primary key references tickets (id) on delete cascade,
  template_id text not null references report_templates (id),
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
  created_at text not null,
  updated_at text not null
);

insert into report_templates (id, kind, title, body_md, checklist_json, updated_at) values
(
  'tpl-corrective',
  'corrective',
  'Informe de servicio correctivo',
  '{{logo}}

# Informe de servicio correctivo

**TecnoQuito — Soporte técnico de impresión**

Fecha: {{date}}

Número de ticket: {{ticket}}

## Identificación del servicio

Cliente: {{company}}

Sede: {{location}}

Dirección: {{address}}

Equipo: {{equipment}}

Número de serie: {{serial}}

Técnico responsable: {{technician}}

## Descripción del problema

{{symptom}}

## Trabajos realizados

{{tasks}}

## Contadores

Blanco y negro (B/N): {{counter_bn}}

Color: {{counter_color}}

## Partes e insumos

{{parts}}

## Notas técnicas

{{notes}}

## Conformidad del cliente

El cliente confirma que el servicio se ejecutó conforme a lo descrito en el presente informe.

Firmante: {{signer}}

Cargo: {{signer_title}}

---

Documento generado por TecnoQuito. Estilo formal de informe técnico.',
  '["Diagnóstico del fallo reportado","Reemplazo o ajuste del componente afectado","Limpieza de rodillos y trayectoria de papel","Prueba de impresión exitosa","Verificación de contadores"]',
  datetime('now')
),
(
  'tpl-preventive',
  'preventive',
  'Informe de mantenimiento preventivo',
  '{{logo}}

# Informe de mantenimiento preventivo

**TecnoQuito — Soporte técnico de impresión**

Fecha: {{date}}

Número de ticket: {{ticket}}

## Identificación del servicio

Cliente: {{company}}

Sede: {{location}}

Dirección: {{address}}

Equipo: {{equipment}}

Número de serie: {{serial}}

Técnico responsable: {{technician}}

## Alcance del mantenimiento

{{symptom}}

## Actividades ejecutadas

{{tasks}}

## Contadores

Blanco y negro (B/N): {{counter_bn}}

Color: {{counter_color}}

## Insumos y kits

{{parts}}

## Observaciones técnicas

{{notes}}

## Conformidad del cliente

El cliente confirma la ejecución del mantenimiento preventivo programado.

Firmante: {{signer}}

Cargo: {{signer_title}}

---

Documento generado por TecnoQuito. Estilo formal de informe técnico.',
  '["Inspección general del equipo","Limpieza de unidades y rodillos","Revisión de niveles y desgaste","Actualización de contadores","Prueba de impresión de control"]',
  datetime('now')
);
