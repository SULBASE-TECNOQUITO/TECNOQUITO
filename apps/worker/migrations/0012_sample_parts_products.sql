-- Insumos de ejemplo (asegura categoría tambores y usa toners). Sin impresoras.
insert or ignore into catalog_categories (id, name, protected, created_at) values
  ('tambores', 'Tambores', 0, datetime('now'));

insert or ignore into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, stock_qty, in_stock, description, created_at, updated_at, image_key
) values
(
  'part-kit-fusor-rm2-6308',
  'RM2-6308',
  'Kit Fusor RM2-6308',
  'toners',
  'hp',
  null,
  null,
  null,
  85.0,
  145.0,
  12,
  1,
  'Kit de fusor compatible para servicio correctivo.',
  datetime('now'),
  datetime('now'),
  null
),
(
  'part-toner-bk-demo',
  'TQ-TONER-BK',
  'Tóner negro de servicio',
  'toners',
  'ricoh',
  null,
  null,
  null,
  28.0,
  49.0,
  40,
  1,
  'Tóner de respaldo para visitas técnicas.',
  datetime('now'),
  datetime('now'),
  null
),
(
  'part-toner-color-demo',
  'TQ-TONER-C',
  'Tóner color de servicio',
  'toners',
  'ricoh',
  null,
  null,
  null,
  32.0,
  59.0,
  24,
  1,
  'Tóner color para prueba y reposición.',
  datetime('now'),
  datetime('now'),
  null
),
(
  'part-rodillo-arrastre',
  'TQ-ROL-01',
  'Rodillo de arrastre',
  'tambores',
  'hp',
  null,
  null,
  null,
  12.0,
  25.0,
  30,
  1,
  'Rodillo de alimentación / arrastre.',
  datetime('now'),
  datetime('now'),
  null
),
(
  'part-drum-unit',
  'TQ-DRUM-01',
  'Unidad de tambor',
  'tambores',
  'canon',
  null,
  null,
  null,
  55.0,
  98.0,
  8,
  1,
  'Tambor de imagen para mantenimiento.',
  datetime('now'),
  datetime('now'),
  null
),
(
  'part-kit-mantenimiento',
  'TQ-KIT-MNT',
  'Kit de mantenimiento',
  'toners',
  'ricoh',
  null,
  null,
  null,
  40.0,
  75.0,
  15,
  1,
  'Kit preventivo (rodillos, filtros y limpieza).',
  datetime('now'),
  datetime('now'),
  null
);

update report_templates
set
  file_key = case id
    when 'word-corrective-1' then 'templates/word-corrective-1/plantilla-informe-demo.docx'
    when 'word-preventive-1' then 'templates/word-preventive-1/plantilla-informe-demo.docx'
    else file_key
  end,
  file_name = 'plantilla-informe-demo.docx',
  extracted_text =
      'Informe de servicio técnico — TecnoQuito' || char(10) ||
      'Documento de prueba (plantilla editable).' || char(10) ||
      'Cliente: _______________________________' || char(10) ||
      'Sede / dirección: _______________________' || char(10) ||
      'Ticket: _____________  Fecha: ___________' || char(10) ||
      'Equipo: ________________  N/S: ___________' || char(10) ||
      'Técnico: _______________________________' || char(10) ||
      'Problema / alcance' || char(10) ||
      'Trabajos realizados' || char(10) ||
      'Contadores' || char(10) ||
      'B/N: _____________  Color: _____________' || char(10) ||
      'Partes / insumos' || char(10) ||
      'Notas técnicas' || char(10) ||
      'Conformidad del cliente' || char(10) ||
      'Firmante: _____________  Cargo: _________' || char(10) ||
      'Sin citas ni referencias bibliográficas.',
  updated_at = datetime('now')
where id in ('word-corrective-1', 'word-preventive-1');
