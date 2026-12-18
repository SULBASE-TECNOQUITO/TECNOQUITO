-- Una asignación puede ser renta ('rent') o compra ('sale'). Las existentes eran rentas.
alter table printer_rentals add column kind text not null default 'rent' check (kind in ('rent', 'sale'));

-- Una compra no tiene vencimiento, ni se renueva ni se devuelve desde el sistema.
create trigger printer_rental_sale_without_end before insert on printer_rentals
when new.kind = 'sale' and new.ends_on is not null
begin
  select raise(abort, 'printer_sale_without_end');
end;

create trigger printer_rental_sale_no_events before insert on printer_rental_events
when exists (select 1 from printer_rentals where id = new.rental_id and kind = 'sale')
begin
  select raise(abort, 'printer_sale_no_events');
end;
