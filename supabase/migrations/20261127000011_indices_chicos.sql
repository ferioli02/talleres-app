-- Filtrar el padrón por categoría o tipo de cuota sin recorrer toda la tabla.
create index chicos_categoria_id on chicos (categoria_id);
create index chicos_tipo_cuota_id on chicos (tipo_cuota_id);
