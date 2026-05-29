-- ============================================================
-- MIGRACIÓN V2 — Valery's American Boutique
-- Ejecutar sobre la BD existente: tienda_de_ropa
-- CAMBIOS:
--   1. Nueva tabla producto_tallas (multi-talla por producto)
--   2. Reducir limite de devolución a 3 días (ya aplicado en server.js)
-- ============================================================

-- ── 1. Crear tabla producto_tallas ──────────────────────────
CREATE TABLE IF NOT EXISTS producto_tallas (
    id_talla      SERIAL PRIMARY KEY,
    id_producto   INT NOT NULL REFERENCES productos(id_producto) ON DELETE CASCADE,
    talla         VARCHAR(10) NOT NULL,
    stock_talla   INT NOT NULL DEFAULT 0,
    UNIQUE(id_producto, talla)
);

-- ── 2. Migrar la talla existente de cada producto ───────────
--    (pobla la nueva tabla con los datos actuales de productos.talla y stock_actual)
INSERT INTO producto_tallas (id_producto, talla, stock_talla)
SELECT id_producto,
       COALESCE(NULLIF(TRIM(talla), ''), 'Único'),
       stock_actual
FROM productos
ON CONFLICT (id_producto, talla) DO NOTHING;

-- ── 3. Verificación ─────────────────────────────────────────
SELECT
    p.sku,
    p.nombre_producto,
    p.stock_actual AS stock_general,
    pt.talla,
    pt.stock_talla
FROM producto_tallas pt
JOIN productos p ON p.id_producto = pt.id_producto
ORDER BY p.id_producto, pt.talla
LIMIT 20;

-- ── NOTAS ────────────────────────────────────────────────────
-- Para agregar una segunda talla a un producto existente:
--   INSERT INTO producto_tallas (id_producto, talla, stock_talla)
--   VALUES (<id_producto>, 'XL', <cantidad>);
--
-- Para consultar todas las tallas de un producto:
--   SELECT talla, stock_talla FROM producto_tallas WHERE id_producto = <id>;
--
-- El campo productos.talla queda como referencia legacy;
-- la fuente de verdad para tallas múltiples es producto_tallas.
-- ─────────────────────────────────────────────────────────────

-- ============================================================
-- MIGRACIÓN V2.2 — Bitácora central de auditoría (RNF-04)
-- ============================================================

CREATE TABLE IF NOT EXISTS bitacora_auditoria (
    id_bitacora  SERIAL PRIMARY KEY,
    id_empleado  INT REFERENCES empleados(id_empleado),
    id_rol       INT,
    accion       VARCHAR(50)  NOT NULL,   -- INICIO_SESION, ALTA_USUARIO, VENTA, DEVOLUCION, etc.
    entidad      VARCHAR(50),             -- empleados, productos, ventas, etc.
    id_entidad   INT,                     -- id del registro afectado
    detalle      TEXT,                    -- descripción legible (incluye valor previo/nuevo)
    fecha_hora   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bitacora_fecha   ON bitacora_auditoria (fecha_hora);
CREATE INDEX IF NOT EXISTS idx_bitacora_accion  ON bitacora_auditoria (accion);
CREATE INDEX IF NOT EXISTS idx_bitacora_empleado ON bitacora_auditoria (id_empleado);

-- Verificación
SELECT 'Tabla bitacora_auditoria creada correctamente' AS resultado;
