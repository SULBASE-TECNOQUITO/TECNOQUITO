-- Las compras no se renuevan, pero sí pueden devolverse a bodega (mismo evento return).
drop trigger printer_rental_sale_no_events;

create trigger printer_rental_sale_no_renew before insert on printer_rental_events
when new.action = 'renew' and exists (
  select 1 from printer_rentals where id = new.rental_id and kind = 'sale'
)
begin
  select raise(abort, 'printer_sale_no_renew');
end;