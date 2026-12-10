-- Firma del técnico en perfil; pago en informe; ficha Word única (solo lectura admin).
alter table "user" add column signature_key text;

alter table visit_reports add column payment_method text not null default '';
alter table visit_reports add column payment_other text not null default '';
alter table visit_reports add column tech_signature_key text;

-- Una sola ficha activa; el resto queda inactiva (no editable desde admin).
update report_templates set selected = 0;
update report_templates
set
  name = 'Informe Técnico de Servicio',
  prompt = '',
  selected = 1,
  file_name = 'informe-tecnico-servicio.docx',
  file_key = 'templates/service-sheet/informe-tecnico-servicio.docx',
  extracted_text = 'INFORME TÉCNICO DE SERVICIO — TecnoQuito

1. Datos de la visita (cliente, sede, equipo, N/S, ticket, fecha, llegada, salida)
2. Contadores B/N y Color
3. Falla reportada
4. Checklist de mantenimiento + niveles de tóner BK/C/M/Y + tipo
5. Trabajo / repuestos usados
6. Repuestos próximos a cambio
7. Observaciones
8. Resultado
9. Forma de pago
10. Evidencia fotográfica
11. Firma técnico responsable
12. Firma quien recibe',
  updated_at = datetime('now')
where id = 'word-corrective-1';
