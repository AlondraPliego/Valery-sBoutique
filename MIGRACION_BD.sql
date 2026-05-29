-- ============================================================
-- SCRIPT DE MIGRACIÓN — Valery's American Boutique
-- Ejecutar en orden sobre la BD existente: tienda_de_ropa
-- ============================================================

-- ── 1. RF-05 CP-02: Agregar campo 'estado' a proveedores ──
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS estado VARCHAR(20) DEFAULT 'Activo';
-- Marcar todos los existentes como Activos
UPDATE proveedores SET estado = 'Activo' WHERE estado IS NULL;

-- ── 2. RF-08 CP-02: Agregar campo 'estado' a categorias ──
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS estado VARCHAR(20) DEFAULT 'Activa';
-- Marcar todos los existentes como Activas
UPDATE categorias SET estado = 'Activa' WHERE estado IS NULL;

-- ── 3. RF-07 CP-01/02: Agregar campo 'estado' a productos ──
ALTER TABLE productos ADD COLUMN IF NOT EXISTS estado VARCHAR(20) DEFAULT 'Activo';
-- Marcar todos los existentes como Activos
UPDATE productos SET estado = 'Activo' WHERE estado IS NULL;

-- ── 4. RD-02 CP-03: Agregar CHECK para stock_minimo >= 0 ──
ALTER TABLE productos DROP CONSTRAINT IF EXISTS chk_stock_minimo_positivo;
ALTER TABLE productos ADD CONSTRAINT chk_stock_minimo_positivo CHECK (stock_minimo >= 0);

-- ── 5. RD-01 CP-02: Agregar CHECK precio_venta >= precio_costo ──
ALTER TABLE productos DROP CONSTRAINT IF EXISTS chk_precio_venta_mayor_costo;
ALTER TABLE productos ADD CONSTRAINT chk_precio_venta_mayor_costo CHECK (precio_venta >= precio_costo);

-- ── 6. RF-08 CP-02: Índice único en nombre_categoria (case-insensitive) ──
DROP INDEX IF EXISTS idx_categorias_nombre_lower;
CREATE UNIQUE INDEX idx_categorias_nombre_lower ON categorias (LOWER(nombre_categoria));

-- ── Verificación final ──
SELECT 'proveedores.estado' AS campo, COUNT(*) AS registros FROM proveedores WHERE estado IS NOT NULL
UNION ALL
SELECT 'categorias.estado', COUNT(*) FROM categorias WHERE estado IS NOT NULL
UNION ALL
SELECT 'productos.estado', COUNT(*) FROM productos WHERE estado IS NOT NULL;
