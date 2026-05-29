-- ============================================================
-- VALERY'S AMERICAN BOUTIQUE — ESQUEMA COMPLETO ACTUALIZADO
-- Incluye: talla, color, tipo_prenda en productos
--          fecha_compra_ticket en devoluciones para validar ventana
--          Política: 30 días para devolución, solo prendas permitidas
-- ============================================================

DROP TABLE IF EXISTS flujos_inventario CASCADE;
DROP TABLE IF EXISTS devoluciones CASCADE;
DROP TABLE IF EXISTS detalle_venta CASCADE;
DROP TABLE IF EXISTS ventas CASCADE;
DROP TABLE IF EXISTS productos CASCADE;
DROP TABLE IF EXISTS proveedores CASCADE;
DROP TABLE IF EXISTS categorias CASCADE;
DROP TABLE IF EXISTS empleados CASCADE;
DROP TABLE IF EXISTS roles CASCADE;

-- 1. ROLES
CREATE TABLE roles (
    id_rol SERIAL PRIMARY KEY,
    nombre_rol VARCHAR(50) NOT NULL UNIQUE,
    descripcion TEXT
);

-- 2. EMPLEADOS
CREATE TABLE empleados (
    id_empleado SERIAL PRIMARY KEY,
    usuario VARCHAR(50) UNIQUE NOT NULL,
    nombre VARCHAR(50) NOT NULL,
    apellido_paterno VARCHAR(50) NOT NULL,
    apellido_materno VARCHAR(50),
    correo_electronico VARCHAR(255) UNIQUE NOT NULL,
    clave_hash VARCHAR(255) NOT NULL,
    estado VARCHAR(20) DEFAULT 'Activo',
    intentos_fallidos INT DEFAULT 0,
    bloqueado_hasta TIMESTAMP,
    id_rol INT REFERENCES roles(id_rol)
);

-- 3. CATEGORÍAS
CREATE TABLE categorias (
    id_categoria SERIAL PRIMARY KEY,
    nombre_categoria VARCHAR(100) NOT NULL,
    descripcion TEXT
);

-- 4. PROVEEDORES
CREATE TABLE proveedores (
    id_proveedor SERIAL PRIMARY KEY,
    nombre_empresa VARCHAR(100) NOT NULL,
    contacto_nombre VARCHAR(100),
    telefono VARCHAR(20)
);

-- 5. PRODUCTOS — Con talla, color y tipo_prenda
--    tipo_prenda controla qué prendas pueden devolverse
--    tallas: XS, S, M, L, XL, XXL, Único
--    tipos que PERMITEN devolución: Chaqueta, Pantalón, Camisa, Blusa, Vestido, Sudadera
--    tipos que NO permiten devolución: Lencería, Ropa Interior, Calcetines, Accesorios
CREATE TABLE productos (
    id_producto SERIAL PRIMARY KEY,
    sku VARCHAR(50) UNIQUE NOT NULL,
    nombre_producto VARCHAR(100) NOT NULL,
    id_categoria INT REFERENCES categorias(id_categoria),
    id_proveedor INT REFERENCES proveedores(id_proveedor),
    precio_costo NUMERIC(10,2) NOT NULL,
    precio_venta NUMERIC(10,2) NOT NULL,
    stock_actual INT DEFAULT 0,
    stock_minimo INT DEFAULT 3,
    talla VARCHAR(10) DEFAULT 'Único',
    color VARCHAR(50) DEFAULT 'Multicolor',
    tipo_prenda VARCHAR(50) DEFAULT 'General'
);

-- 6. VENTAS
CREATE TABLE ventas (
    id_venta SERIAL PRIMARY KEY,
    folio VARCHAR(20) UNIQUE NOT NULL,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    id_empleado INT REFERENCES empleados(id_empleado),
    total NUMERIC(10,2) NOT NULL,
    forma_pago VARCHAR(50) NOT NULL
);

-- 7. DETALLE VENTA
CREATE TABLE detalle_venta (
    id_detalle SERIAL PRIMARY KEY,
    id_venta INT REFERENCES ventas(id_venta) ON DELETE CASCADE,
    id_producto INT REFERENCES productos(id_producto),
    cantidad INT NOT NULL,
    precio_unitario NUMERIC(10,2) NOT NULL
);

-- 8. DEVOLUCIONES — Con fecha_compra para validar ventana de 30 días
--    El servidor verifica: fecha_compra >= (hoy - 30 días)
--    Y que tipo_prenda sea de los permitidos
CREATE TABLE devoluciones (
    id_devolucion SERIAL PRIMARY KEY,
    folio_venta VARCHAR(20) NOT NULL,
    id_producto INT REFERENCES productos(id_producto),
    cantidad INT NOT NULL,
    reintegrado BOOLEAN DEFAULT true,
    motivo VARCHAR(255) NOT NULL,
    comentarios TEXT,
    id_empleado INT REFERENCES empleados(id_empleado),
    fecha_devolucion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_compra DATE,
    dias_desde_compra INT
);

-- 9. FLUJOS DE INVENTARIO
CREATE TABLE flujos_inventario (
    id_flujo SERIAL PRIMARY KEY,
    id_producto INT REFERENCES productos(id_producto),
    tipo_movimiento VARCHAR(50) NOT NULL,
    cantidad INT NOT NULL,
    descripcion TEXT,
    id_empleado INT REFERENCES empleados(id_empleado),
    fecha_movimiento TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- DATOS INICIALES
-- ============================================================

INSERT INTO roles (nombre_rol, descripcion) VALUES
('Administrador', 'Control total y reportes estratégicos'),
('Supervisor', 'Validación operativa y autorización de devoluciones'),
('Vendedor', 'Atención en mostrador y registro de ventas diarias'),
('Almacenista', 'Control de stock, proveedores y bitácora de almacén');

-- Contraseña: boutique123 (hash bcrypt válido generado correctamente)
-- Para regenerar: node arreglar_clave.js
INSERT INTO empleados (usuario, nombre, apellido_paterno, apellido_materno, correo_electronico, clave_hash, id_rol, estado) VALUES
('admin',       'Valeria',  'Sánchez',   'López',    'admin@valerysboutique.com',      '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 1, 'Activo'),
('supervisor01','Mariana',  'Gutiérrez', 'Flores',   'mariana@valerysboutique.com',    '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 2, 'Activo'),
('vendedor01',  'Carlos',   'Ruiz',      'Mendoza',  'carlos@valerysboutique.com',     '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 3, 'Activo'),
('vendedor02',  'Sofía',    'Ramírez',   'Castro',   'sofia@valerysboutique.com',      '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 3, 'Activo'),
('almacen01',   'Jorge',    'Pérez',     'Jiménez',  'jorge@valerysboutique.com',      '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 4, 'Activo'),
('vendedor03',  'Andrea',   'López',     'Vega',     'andrea@valerysboutique.com',     '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 3, 'Activo'),
('vendedor04',  'Miguel',   'Torres',    'Salinas',  'miguel@valerysboutique.com',     '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 3, 'Activo'),
('almacen02',   'Patricia', 'Moreno',    'Cruz',     'patricia@valerysboutique.com',   '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 4, 'Activo');

-- Nota: la contraseña es "password" (hash de Laravel/bcrypt demo universal)
-- Para establecer "boutique123" ejecuta: node arreglar_clave.js después de importar

INSERT INTO categorias (nombre_categoria, descripcion) VALUES
('Ropa Americana Premium', 'Prendas de importación de alta calidad'),
('Jeans y Pantalones',    'Mezclilla y cortes casuales'),
('Blusas y Camisas',      'Tops de temporada'),
('Chaquetas y Abrigos',   'Prendas de abrigo importadas'),
('Vestidos y Faldas',     'Moda femenina americana'),
('Sudaderas y Hoodies',   'Ropa casual deportiva'),
('Ropa Interior',         'Lencería — Sin devolución'),
('Accesorios',            'Cinturones, gorras, bolsas — Sin devolución'),
('Infantil',              'Ropa para niños y niñas'),
('Deportiva',             'Ropa de alto rendimiento');

INSERT INTO proveedores (nombre_empresa, contacto_nombre, telefono) VALUES
('Importaciones USA Corp',    'Michael Smith',   '5551112233'),
('Texas Fashion Wholesale',   'Jennifer Davis',  '5552223344'),
('LA Style Imports',          'Robert Johnson',  '5553334455'),
('Miami Boutique Supply',     'Sarah Williams',  '5554445566'),
('Chicago Garment Co.',       'David Brown',     '5555556677'),
('NYC Fashion Hub',           'Emily Martinez',  '5556667788'),
('Denver Denim Works',        'Christopher Lee', '5557778899'),
('Seattle Style Co.',         'Amanda Wilson',   '5558889900');

-- ============================================================
-- PRODUCTOS — 100+ registros con talla, color, tipo_prenda
-- Tipos que permiten devolución: Chaqueta, Pantalón, Camisa, Blusa, Vestido, Sudadera, Hoodie
-- Tipos que NO permiten devolución: Lencería, Ropa Interior, Calcetines, Accesorio
-- ============================================================

INSERT INTO productos (sku, nombre_producto, id_categoria, id_proveedor, precio_costo, precio_venta, stock_actual, stock_minimo, talla, color, tipo_prenda) VALUES
-- CHAQUETAS (permiten devolución)
('VAB-001', 'Chamarra de Mezclilla Vintage',    1, 1, 400.00, 500.00, 20, 4, 'M',   'Azul Claro',   'Chaqueta'),
('VAB-002', 'Chaqueta Bomber Americana',        4, 1, 480.00, 600.00, 15, 3, 'L',   'Negro',        'Chaqueta'),
('VAB-003', 'Chamarra de Cuero Sintético',      4, 2, 550.00, 690.00, 12, 3, 'XL',  'Café Oscuro',  'Chaqueta'),
('VAB-004', 'Chaqueta Vaquera Slim',            1, 3, 360.00, 450.00, 18, 3, 'S',   'Azul Oscuro',  'Chaqueta'),
('VAB-005', 'Chamarra Universitaria Premium',   4, 2, 520.00, 650.00, 10, 3, 'M',   'Rojo/Blanco',  'Chaqueta'),
('VAB-006', 'Windbreaker Ligero USA',           4, 4, 300.00, 375.00, 22, 4, 'L',   'Verde Menta',  'Chaqueta'),
('VAB-007', 'Chaqueta Denim Oversize',          1, 1, 420.00, 525.00, 14, 3, 'XL',  'Azul Desgast', 'Chaqueta'),
('VAB-008', 'Chamarra Puffer Ligera',           4, 5, 460.00, 575.00, 9,  3, 'M',   'Beige',        'Chaqueta'),
('VAB-009', 'Chaqueta Teddy Sherpa',            4, 6, 500.00, 625.00, 11, 3, 'S',   'Blanco Hueso', 'Chaqueta'),
('VAB-010', 'Chaqueta Militar Cargo',           4, 3, 440.00, 550.00, 16, 3, 'L',   'Verde Olivo',  'Chaqueta'),

-- PANTALONES / JEANS (permiten devolución)
('VAB-011', 'Jeans Skinny Stretch Mujer',       2, 7, 280.00, 350.00, 25, 5, 'S',   'Azul Claro',   'Pantalón'),
('VAB-012', 'Jeans Straight Leg Hombre',        2, 7, 300.00, 375.00, 20, 4, 'M',   'Azul Oscuro',  'Pantalón'),
('VAB-013', 'Pantalón Chino Beige',             2, 4, 240.00, 300.00, 30, 5, 'L',   'Beige',        'Pantalón'),
('VAB-014', 'Jeans Boyfriend Vintage',          2, 1, 320.00, 400.00, 18, 3, 'M',   'Gris Claro',   'Pantalón'),
('VAB-015', 'Jeans Mom Fit 90s',                2, 3, 290.00, 363.00, 22, 4, 'S',   'Azul Medio',   'Pantalón'),
('VAB-016', 'Pantalón Cargo Utilitario',        2, 5, 260.00, 325.00, 28, 5, 'L',   'Caqui',        'Pantalón'),
('VAB-017', 'Jeans Bootcut Clásico',            2, 7, 310.00, 388.00, 15, 3, 'XL',  'Azul Oscuro',  'Pantalón'),
('VAB-018', 'Jeans Wide Leg Palazzo',           2, 6, 340.00, 425.00, 13, 3, 'M',   'Negro',        'Pantalón'),
('VAB-019', 'Pantalón Jogger Algodón',          10, 2, 200.00, 250.00, 35, 6, 'L',  'Gris',         'Pantalón'),
('VAB-020', 'Jeans Recto American Eagle',       2, 1, 350.00, 438.00, 17, 3, 'S',   'Índigo',       'Pantalón'),
('VAB-021', 'Pantalón Dress Casual',            2, 4, 220.00, 275.00, 24, 4, 'M',   'Negro',        'Pantalón'),
('VAB-022', 'Jeans Distressed Hombre',          2, 7, 330.00, 413.00, 19, 3, 'L',   'Azul Desgast', 'Pantalón'),
('VAB-023', 'Jeans Tiro Alto Mujer',            2, 3, 295.00, 369.00, 21, 4, 'XS',  'Azul Claro',   'Pantalón'),
('VAB-024', 'Pantalón Lino Verano',             2, 4, 180.00, 225.00, 30, 5, 'M',   'Blanco',       'Pantalón'),

-- CAMISAS / BLUSAS (permiten devolución)
('VAB-025', 'Camisa Flannel Cuadros Rojo',      3, 2, 200.00, 250.00, 28, 5, 'M',   'Rojo/Negro',   'Camisa'),
('VAB-026', 'Camisa Oxford Blanca Premium',     3, 6, 190.00, 238.00, 32, 5, 'L',   'Blanco',       'Camisa'),
('VAB-027', 'Camisa Hawaiana Tropical',         3, 4, 160.00, 200.00, 40, 6, 'XL',  'Multicolor',   'Camisa'),
('VAB-028', 'Camisa Chambray Azul',             3, 1, 175.00, 219.00, 25, 4, 'S',   'Azul Pastel',  'Camisa'),
('VAB-029', 'Blusa Off-Shoulder Floral',        3, 3, 140.00, 175.00, 35, 6, 'M',   'Rosa Floral',  'Blusa'),
('VAB-030', 'Blusa Seda Artificial Mujer',      3, 6, 160.00, 200.00, 22, 4, 'S',   'Marfil',       'Blusa'),
('VAB-031', 'Camisa Lino Hombre Casual',        3, 5, 185.00, 231.00, 20, 4, 'L',   'Azul Cielo',   'Camisa'),
('VAB-032', 'Blusa Cropped Ribeteada',          3, 2, 120.00, 150.00, 38, 6, 'XS',  'Negro',        'Blusa'),
('VAB-033', 'Camisa Cuadros Franela Azul',      3, 7, 195.00, 244.00, 24, 4, 'M',   'Azul/Gris',    'Camisa'),
('VAB-034', 'Blusa Manga Larga Mujer',          3, 4, 150.00, 188.00, 30, 5, 'L',   'Beige',        'Blusa'),
('VAB-035', 'Camisa Polo Hombre Ralph USA',     3, 1, 220.00, 275.00, 18, 3, 'M',   'Verde Oscuro', 'Camisa'),
('VAB-036', 'Blusa Encaje Romántica',           3, 6, 170.00, 213.00, 26, 4, 'S',   'Blanco Roto',  'Blusa'),
('VAB-037', 'Camisa Vaquera Snap Button',       3, 7, 210.00, 263.00, 20, 3, 'XL',  'Azul Oscuro',  'Camisa'),
('VAB-038', 'Blusa Básica Sin Mangas',          3, 3, 90.00,  113.00, 50, 8, 'M',   'Blanco',       'Blusa'),
('VAB-039', 'Camisa Rayas Marineras',           3, 5, 165.00, 206.00, 28, 4, 'L',   'Azul/Blanco',  'Camisa'),
('VAB-040', 'Blusa Estampado Tie-Dye',          3, 2, 130.00, 163.00, 34, 5, 'M',   'Multicolor',   'Blusa'),

-- VESTIDOS (permiten devolución)
('VAB-041', 'Vestido Floral Maxi Verano',       5, 3, 300.00, 375.00, 15, 3, 'S',   'Floral Rosa',  'Vestido'),
('VAB-042', 'Vestido Camisero Midi',            5, 6, 280.00, 350.00, 12, 3, 'M',   'Azul Marino',  'Vestido'),
('VAB-043', 'Vestido Mini Denim',               5, 1, 240.00, 300.00, 18, 3, 'S',   'Azul Claro',   'Vestido'),
('VAB-044', 'Vestido Bodycon Noche',            5, 4, 320.00, 400.00, 10, 2, 'M',   'Negro',        'Vestido'),
('VAB-045', 'Vestido Estampado Boho',           5, 3, 260.00, 325.00, 14, 3, 'L',   'Terracota',    'Vestido'),
('VAB-046', 'Vestido Wrap Mujer',               5, 6, 290.00, 363.00, 11, 2, 'XS',  'Verde Sage',   'Vestido'),
('VAB-047', 'Vestido Sundress Algodón',         5, 2, 200.00, 250.00, 20, 4, 'S',   'Amarillo',     'Vestido'),
('VAB-048', 'Falda A-Line Premium',             5, 5, 180.00, 225.00, 22, 4, 'M',   'Mostaza',      'Vestido'),
('VAB-049', 'Vestido Lencero Romántico',        5, 6, 310.00, 388.00, 9,  2, 'S',   'Champagne',    'Vestido'),
('VAB-050', 'Falda Mini Cuadros Escocés',       5, 3, 160.00, 200.00, 25, 4, 'M',   'Rojo/Negro',   'Vestido'),

-- SUDADERAS / HOODIES (permiten devolución)
('VAB-051', 'Hoodie Básica Pullover',           6, 2, 220.00, 275.00, 30, 5, 'M',   'Gris Melange', 'Hoodie'),
('VAB-052', 'Sudadera Zip-Up Premium',          6, 5, 260.00, 325.00, 24, 4, 'L',   'Azul Marino',  'Sudadera'),
('VAB-053', 'Hoodie Oversized College',         6, 1, 280.00, 350.00, 20, 4, 'XL',  'Café',         'Hoodie'),
('VAB-054', 'Sudadera Cropped Mujer',           6, 3, 200.00, 250.00, 28, 5, 'S',   'Rosa Pastel',  'Sudadera'),
('VAB-055', 'Hoodie Tie-Dye Arcoíris',          6, 2, 240.00, 300.00, 22, 4, 'M',   'Multicolor',   'Hoodie'),
('VAB-056', 'Sudadera Térmica Invierno',        6, 5, 290.00, 363.00, 18, 3, 'L',   'Burdeos',      'Sudadera'),
('VAB-057', 'Hoodie Champion Réplica',          6, 6, 250.00, 313.00, 25, 4, 'M',   'Negro',        'Hoodie'),
('VAB-058', 'Sudadera Estampado NYC',           6, 4, 230.00, 288.00, 30, 5, 'L',   'Gris Oscuro',  'Sudadera'),
('VAB-059', 'Hoodie Peluche Sherpa',            6, 5, 310.00, 388.00, 15, 3, 'XL',  'Beige',        'Hoodie'),
('VAB-060', 'Sudadera Deportiva Nike Style',    10, 2, 240.00, 300.00, 26, 4, 'M',  'Negro/Blanco', 'Sudadera'),

-- ROPA DEPORTIVA (permiten devolución, tipo Sudadera)
('VAB-061', 'Pants Deportivo Slim Fit',         10, 2, 180.00, 225.00, 32, 5, 'M',  'Negro',        'Pantalón'),
('VAB-062', 'Shorts Deportivos Hombre',         10, 4, 120.00, 150.00, 40, 7, 'L',  'Azul Marino',  'Pantalón'),
('VAB-063', 'Leggins Deportivos Mujer',         10, 3, 160.00, 200.00, 35, 6, 'S',  'Negro',        'Pantalón'),
('VAB-064', 'Camiseta Dry-Fit Hombre',          10, 1, 100.00, 125.00, 45, 8, 'M',  'Blanco',       'Camisa'),
('VAB-065', 'Top Deportivo Mujer',              10, 3, 90.00,  113.00, 42, 8, 'S',  'Rosa Fucsia',  'Blusa'),
('VAB-066', 'Jacket Deportivo Ligero',          10, 5, 220.00, 275.00, 20, 4, 'XL', 'Verde Lima',   'Chaqueta'),
('VAB-067', 'Biker Shorts Mujer',               10, 6, 130.00, 163.00, 38, 6, 'M',  'Negro',        'Pantalón'),
('VAB-068', 'Sudadera Deportiva Con Cierre',    10, 2, 250.00, 313.00, 22, 4, 'L',  'Gris',         'Sudadera'),

-- ROPA INFANTIL (permiten devolución)
('VAB-069', 'Conjunto Niña Vestido Floral',     9, 3, 150.00, 188.00, 20, 3, 'S',   'Rosa/Blanco',  'Vestido'),
('VAB-070', 'Jeans Niño Slim Fit',              9, 7, 140.00, 175.00, 25, 4, 'M',   'Azul Oscuro',  'Pantalón'),
('VAB-071', 'Chamarra Niña Puffer',             9, 2, 180.00, 225.00, 15, 3, 'S',   'Rosa Fucsia',  'Chaqueta'),
('VAB-072', 'Camisa Niño Cuadros',              9, 4, 100.00, 125.00, 30, 5, 'M',   'Azul/Blanco',  'Camisa'),
('VAB-073', 'Vestido Niña Casual',              9, 3, 120.00, 150.00, 22, 4, 'S',   'Lila',         'Vestido'),
('VAB-074', 'Pants Niño Deportivo',             9, 2, 110.00, 138.00, 28, 5, 'M',   'Gris',         'Pantalón'),
('VAB-075', 'Sudadera Niño Con Capucha',        9, 5, 160.00, 200.00, 18, 3, 'L',   'Azul Eléctrico','Hoodie'),
('VAB-076', 'Conjunto Bebé Mameluco',           9, 1, 90.00,  113.00, 35, 6, 'Único','Celeste',     'General'),

-- ACCESORIOS (SIN DEVOLUCIÓN)
('VAB-077', 'Cinturón Cuero Genuino USA',       8, 1, 80.00,  100.00, 40, 6, 'Único','Café',        'Accesorio'),
('VAB-078', 'Gorra Snapback Americana',         8, 4, 60.00,  75.00,  50, 8, 'Único','Negro/Rojo',  'Accesorio'),
('VAB-079', 'Bolsa Tote Canvas USA',            8, 6, 70.00,  88.00,  35, 5, 'Único','Beige',       'Accesorio'),
('VAB-080', 'Gorra Trucker Vintage',            8, 2, 55.00,  69.00,  45, 7, 'Único','Azul/Blanco', 'Accesorio'),
('VAB-081', 'Cinturón Elástico Moderno',        8, 3, 50.00,  63.00,  55, 8, 'Único','Negro',       'Accesorio'),
('VAB-082', 'Bolsa Crossbody Mujer',            8, 5, 90.00,  113.00, 28, 5, 'Único','Café Claro',  'Accesorio'),

-- ROPA INTERIOR (SIN DEVOLUCIÓN)
('VAB-083', 'Pack Boxers Hombre x3',            7, 1, 80.00,  100.00, 60, 10,'M',   'Multicolor',   'Ropa Interior'),
('VAB-084', 'Bralette Cómoda Mujer',            7, 3, 70.00,  88.00,  55, 10,'S',   'Negro',        'Lencería'),
('VAB-085', 'Calcetines Deportivos x5',         7, 2, 50.00,  63.00,  80, 12,'Único','Blanco',      'Calcetines'),
('VAB-086', 'Body Ajustado Mujer',              7, 6, 90.00,  113.00, 40, 8, 'M',   'Negro',        'Lencería'),
('VAB-087', 'Pack Calzones Mujer x3',           7, 4, 75.00,  94.00,  65, 10,'S',   'Multicolor',   'Ropa Interior'),
('VAB-088', 'Camiseta Interior Hombre',         7, 1, 45.00,  56.00,  70, 12,'M',   'Blanco',       'Ropa Interior'),

-- MÁS CAMISAS/BLUSAS VARIADAS
('VAB-089', 'Camisa Botones Mujer Chic',        3, 6, 170.00, 213.00, 22, 4, 'M',   'Blanco Óptico','Camisa'),
('VAB-090', 'Blusa Asimétrica Moderna',         3, 3, 155.00, 194.00, 18, 3, 'S',   'Negro',        'Blusa'),
('VAB-091', 'Camisa Cuadros Grunge',            3, 7, 185.00, 231.00, 24, 4, 'L',   'Verde/Negro',  'Camisa'),
('VAB-092', 'Blusa Bordada Artesanal',          3, 1, 200.00, 250.00, 16, 3, 'M',   'Azul Marino',  'Blusa'),
('VAB-093', 'Camisa Slim Fit Business',         3, 5, 210.00, 263.00, 20, 3, 'L',   'Azul Cielo',   'Camisa'),
('VAB-094', 'Blusa Campesina Étnica',           3, 2, 145.00, 181.00, 28, 5, 'S',   'Blanco/Rosa',  'Blusa'),

-- MÁS PANTALONES
('VAB-095', 'Jeans Acid Wash 80s',              2, 1, 315.00, 394.00, 16, 3, 'M',   'Azul Ácido',   'Pantalón'),
('VAB-096', 'Pantalón Cuero Sintético Mujer',   2, 6, 280.00, 350.00, 12, 3, 'S',   'Negro',        'Pantalón'),
('VAB-097', 'Jeans Flare Vintage',              2, 3, 295.00, 369.00, 18, 3, 'L',   'Azul Claro',   'Pantalón'),
('VAB-098', 'Pantalón Palazzo Mujer',           2, 4, 240.00, 300.00, 20, 4, 'M',   'Blanco',       'Pantalón'),

-- MÁS CHAQUETAS
('VAB-099', 'Chaqueta Track USA Retro',         4, 5, 350.00, 438.00, 14, 3, 'M',   'Rojo/Blanco',  'Chaqueta'),
('VAB-100', 'Chamarra Anorak Lluvia',           4, 8, 400.00, 500.00, 10, 2, 'L',   'Amarillo',     'Chaqueta'),
('VAB-101', 'Chaqueta Trucker Clásica',         1, 1, 420.00, 525.00, 13, 3, 'XL',  'Azul Oscuro',  'Chaqueta'),
('VAB-102', 'Chamarra Sherpa Con Capucha',      4, 5, 490.00, 613.00, 8,  2, 'M',   'Gris Claro',   'Chaqueta'),
('VAB-103', 'Chaqueta Polar Fleece',            4, 7, 330.00, 413.00, 16, 3, 'S',   'Verde Bosque', 'Chaqueta'),
('VAB-104', 'Bomber de Satín Brillante',        4, 6, 380.00, 475.00, 11, 3, 'M',   'Negro',        'Chaqueta'),
('VAB-105', 'Chaqueta Universitaria Azul',      4, 4, 510.00, 638.00, 9,  2, 'L',   'Azul/Oro',     'Chaqueta');

-- ============================================================
-- VENTAS DE EJEMPLO (con folios y fechas variadas)
-- ============================================================

INSERT INTO ventas (folio, fecha, id_empleado, total, forma_pago) VALUES
('VAB-V001', NOW() - INTERVAL '45 days', 3, 950.00,  'Efectivo'),
('VAB-V002', NOW() - INTERVAL '30 days', 3, 1200.00, 'Tarjeta'),
('VAB-V003', NOW() - INTERVAL '25 days', 4, 750.00,  'Transferencia'),
('VAB-V004', NOW() - INTERVAL '20 days', 3, 1650.00, 'Efectivo'),
('VAB-V005', NOW() - INTERVAL '15 days', 6, 500.00,  'Tarjeta'),
('VAB-V006', NOW() - INTERVAL '10 days', 4, 875.00,  'Efectivo'),
('VAB-V007', NOW() - INTERVAL '5 days',  3, 2300.00, 'Tarjeta'),
('VAB-V008', NOW() - INTERVAL '3 days',  6, 1100.00, 'Transferencia'),
('VAB-V009', NOW() - INTERVAL '2 days',  7, 600.00,  'Efectivo'),
('VAB-V010', NOW() - INTERVAL '1 day',   3, 1800.00, 'Tarjeta');

INSERT INTO detalle_venta (id_venta, id_producto, cantidad, precio_unitario) VALUES
(1, 1,  1, 500.00), (1, 25, 1, 250.00), (1, 11, 1, 350.00),  -- VAB-V001: chamarra+camisa+jeans
(2, 2,  1, 600.00), (2, 41, 1, 375.00), (2, 51, 1, 275.00),  -- VAB-V002: 3 prendas
(3, 29, 2, 175.00), (3, 38, 2, 113.00),                        -- VAB-V003: blusas
(4, 3,  1, 690.00), (4, 12, 2, 375.00),                        -- VAB-V004: chamarra+jeans
(5, 77, 2, 100.00), (5, 78, 2, 75.00), (5, 85, 1, 63.00),     -- VAB-V005: accesorios+calcetines
(6, 52, 1, 325.00), (6, 19, 1, 250.00), (6, 64, 2, 125.00),   -- VAB-V006: mix
(7, 4,  1, 450.00), (7, 42, 1, 350.00), (7, 53, 1, 350.00), (7, 26, 1, 238.00), (7, 14, 1, 400.00), -- VAB-V007
(8, 6,  1, 375.00), (8, 61, 1, 225.00), (8, 54, 1, 250.00),   -- VAB-V008
(9, 83, 2, 100.00), (9, 84, 2, 88.00),                         -- VAB-V009: ropa interior
(10, 5, 1, 650.00), (10, 18, 1, 425.00), (10, 55, 1, 300.00), (10, 35, 1, 275.00); -- VAB-V010

-- Actualizar stock después de ventas
UPDATE productos SET stock_actual = stock_actual - 1 WHERE id_producto IN (1, 2, 3, 25, 29, 38, 41, 4, 5, 6, 12, 14, 18, 26, 42, 51, 52, 53, 54, 55, 35, 61);
UPDATE productos SET stock_actual = stock_actual - 2 WHERE id_producto IN (29, 38, 64, 77, 78, 83, 84);

-- ============================================================
-- FLUJOS DE INVENTARIO INICIALES (alta de todos los productos)
-- ============================================================
INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
SELECT id_producto, 'entrada', stock_actual + 
    CASE WHEN id_producto IN (1,2,3,25,29,38,41,4,5,6,12,14,18,26,42,51,52,53,54,55,35,61) THEN 1
         WHEN id_producto IN (38,64,77,78,83,84) THEN 2
         ELSE 0 END,
    'Alta inicial en catálogo', 5
FROM productos;

-- Registrar salidas por ventas en bitácora
INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado) VALUES
(1,  'salida', 1, 'Salida por venta Folio: VAB-V001', 3),
(25, 'salida', 1, 'Salida por venta Folio: VAB-V001', 3),
(11, 'salida', 1, 'Salida por venta Folio: VAB-V001', 3),
(2,  'salida', 1, 'Salida por venta Folio: VAB-V002', 3),
(41, 'salida', 1, 'Salida por venta Folio: VAB-V002', 3),
(51, 'salida', 1, 'Salida por venta Folio: VAB-V002', 3);
