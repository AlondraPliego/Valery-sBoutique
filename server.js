const express = require('express');
const { Pool } = require('pg');
const path = require('path');
const cors = require('cors');
const bcrypt = require('bcrypt');

const app = express();
const PORT = process.env.PORT || 3000;

const pool = new Pool({
    user: 'postgres',
    host: 'localhost',
    database: 'tienda_de_ropa',
    password: '131095',
    port: 5432,
});

pool.on('connect', (client) => {
    client.query("SET client_encoding = 'UTF8'").catch(err => console.error('Encoding error:', err.message));
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
// FIX ACENTOS: UTF-8 solo en rutas /api/
app.use('/api', (req, res, next) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    next();
});

// ==========================================
// ROLES Y PERMISOS
// 1 = Administrador  → todo
// 2 = Cajero/Vendedor → ventas, devoluciones, ver inventario
// 3 = Almacenista    → inventario, movimientos, categorias, proveedores
// 5 = Supervisor     → ventas, devoluciones, inventario, reportes
// 6 = Vendedor       → igual que Cajero/Vendedor
// ==========================================
const ROLES = {
    ADMIN: 1,
    CAJERO: 2,
    ALMACENISTA: 3,
    SUPERVISOR: 5,
    VENDEDOR: 6
};

function requireRol(...rolesPermitidos) {
    return (req, res, next) => {
        const idRol = parseInt(req.headers['x-rol']);
        const idEmpleado = parseInt(req.headers['x-empleado']);
        if (!idRol || !idEmpleado) {
            return res.status(401).json({ error: 'No autenticado' });
        }
        if (!rolesPermitidos.includes(idRol)) {
            return res.status(403).json({ error: 'No tienes permiso para realizar esta acción' });
        }
        req.idRol = idRol;
        req.idEmpleado = idEmpleado;
        next();
    };
}

const TODOS = [ROLES.ADMIN, ROLES.CAJERO, ROLES.ALMACENISTA, ROLES.SUPERVISOR, ROLES.VENDEDOR];
const ADMIN_SUPERVISOR = [ROLES.ADMIN, ROLES.SUPERVISOR];
const ADMIN_SUPERVISOR_ALMACEN = [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ALMACENISTA];
const VENDEDORES = [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.CAJERO, ROLES.VENDEDOR];
const SOLO_ADMIN = [ROLES.ADMIN];

// ==========================================
// RNF-04: BITÁCORA CENTRAL DE AUDITORÍA
// Registra operaciones críticas: usuario, rol, fecha/hora, acción, entidad afectada
// ==========================================
async function registrarBitacora(req, accion, entidad, idEntidad, detalle) {
    try {
        await pool.query(
            `INSERT INTO bitacora_auditoria (id_empleado, id_rol, accion, entidad, id_entidad, detalle, fecha_hora)
             VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
            [req.idEmpleado || null, req.idRol || null, accion, entidad, idEntidad || null, detalle || '']
        );
    } catch (e) {
        // No interrumpir la operación principal si falla el log
        console.error('Error registrando bitácora:', e.message);
    }
}

// ==========================================
// RF-03: AUTENTICACIÓN CON LÍMITE DE INTENTOS
// ==========================================
app.post('/api/login', async (req, res) => {
    const { usuario, contrasena } = req.body;
    try {
        const userRes = await pool.query('SELECT * FROM empleados WHERE usuario = $1', [usuario]);
        if (userRes.rows.length === 0) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }
        const emp = userRes.rows[0];
        if (emp.bloqueado_hasta && new Date() < new Date(emp.bloqueado_hasta)) {
            return res.status(403).json({ error: 'Cuenta bloqueada temporalmente por exceso de intentos fallidos. Intente más tarde.' });
        }
        if (emp.estado !== 'Activo') {
            return res.status(403).json({ error: 'Usuario inactivo, contacte al administrador' });
        }
        const match = await bcrypt.compare(contrasena, emp.clave_hash);
        if (!match) {
            const intentos = emp.intentos_fallidos + 1;
            let queryUpdate = 'UPDATE empleados SET intentos_fallidos = $1 WHERE id_empleado = $2';
            let params = [intentos, emp.id_empleado];
            if (intentos >= 3) {
                const bloqueo = new Date(Date.now() + 15 * 60 * 1000);
                queryUpdate = 'UPDATE empleados SET intentos_fallidos = 0, bloqueado_hasta = $1 WHERE id_empleado = $2';
                params = [bloqueo, emp.id_empleado];
            }
            await pool.query(queryUpdate, params);
            return res.status(401).json({ error: `Contraseña incorrecta. Intentos restantes: ${3 - intentos}` });
        }
        await pool.query('UPDATE empleados SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_empleado = $1', [emp.id_empleado]);
        const rolRes = await pool.query('SELECT nombre_rol FROM roles WHERE id_rol = $1', [emp.id_rol]);
        // RNF-04: registrar inicio de sesión exitoso
        try {
            await pool.query(
                `INSERT INTO bitacora_auditoria (id_empleado, id_rol, accion, entidad, id_entidad, detalle, fecha_hora)
                 VALUES ($1, $2, 'INICIO_SESION', 'empleados', $1, $3, CURRENT_TIMESTAMP)`,
                [emp.id_empleado, emp.id_rol, `Inicio de sesión de @${emp.usuario}`]
            );
        } catch (_) {}
        res.json({
            success: true,
            usuario: {
                id_empleado: emp.id_empleado,
                usuario: emp.usuario,
                nombre_completo: `${emp.nombre} ${emp.apellido_paterno}`,
                rol: rolRes.rows[0].nombre_rol,
                id_rol: emp.id_rol
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// ==========================================
// EMPLEADOS — solo Administrador
// ==========================================
app.get('/api/empleados', requireRol(...SOLO_ADMIN), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT e.id_empleado, e.usuario, e.nombre, e.apellido_paterno, e.apellido_materno,
                   e.correo_electronico, e.estado, r.nombre_rol, e.id_rol
            FROM empleados e LEFT JOIN roles r ON e.id_rol = r.id_rol ORDER BY e.id_empleado ASC
        `);
        res.json(result.rows);
    } catch (error) { res.status(500).json({ error: 'Error al consultar personal' }); }
});

app.post('/api/empleados', requireRol(...SOLO_ADMIN), async (req, res) => {
    const { usuario, nombre, apellido_paterno, apellido_materno, correo_electronico, clave_hash, id_rol } = req.body;
    try {
        // FIX RF-01 CP-02: verificar correo duplicado con mensaje exacto
        const correoCheck = await pool.query('SELECT id_empleado FROM empleados WHERE correo_electronico = $1', [correo_electronico]);
        if (correoCheck.rows.length > 0) {
            return res.status(400).json({ error: 'El correo ya está registrado' });
        }
        const usuarioCheck = await pool.query('SELECT id_empleado FROM empleados WHERE usuario = $1', [usuario]);
        if (usuarioCheck.rows.length > 0) {
            return res.status(400).json({ error: 'El nombre de usuario ya está registrado' });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPass = await bcrypt.hash(clave_hash, salt);
        const result = await pool.query(
            `INSERT INTO empleados (usuario, nombre, apellido_paterno, apellido_materno, correo_electronico, clave_hash, id_rol, estado)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'Activo') RETURNING id_empleado, usuario`,
            [usuario, nombre, apellido_paterno, apellido_materno, correo_electronico, hashedPass, id_rol]
        );
        // FIX RNF-04: registrar en bitácora de auditoría
        await registrarBitacora(req, 'ALTA_USUARIO', 'empleados', result.rows[0].id_empleado,
            `Alta de usuario @${usuario} (${nombre} ${apellido_paterno}), rol ID ${id_rol}`);
        res.json(result.rows[0]);
    } catch (error) { res.status(500).json({ error: 'El identificador de usuario o correo ya existen' }); }
});

app.delete('/api/empleados/:id', requireRol(...SOLO_ADMIN), async (req, res) => {
    const { id } = req.params;
    try {
        await pool.query('DELETE FROM empleados WHERE id_empleado = $1', [id]);
        await registrarBitacora(req, 'BAJA_USUARIO', 'empleados', id, `Eliminación de empleado ID ${id}`);
        res.json({ success: true });
    } catch (error) { res.status(500).json({ error: 'No se puede eliminar: el empleado tiene registros asociados' }); }
});

app.put('/api/empleados/:id/password', requireRol(...SOLO_ADMIN), async (req, res) => {
    const { id } = req.params;
    const { contrasena } = req.body;
    try {
        const salt = await bcrypt.genSalt(10);
        const hashedPass = await bcrypt.hash(contrasena, salt);
        await pool.query('UPDATE empleados SET clave_hash = $1 WHERE id_empleado = $2', [hashedPass, id]);
        await registrarBitacora(req, 'CAMBIO_PASSWORD', 'empleados', id, `Restablecimiento de contraseña para empleado ID ${id}`);
        res.json({ success: true });
    } catch (error) { res.status(500).json({ error: 'Error al actualizar credencial' }); }
});

app.put('/api/empleados/:id/correo', requireRol(...SOLO_ADMIN), async (req, res) => {
    const { correo_electronico } = req.body;
    if (!correo_electronico) return res.status(400).json({ error: 'El correo es obligatorio' });
    try {
        // Verificar que el correo no esté en uso por otro empleado
        const check = await pool.query(
            'SELECT id_empleado FROM empleados WHERE correo_electronico = $1 AND id_empleado != $2',
            [correo_electronico, req.params.id]
        );
        if (check.rows.length > 0) return res.status(400).json({ error: 'Ese correo ya está registrado para otro colaborador' });
        const prevCorreo = await pool.query('SELECT correo_electronico FROM empleados WHERE id_empleado = $1', [req.params.id]);
        const correoAnterior = prevCorreo.rows[0] ? prevCorreo.rows[0].correo_electronico : '';
        await pool.query('UPDATE empleados SET correo_electronico = $1 WHERE id_empleado = $2', [correo_electronico, req.params.id]);
        await registrarBitacora(req, 'CAMBIO_CORREO', 'empleados', req.params.id, `Correo cambiado de "${correoAnterior}" a "${correo_electronico}"`);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: 'Error al actualizar correo' }); }
});
app.put('/api/empleados/:id/estado', requireRol(...SOLO_ADMIN), async (req, res) => {
    const { id } = req.params;
    const { estado } = req.body;
    try {
        await pool.query('UPDATE empleados SET estado = $1 WHERE id_empleado = $2', [estado, id]);
        await registrarBitacora(req, 'CAMBIO_ESTADO_USUARIO', 'empleados', id, `Estado del empleado ID ${id} cambiado a ${estado}`);
        res.json({ success: true });
    } catch (error) { res.status(500).json({ error: 'Error al actualizar estado' }); }
});

app.get('/api/roles', requireRol(...SOLO_ADMIN), async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM roles');
        res.json(result.rows);
    } catch (error) { res.status(500).json({ error: 'Error al cargar roles' }); }
});

// ==========================================
// PRODUCTOS — todos ven, admin/supervisor/almacenista modifican
// FIX RF-06 CP-02: validar precio_venta >= precio_costo
// FIX RF-07:       nuevo endpoint PUT para editar productos
// FIX RD-01 CP-02: rechazar precio venta < costo explícitamente
// FIX RD-02 CP-01: stock_minimo obligatorio (> 0)
// FIX RD-02 CP-03: stock_minimo no puede ser negativo
// ==========================================
app.get('/api/productos', requireRol(...TODOS), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT p.id_producto, p.sku, p.nombre_producto, p.precio_costo AS precio_compra, p.precio_venta,
                   p.stock_actual, p.stock_minimo, p.estado AS estado_producto,
                   c.nombre_categoria, pr.nombre_empresa AS nombre_proveedor,
                   p.id_categoria, p.id_proveedor, p.talla, p.color, p.tipo_prenda
            FROM productos p
            LEFT JOIN categorias c ON p.id_categoria = c.id_categoria
            LEFT JOIN proveedores pr ON p.id_proveedor = pr.id_proveedor
            ORDER BY p.id_producto DESC
        `);
        res.json(result.rows);
    } catch (error) { res.status(500).json({ error: 'Error al obtener catálogo' }); }
});

app.post('/api/productos', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    let { sku, nombre_producto, id_categoria, id_proveedor, precio_compra, precio_venta,
          stock_actual, stock_minimo, talla, color, tipo_prenda } = req.body;
    try {
        const costo = parseFloat(precio_compra);
        const stockMin = parseInt(stock_minimo);

        // FIX RD-04 CP-01: la categoría es obligatoria
        if (!id_categoria) {
            return res.status(400).json({ error: 'La categoría es un campo obligatorio' });
        }

        // FIX RF-08 CP-03 / RNF-06 CP-03: validar que la categoría exista y esté activa
        if (id_categoria) {
            const catCheck = await pool.query('SELECT estado FROM categorias WHERE id_categoria = $1', [id_categoria]);
            if (catCheck.rows.length === 0) return res.status(400).json({ error: 'La categoría seleccionada no existe en el sistema' });
            if (catCheck.rows[0].estado === 'Inactiva') return res.status(400).json({ error: 'No se puede asignar una categoría inactiva al producto' });
        }

        // FIX RF-05 CP-02: validar que el proveedor esté activo
        if (id_proveedor) {
            const provCheck = await pool.query('SELECT estado FROM proveedores WHERE id_proveedor = $1', [id_proveedor]);
            if (provCheck.rows.length === 0) return res.status(400).json({ error: 'El proveedor seleccionado no existe' });
            if (provCheck.rows[0].estado === 'Inactivo') return res.status(400).json({ error: 'No se puede registrar un producto con un proveedor inactivo' });
        }

        // FIX RD-02 CP-01: stock_minimo obligatorio
        if (!stock_minimo && stock_minimo !== 0) {
            return res.status(400).json({ error: 'El stock mínimo es obligatorio' });
        }
        // FIX RD-02 CP-03: stock_minimo no puede ser negativo
        if (stockMin < 0) {
            return res.status(400).json({ error: 'El stock mínimo no puede ser un valor negativo' });
        }

        // FIX RF-06 CP-02 / RD-01 CP-02: precio_venta debe ser >= precio_costo
        if (!precio_venta || parseFloat(precio_venta) <= 0) {
            precio_venta = costo + (costo * 0.25);
        } else if (parseFloat(precio_venta) < costo) {
            return res.status(400).json({ error: 'El precio de venta no puede ser menor al precio de costo' });
        }

        // FIX RF-11 CP-01: stock_actual debe ser >= 0
        const stockVal = parseInt(stock_actual);
        if (isNaN(stockVal) || stockVal < 0) {
            return res.status(400).json({ error: 'La cantidad inicial no puede ser negativa' });
        }

        const result = await pool.query(
            `INSERT INTO productos (sku, nombre_producto, id_categoria, id_proveedor, precio_costo, precio_venta,
              stock_actual, stock_minimo, talla, color, tipo_prenda, estado)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Activo') RETURNING *`,
            [sku, nombre_producto, id_categoria, id_proveedor, costo, precio_venta,
             stockVal, stockMin, talla || 'Único', color || 'Multicolor', tipo_prenda || 'General']
        );
        if (stockVal > 0) {
            await pool.query(
                `INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
                 VALUES ($1, 'entrada', $2, 'Alta inicial en catálogo', $3)`,
                [result.rows[0].id_producto, stockVal, req.idEmpleado]
            );
        }
        await registrarBitacora(req, 'ALTA_PRODUCTO', 'productos', result.rows[0].id_producto, `Alta de producto ${sku} - ${nombre_producto} (stock inicial: ${stockVal})`);
        res.json(result.rows[0]);
    } catch (error) { res.status(500).json({ error: 'El código SKU ingresado ya se encuentra registrado' }); }
});

// FIX RF-07: endpoint de actualización de productos
// Solo Admin puede cambiar precios y estado; Almacenista solo descripción/categoría/proveedor
app.put('/api/productos/:id', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    const { id } = req.params;
    const { nombre_producto, descripcion, id_categoria, id_proveedor,
            precio_costo, precio_venta, estado, talla, color, tipo_prenda, stock_minimo } = req.body;
    try {
        const prodRes = await pool.query('SELECT * FROM productos WHERE id_producto = $1', [id]);
        if (prodRes.rows.length === 0) return res.status(404).json({ error: 'Producto no encontrado' });
        const prod = prodRes.rows[0];

        // Almacenista solo puede editar campos básicos
        const esAlmacenista = req.idRol === ROLES.ALMACENISTA;

        const newNombre   = nombre_producto   || prod.nombre_producto;
        const newCat      = id_categoria      || prod.id_categoria;
        const newProv     = id_proveedor      || prod.id_proveedor;
        const newTalla    = talla             || prod.talla;
        const newColor    = color             || prod.color;
        const newTipo     = tipo_prenda       || prod.tipo_prenda;

        let newCosto  = prod.precio_costo;
        let newVenta  = prod.precio_venta;
        let newEstado = prod.estado;
        let newMin    = prod.stock_minimo;

        if (!esAlmacenista) {
            // Admin/Supervisor pueden cambiar precios, estado y stock mínimo
            if (precio_costo !== undefined) newCosto = parseFloat(precio_costo);
            if (precio_venta !== undefined) newVenta = parseFloat(precio_venta);
            if (estado       !== undefined) newEstado = estado;
            if (stock_minimo !== undefined) {
                const sm = parseInt(stock_minimo);
                if (sm < 0) return res.status(400).json({ error: 'El stock mínimo no puede ser negativo' });
                newMin = sm;
            }
            // Validar precio_venta >= precio_costo
            if (newVenta < newCosto) {
                return res.status(400).json({ error: 'El precio de venta no puede ser menor al precio de costo' });
            }
        }

        await pool.query(
            `UPDATE productos SET nombre_producto=$1, id_categoria=$2, id_proveedor=$3,
             precio_costo=$4, precio_venta=$5, estado=$6, talla=$7, color=$8,
             tipo_prenda=$9, stock_minimo=$10
             WHERE id_producto=$11`,
            [newNombre, newCat, newProv, newCosto, newVenta, newEstado,
             newTalla, newColor, newTipo, newMin, id]
        );

        // Registrar en bitácora de inventario
        await pool.query(
            `INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
             VALUES ($1, 'ajuste', 0, $2, $3)`,
            [id, `Actualización de datos del producto por empleado ID ${req.idEmpleado}`, req.idEmpleado]
        );

        // FIX RNF-04 / RF-07 CP-01: bitácora de auditoría con valor previo y nuevo del precio de venta
        let detalleCambio = `Actualización del producto ${prod.sku} - ${newNombre}`;
        if (!esAlmacenista && precio_venta !== undefined && parseFloat(prod.precio_venta) !== newVenta) {
            detalleCambio += ` | Precio venta: $${parseFloat(prod.precio_venta).toFixed(2)} → $${newVenta.toFixed(2)}`;
        }
        if (!esAlmacenista && estado !== undefined && prod.estado !== newEstado) {
            detalleCambio += ` | Estado: ${prod.estado} → ${newEstado}`;
        }
        await registrarBitacora(req, 'ACTUALIZA_PRODUCTO', 'productos', id, detalleCambio);

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Error al actualizar producto: ' + error.message });
    }
});

app.get('/api/tallas', requireRol(...TODOS), (req, res) => {
    res.json(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Único']);
});

app.get('/api/tipos-prenda', requireRol(...TODOS), (req, res) => {
    res.json([
        { tipo: 'Chaqueta',      permite_devolucion: true },
        { tipo: 'Pantalón',      permite_devolucion: true },
        { tipo: 'Camisa',        permite_devolucion: true },
        { tipo: 'Blusa',         permite_devolucion: true },
        { tipo: 'Vestido',       permite_devolucion: true },
        { tipo: 'Sudadera',      permite_devolucion: true },
        { tipo: 'Hoodie',        permite_devolucion: true },
        { tipo: 'General',       permite_devolucion: true },
        { tipo: 'Lencería',      permite_devolucion: false },
        { tipo: 'Ropa Interior', permite_devolucion: false },
        { tipo: 'Calcetines',    permite_devolucion: false },
        { tipo: 'Accesorio',     permite_devolucion: false },
    ]);
});

// ==========================================
// TALLAS POR PRODUCTO (tabla producto_tallas)
// ==========================================
app.get('/api/productos/:id/tallas', requireRol(...TODOS), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id_talla, talla, stock_talla FROM producto_tallas WHERE id_producto = $1 ORDER BY id_talla',
            [req.params.id]
        );
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error al obtener tallas' }); }
});

// Todas las tallas de todos los productos en una sola llamada (para la tabla de inventario)
app.get('/api/producto-tallas-all', requireRol(...TODOS), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id_producto, id_talla, talla, stock_talla FROM producto_tallas ORDER BY id_producto, id_talla'
        );
        // Agrupar por id_producto: { 1: [{talla,stock_talla},...], 2: [...] }
        const mapa = {};
        result.rows.forEach(r => {
            if (!mapa[r.id_producto]) mapa[r.id_producto] = [];
            mapa[r.id_producto].push({ id_talla: r.id_talla, talla: r.talla, stock_talla: r.stock_talla });
        });
        res.json(mapa);
    } catch (e) { res.status(500).json({ error: 'Error al obtener tallas' }); }
});

app.post('/api/productos/:id/tallas', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    const { talla, stock_talla } = req.body;
    if (!talla) return res.status(400).json({ error: 'La talla es requerida' });
    if (stock_talla === undefined || stock_talla < 0) return res.status(400).json({ error: 'Stock inválido' });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        let row;
        const existing = await client.query(
            'SELECT id_talla, stock_talla FROM producto_tallas WHERE id_producto = $1 AND talla = $2',
            [req.params.id, talla]
        );
        if (existing.rows.length > 0) {
            const upd = await client.query(
                'UPDATE producto_tallas SET stock_talla = stock_talla + $1 WHERE id_producto = $2 AND talla = $3 RETURNING *',
                [stock_talla, req.params.id, talla]
            );
            row = upd.rows[0];
        } else {
            const ins = await client.query(
                'INSERT INTO producto_tallas (id_producto, talla, stock_talla) VALUES ($1, $2, $3) RETURNING *',
                [req.params.id, talla, stock_talla]
            );
            row = ins.rows[0];
        }
        // Sincronizar stock_actual = suma de todos los stock_talla
        await client.query(
            'UPDATE productos SET stock_actual = (SELECT COALESCE(SUM(stock_talla),0) FROM producto_tallas WHERE id_producto = $1) WHERE id_producto = $1',
            [req.params.id]
        );
        await client.query('COMMIT');
        res.json(row);
    } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Error al guardar talla' }); }
    finally { client.release(); }
});

app.put('/api/productos/:id/tallas/:idTalla', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    const { stock_talla } = req.body;
    if (stock_talla === undefined || stock_talla < 0) return res.status(400).json({ error: 'Stock inválido' });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await client.query(
            'UPDATE producto_tallas SET stock_talla = $1 WHERE id_talla = $2 AND id_producto = $3 RETURNING *',
            [stock_talla, req.params.idTalla, req.params.id]
        );
        if (result.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Talla no encontrada' }); }
        // Sincronizar stock_actual = suma de todos los stock_talla
        await client.query(
            'UPDATE productos SET stock_actual = (SELECT COALESCE(SUM(stock_talla),0) FROM producto_tallas WHERE id_producto = $1) WHERE id_producto = $1',
            [req.params.id]
        );
        await client.query('COMMIT');
        res.json(result.rows[0]);
    } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Error al actualizar talla' }); }
    finally { client.release(); }
});

app.delete('/api/productos/:id/tallas/:idTalla', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    try {
        await pool.query('DELETE FROM producto_tallas WHERE id_talla = $1 AND id_producto = $2', [req.params.idTalla, req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: 'Error al eliminar talla' }); }
});

// ==========================================
// CATEGORÍAS — todos ven, admin/supervisor/almacenista modifican
// FIX RF-08 CP-02: validar unicidad de nombre antes de insertar
// FIX RF-08 CP-03: campo estado en categorías
// ==========================================
app.get('/api/categorias', requireRol(...TODOS), async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM categorias ORDER BY nombre_categoria ASC');
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.post('/api/categorias', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    const { nombre_categoria, descripcion } = req.body;
    try {
        // FIX RF-08 CP-02: verificar unicidad de nombre
        const existe = await pool.query(
            'SELECT id_categoria FROM categorias WHERE LOWER(nombre_categoria) = LOWER($1)',
            [nombre_categoria]
        );
        if (existe.rows.length > 0) {
            return res.status(400).json({ error: 'El nombre de la categoría ya está registrado' });
        }
        const result = await pool.query(
            'INSERT INTO categorias (nombre_categoria, descripcion, estado) VALUES ($1, $2, $3) RETURNING *',
            [nombre_categoria, descripcion, 'Activa']
        );
        await registrarBitacora(req, 'ALTA_CATEGORIA', 'categorias', result.rows[0].id_categoria, `Alta de categoría "${nombre_categoria}"`);
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: 'Error al guardar categoría' }); }
});

// FIX RF-08 CP-03: endpoint para desactivar categoría
app.put('/api/categorias/:id/estado', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    const { id } = req.params;
    const { estado } = req.body; // 'Activa' o 'Inactiva'
    try {
        await pool.query('UPDATE categorias SET estado = $1 WHERE id_categoria = $2', [estado, id]);
        await registrarBitacora(req, 'CAMBIO_ESTADO_CATEGORIA', 'categorias', id, `Categoría ID ${id} cambiada a ${estado}`);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: 'Error al actualizar estado de categoría' }); }
});

// ==========================================
// PROVEEDORES
// FIX RF-05 CP-02: campo estado + endpoint de desactivación
// ==========================================
app.get('/api/proveedores', requireRol(...TODOS), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id_proveedor, nombre_empresa AS nombre_proveedor, nombre_empresa,
                    contacto_nombre, telefono, estado,
                    COALESCE(rfc, '') AS rfc,
                    COALESCE(correo_electronico, '') AS correo_electronico
             FROM proveedores ORDER BY nombre_empresa ASC`
        );
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.post('/api/proveedores', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    const { nombre_empresa, contacto_nombre, telefono, rfc, correo_electronico } = req.body;
    if (!nombre_empresa) return res.status(400).json({ error: 'La razón social es obligatoria' });
    try {
        // Verificar RFC duplicado si se proporcionó
        if (rfc) {
            const rfcCheck = await pool.query('SELECT id_proveedor FROM proveedores WHERE rfc = $1', [rfc]);
            if (rfcCheck.rows.length > 0) return res.status(400).json({ error: 'El RFC ya está registrado para otro proveedor' });
        }
        const result = await pool.query(
            `INSERT INTO proveedores (nombre_empresa, contacto_nombre, telefono, rfc, correo_electronico, estado)
             VALUES ($1, $2, $3, $4, $5, 'Activo') RETURNING *`,
            [nombre_empresa, contacto_nombre || null, telefono || null, rfc || null, correo_electronico || null]
        );
        await registrarBitacora(req, 'ALTA_PROVEEDOR', 'proveedores', result.rows[0].id_proveedor, `Alta de proveedor "${nombre_empresa}" (RFC: ${rfc||'N/A'})`);
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: 'Error al guardar proveedor' }); }
});

// FIX RF-05 CP-02: desactivar proveedor
app.put('/api/proveedores/:id/estado', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    const { id } = req.params;
    const { estado } = req.body; // 'Activo' o 'Inactivo'
    try {
        await pool.query('UPDATE proveedores SET estado = $1 WHERE id_proveedor = $2', [estado, id]);
        await registrarBitacora(req, 'CAMBIO_ESTADO_PROVEEDOR', 'proveedores', id, `Proveedor ID ${id} cambiado a ${estado}`);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: 'Error al actualizar estado del proveedor' }); }
});

// ==========================================
// VENTAS
// ==========================================
app.get('/api/ventas', requireRol(...VENDEDORES), async (req, res) => {
    try {
        let query, params = [];
        if ([ROLES.CAJERO, ROLES.VENDEDOR].includes(req.idRol)) {
            query = `
                SELECT v.id_venta, v.folio AS folio_venta, v.fecha AS fecha_venta, v.total, v.forma_pago AS metodo_pago,
                       CONCAT(e.nombre, ' ', e.apellido_paterno) AS vendedor
                FROM ventas v LEFT JOIN empleados e ON v.id_empleado = e.id_empleado
                WHERE v.id_empleado = $1 ORDER BY v.fecha DESC
            `;
            params = [req.idEmpleado];
        } else {
            query = `
                SELECT v.id_venta, v.folio AS folio_venta, v.fecha AS fecha_venta, v.total, v.forma_pago AS metodo_pago,
                       CONCAT(e.nombre, ' ', e.apellido_paterno) AS vendedor
                FROM ventas v LEFT JOIN empleados e ON v.id_empleado = e.id_empleado ORDER BY v.fecha DESC
            `;
        }
        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (error) { res.status(500).json({ error: 'Error al consultar historial' }); }
});

app.post('/api/ventas', requireRol(...VENDEDORES), async (req, res) => {
    const { folio_venta, total, metodo_pago, id_empleado, detalles } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const pagosValidos = ['Efectivo', 'Tarjeta', 'Transferencia'];
        if (!pagosValidos.includes(metodo_pago)) {
            throw new Error('Método de pago no autorizado por las reglas de negocio');
        }
        // FIX RF-11 CP-01: validar cantidad > 0 por cada ítem
        for (let item of detalles) {
            const cant = parseInt(item.cantidad);
            if (isNaN(cant) || cant <= 0) {
                throw new Error(`La cantidad debe ser un número entero positivo (≥ 1)`);
            }
            const check = await client.query('SELECT stock_actual, estado FROM productos WHERE id_producto = $1', [item.id_producto]);
            if (check.rows.length === 0) throw new Error('Producto no encontrado');
            // FIX RF-07 CP-02: verificar que producto esté Activo
            if (check.rows[0].estado !== 'Activo') {
                throw new Error(`El producto con SKU ${item.sku} no está disponible para venta`);
            }
            if (check.rows[0].stock_actual < cant) {
                throw new Error(`Stock insuficiente para procesar la prenda con SKU: ${item.sku}`);
            }
        }
        const resVenta = await client.query(
            `INSERT INTO ventas (folio, total, forma_pago, id_empleado, fecha) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP) RETURNING id_venta`,
            [folio_venta, total, metodo_pago, id_empleado || null]
        );
        const idVenta = resVenta.rows[0].id_venta;
        for (let item of detalles) {
            const cant = parseInt(item.cantidad);
            await client.query(
                `INSERT INTO detalle_venta (id_venta, id_producto, cantidad, precio_unitario) VALUES ($1, $2, $3, $4)`,
                [idVenta, item.id_producto, cant, item.precio]
            );
            await client.query('UPDATE productos SET stock_actual = stock_actual - $1 WHERE id_producto = $2', [cant, item.id_producto]);
            await client.query(
                `INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
                 VALUES ($1, 'salida', $2, $3, $4)`,
                [item.id_producto, cant, `Salida por venta Folio: ${folio_venta}`, id_empleado || null]
            );
        }
        await client.query('COMMIT');
        await registrarBitacora(req, 'VENTA', 'ventas', idVenta, `Venta registrada folio ${folio_venta}, total $${total}, pago ${metodo_pago}`);
        res.json({ success: true, folio_venta });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: error.message || 'No se pudo procesar la transacción' });
    } finally { client.release(); }
});

app.get('/api/tickets/:folio', requireRol(...VENDEDORES), async (req, res) => {
    try {
        const vRes = await pool.query(
            `SELECT v.*, CONCAT(e.nombre, ' ', e.apellido_paterno) AS vendedor
             FROM ventas v LEFT JOIN empleados e ON v.id_empleado = e.id_empleado WHERE v.folio = $1`,
            [req.params.folio]
        );
        if (vRes.rows.length === 0) return res.status(404).json({ error: 'Ticket no encontrado' });
        const dRes = await pool.query(
            `SELECT dv.id_producto, dv.cantidad, dv.precio_unitario, p.nombre_producto, p.sku, p.talla, p.color, p.tipo_prenda
             FROM detalle_venta dv INNER JOIN productos p ON dv.id_producto = p.id_producto WHERE dv.id_venta = $1`,
            [vRes.rows[0].id_venta]
        );
        res.json({ venta: vRes.rows[0], detalles: dRes.rows });
    } catch (e) { res.status(500).json({ error: 'Error al generar ticket' }); }
});

// Devuelve cuántas unidades ya fueron devueltas por producto en un folio
app.get('/api/tickets/:folio/devuelto', requireRol(...VENDEDORES), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id_producto, COALESCE(SUM(cantidad), 0)::int AS ya_devuelta
             FROM devoluciones WHERE folio_venta = $1 GROUP BY id_producto`,
            [req.params.folio]
        );
        // Retorna objeto { id_producto: cantidad_ya_devuelta }
        const mapa = {};
        result.rows.forEach(r => { mapa[r.id_producto] = r.ya_devuelta; });
        res.json(mapa);
    } catch (e) { res.status(500).json({ error: 'Error consultando devoluciones previas' }); }
});

// ==========================================
// DEVOLUCIONES
// FIX RF-13 CP-03: validar cantidad devuelta <= cantidad vendida original
// ==========================================
const TIPOS_SIN_DEVOLUCION = ['Lencería', 'Ropa Interior', 'Calcetines', 'Accesorio', 'Lenceria'];
const DIAS_MAXIMO_DEVOLUCION = 3;

app.get('/api/devoluciones', requireRol(...VENDEDORES), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT d.id_devolucion, d.folio_venta, d.cantidad, d.reintegrado, d.motivo, d.comentarios,
                   d.fecha_devolucion, d.fecha_compra, d.dias_desde_compra,
                   p.nombre_producto, p.sku, p.talla, p.color, p.tipo_prenda,
                   CONCAT(e.nombre, ' ', e.apellido_paterno) AS empleado_nombre
            FROM devoluciones d
            INNER JOIN productos p ON d.id_producto = p.id_producto
            LEFT JOIN empleados e ON d.id_empleado = e.id_empleado
            ORDER BY d.fecha_devolucion DESC
        `);
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error al cargar devoluciones' }); }
});

app.post('/api/devoluciones', requireRol(...VENDEDORES), async (req, res) => {
    const { folio_venta, id_producto, cantidad, reintegrado, motivo, comentarios, fecha_compra } = req.body;
    const id_empleado = req.idEmpleado; // siempre desde el header autenticado
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Verificar que el folio exista
        const checkVenta = await client.query(
            'SELECT id_venta FROM ventas WHERE folio = $1', [folio_venta]
        );
        if (checkVenta.rows.length === 0) {
            throw new Error('El folio original ingresado no existe en el sistema');
        }

        // FIX RF-13 CP-03: verificar que cantidad devuelta <= cantidad vendida en ese folio
        const idVenta = checkVenta.rows[0].id_venta;
        const cantVendidaRes = await client.query(
            'SELECT cantidad FROM detalle_venta WHERE id_venta = $1 AND id_producto = $2',
            [idVenta, id_producto]
        );
        if (cantVendidaRes.rows.length === 0) {
            throw new Error('El producto no pertenece a esta venta');
        }
        const cantVendida = parseInt(cantVendidaRes.rows[0].cantidad);
        const cantDevolver = parseInt(cantidad);

        // Calcular cuanto ya fue devuelto de este producto en este folio
        const yaDevRes = await client.query(
            'SELECT COALESCE(SUM(cantidad), 0) AS ya_devuelta FROM devoluciones WHERE folio_venta = $1 AND id_producto = $2',
            [folio_venta, id_producto]
        );
        const yaDevuelta = parseInt(yaDevRes.rows[0].ya_devuelta);
        const disponibleDevolver = cantVendida - yaDevuelta;

        if (disponibleDevolver <= 0) {
            throw new Error(`Este producto ya fue devuelto en su totalidad (todas las ${cantVendida} unidades ya fueron procesadas)`);
        }
        if (cantDevolver > disponibleDevolver) {
            throw new Error(`Solo puedes devolver ${disponibleDevolver} unidad(es) mas de este producto (${yaDevuelta} ya devuelta(s) de ${cantVendida} vendida(s))`);
        }

        if (!fecha_compra) throw new Error('Debe ingresar la fecha de compra del ticket');

        const fechaCompraDate = new Date(fecha_compra);
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        const diffMs = hoy - fechaCompraDate;
        const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

        if (diffDias > DIAS_MAXIMO_DEVOLUCION) {
            throw new Error(`Devolución fuera de tiempo: han transcurrido ${diffDias} días. El límite es ${DIAS_MAXIMO_DEVOLUCION} días.`);
        }
        if (diffDias < 0) throw new Error('La fecha de compra no puede ser futura');

        const prodRes = await client.query('SELECT tipo_prenda, nombre_producto FROM productos WHERE id_producto = $1', [id_producto]);
        if (prodRes.rows.length === 0) throw new Error('Producto no encontrado');
        const { tipo_prenda, nombre_producto } = prodRes.rows[0];
        if (TIPOS_SIN_DEVOLUCION.includes(tipo_prenda)) {
            throw new Error(`La prenda "${nombre_producto}" es de tipo "${tipo_prenda}" y no admite devoluciones`);
        }

        await client.query(
            `INSERT INTO devoluciones (folio_venta, id_producto, cantidad, reintegrado, motivo, comentarios, id_empleado, fecha_compra, dias_desde_compra)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [folio_venta, id_producto, cantDevolver, reintegrado, motivo, comentarios || '', id_empleado || null, fecha_compra, diffDias]
        );
        if (reintegrado) {
            await client.query('UPDATE productos SET stock_actual = stock_actual + $1 WHERE id_producto = $2', [cantDevolver, id_producto]);
            await client.query(
                `INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
                 VALUES ($1, 'entrada', $2, $3, $4)`,
                [id_producto, cantDevolver, `Reintegro por devolución Folio: ${folio_venta} (${diffDias} días)`, id_empleado || null]
            );
        }
        await client.query('COMMIT');
        await registrarBitacora(req, 'DEVOLUCION', 'devoluciones', null, `Devolución folio ${folio_venta}, producto ID ${id_producto}, cantidad ${cantDevolver}, ${diffDias} días`);
        res.json({ success: true, dias_desde_compra: diffDias });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: error.message || 'Error al procesar devolución' });
    } finally { client.release(); }
});

// ==========================================
// MOVIMIENTOS
// FIX RF-09 CP-02: validar stock disponible antes de registrar salida
// FIX RF-09 CP-03: ajustes requieren motivo tipificado
// FIX RF-11 CP-01: validar cantidad > 0
// ==========================================
const MOTIVOS_AJUSTE = ['merma', 'daño', 'error de captura', 'regularización', 'daño', 'conteo físico'];

app.get('/api/movimientos', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT m.*, p.nombre_producto, p.sku, p.talla, p.color,
                   CONCAT(e.nombre, ' ', e.apellido_paterno) AS usuario
            FROM flujos_inventario m
            INNER JOIN productos p ON m.id_producto = p.id_producto
            LEFT JOIN empleados e ON m.id_empleado = e.id_empleado
            ORDER BY m.fecha_movimiento DESC
        `);
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.post('/api/movimientos', requireRol(...ADMIN_SUPERVISOR_ALMACEN), async (req, res) => {
    const { id_producto, tipo_movimiento, cantidad, descripcion, id_empleado, motivo_ajuste } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // FIX RF-11 CP-01: cantidad debe ser entero positivo
        // FIX RF-11 CP-02: decimales rechazados con mensaje explícito
        const cantRaw = Number(cantidad);
        if (isNaN(cantRaw) || cantRaw <= 0) {
            throw new Error('La cantidad debe ser un número entero positivo (≥ 1)');
        }
        if (!Number.isInteger(cantRaw)) {
            throw new Error('No se permiten valores decimales para este producto');
        }
        const cant = cantRaw;

        // FIX RF-09 CP-03: ajustes requieren motivo tipificado
        if (tipo_movimiento === 'ajuste') {
            if (!motivo_ajuste) {
                throw new Error('Los ajustes requieren un motivo tipificado (merma, daño, error de captura, regularización, conteo físico)');
            }
        }

        // FIX RF-09 CP-02: salida no puede superar stock disponible
        if (tipo_movimiento === 'salida') {
            const stockRes = await client.query('SELECT stock_actual, nombre_producto FROM productos WHERE id_producto = $1', [id_producto]);
            if (stockRes.rows.length === 0) throw new Error('Producto no encontrado');
            const stockDisp = stockRes.rows[0].stock_actual;
            if (stockDisp < cant) {
                throw new Error(`Stock insuficiente. Disponible: ${stockDisp}`);
            }
        }

        const descFinal = tipo_movimiento === 'ajuste' && motivo_ajuste
            ? `[${motivo_ajuste.toUpperCase()}] ${descripcion}`
            : descripcion;

        await client.query(
            `INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
             VALUES ($1, $2, $3, $4, $5)`,
            [id_producto, tipo_movimiento, cant, descFinal, id_empleado || null]
        );

        if (tipo_movimiento !== 'ajuste') {
            const operador = tipo_movimiento === 'entrada' ? '+' : '-';
            await client.query(`UPDATE productos SET stock_actual = stock_actual ${operador} $1 WHERE id_producto = $2`, [cant, id_producto]);
        }

        await client.query('COMMIT');
        res.json({ success: true });
    } catch (e) {
        await client.query('ROLLBACK');
        // FIX RF-11 CP-03: registrar intentos inválidos en bitácora
        try {
            if (id_producto) {
                await pool.query(
                    `INSERT INTO flujos_inventario (id_producto, tipo_movimiento, cantidad, descripcion, id_empleado)
                     VALUES ($1, 'ajuste', 0, $2, $3)`,
                    [id_producto, `[INTENTO INVÁLIDO] ${e.message} — valor ingresado: ${cantidad}`, req.idEmpleado || null]
                );
            }
        } catch (_) { /* si falla el log no interrumpir */ }
        res.status(400).json({ error: e.message || 'Error al registrar flujo' });
    } finally { client.release(); }
});

// FIX RF-09 CP-03: endpoint para obtener motivos tipificados
app.get('/api/motivos-ajuste', requireRol(...ADMIN_SUPERVISOR_ALMACEN), (req, res) => {
    res.json(MOTIVOS_AJUSTE);
});

// ==========================================
// REPORTES — admin y supervisor
// ==========================================
app.get('/api/reportes/rentabilidad', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    try {
        const vRes = await pool.query('SELECT COALESCE(SUM(total), 0) AS ingresos_totales, COUNT(*) AS transacciones FROM ventas');
        const pRes = await pool.query('SELECT COUNT(*) AS variedad, COALESCE(SUM(stock_actual * precio_costo), 0) AS valor_almacen_costo, COALESCE(SUM(stock_actual * precio_venta), 0) AS valor_almacen_venta FROM productos');
        const devRes = await pool.query('SELECT COUNT(*) AS total_devoluciones FROM devoluciones');
        res.json({
            ingresos: parseFloat(vRes.rows[0].ingresos_totales),
            transacciones: parseInt(vRes.rows[0].transacciones),
            variedad_prenda: parseInt(pRes.rows[0].variedad),
            inversion_almacen: parseFloat(pRes.rows[0].valor_almacen_costo),
            retorno_proyectado: parseFloat(pRes.rows[0].valor_almacen_venta),
            devoluciones_procesadas: parseInt(devRes.rows[0].total_devoluciones)
        });
    } catch (e) { res.status(500).json({ error: 'Error al compilar reporte' }); }
});

// ==========================================
// REPORTES RF-14 — Admin y Supervisor
// CP-01: Inventario actual
// CP-02: Ventas por período
// CP-03: Movimientos de almacén
// ==========================================

// Reporte de inventario actual
app.get('/api/reportes/inventario', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT p.sku, p.nombre_producto, p.talla, p.color, p.tipo_prenda,
                   c.nombre_categoria, pr.nombre_empresa AS proveedor,
                   p.stock_actual, p.stock_minimo, p.precio_costo, p.precio_venta,
                   ROUND((p.precio_venta - p.precio_costo), 2) AS margen,
                   ROUND(((p.precio_venta - p.precio_costo) / NULLIF(p.precio_costo,0)) * 100, 1) AS margen_pct,
                   p.estado AS estado_producto,
                   CASE
                       WHEN p.stock_actual <= 0 THEN 'Agotado'
                       WHEN p.stock_actual <= p.stock_minimo THEN 'Stock Bajo'
                       ELSE 'Stock OK'
                   END AS estado_stock
            FROM productos p
            LEFT JOIN categorias c ON p.id_categoria = c.id_categoria
            LEFT JOIN proveedores pr ON p.id_proveedor = pr.id_proveedor
            ORDER BY p.nombre_producto ASC
        `);
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error al generar reporte de inventario' }); }
});

// Reporte de ventas por período
app.get('/api/reportes/ventas', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    const { desde, hasta } = req.query;
    try {
        const params = [];
        let whereClause = '';
        if (desde && hasta) {
            whereClause = `WHERE v.fecha::date BETWEEN $1 AND $2`;
            params.push(desde, hasta);
        } else if (desde) {
            whereClause = `WHERE v.fecha::date >= $1`;
            params.push(desde);
        } else if (hasta) {
            whereClause = `WHERE v.fecha::date <= $1`;
            params.push(hasta);
        }

        const ventasRes = await pool.query(`
            SELECT v.folio, v.fecha, v.total, v.forma_pago,
                   CONCAT(e.nombre, ' ', e.apellido_paterno) AS cajero,
                   COUNT(dv.id_detalle) AS num_productos,
                   SUM(dv.cantidad) AS total_piezas
            FROM ventas v
            LEFT JOIN empleados e ON v.id_empleado = e.id_empleado
            LEFT JOIN detalle_venta dv ON v.id_venta = dv.id_venta
            ${whereClause}
            GROUP BY v.id_venta, v.folio, v.fecha, v.total, v.forma_pago, e.nombre, e.apellido_paterno
            ORDER BY v.fecha DESC
        `, params);

        const resumen = await pool.query(`
            SELECT
                COUNT(*) AS total_ventas,
                COALESCE(SUM(total), 0) AS ingresos_brutos,
                COALESCE(SUM(total * 0.16 / 1.16), 0) AS iva_acumulado,
                COALESCE(AVG(total), 0) AS ticket_promedio,
                MAX(total) AS venta_mayor,
                MIN(total) AS venta_menor
            FROM ventas v ${whereClause}
        `, params);

        res.json({ ventas: ventasRes.rows, resumen: resumen.rows[0] });
    } catch (e) { res.status(500).json({ error: 'Error al generar reporte de ventas' }); }
});

// Reporte de movimientos de almacén por período
app.get('/api/reportes/movimientos', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    const { desde, hasta, tipo } = req.query;
    try {
        const params = [];
        const conds = [];
        if (desde) { params.push(desde); conds.push(`m.fecha_movimiento::date >= $${params.length}`); }
        if (hasta) { params.push(hasta); conds.push(`m.fecha_movimiento::date <= $${params.length}`); }
        if (tipo)  { params.push(tipo);  conds.push(`m.tipo_movimiento = $${params.length}`); }
        const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

        const result = await pool.query(`
            SELECT m.fecha_movimiento, p.sku, p.nombre_producto, p.talla, p.color,
                   m.tipo_movimiento, m.cantidad, m.descripcion,
                   CONCAT(e.nombre, ' ', e.apellido_paterno) AS operador
            FROM flujos_inventario m
            INNER JOIN productos p ON m.id_producto = p.id_producto
            LEFT JOIN empleados e ON m.id_empleado = e.id_empleado
            ${where}
            ORDER BY m.fecha_movimiento DESC
        `, params);

        const resumen = await pool.query(`
            SELECT
                COUNT(*) AS total_movimientos,
                SUM(CASE WHEN tipo_movimiento='entrada' THEN cantidad ELSE 0 END) AS total_entradas,
                SUM(CASE WHEN tipo_movimiento='salida'  THEN cantidad ELSE 0 END) AS total_salidas,
                SUM(CASE WHEN tipo_movimiento='ajuste'  THEN 1 ELSE 0 END) AS total_ajustes
            FROM flujos_inventario m ${where}
        `, params);

        res.json({ movimientos: result.rows, resumen: resumen.rows[0] });
    } catch (e) { res.status(500).json({ error: 'Error al generar reporte de movimientos' }); }
});

// ==========================================
// BITÁCORA DE AUDITORÍA — consulta (RNF-04)
// Solo Admin y Supervisor. Inmutable: no hay endpoints PUT/DELETE.
// ==========================================
app.get('/api/bitacora', requireRol(...ADMIN_SUPERVISOR), async (req, res) => {
    const { accion, desde, hasta } = req.query;
    try {
        const params = [];
        const conds = [];
        if (accion) { params.push(accion); conds.push(`b.accion = $${params.length}`); }
        if (desde)  { params.push(desde);  conds.push(`b.fecha_hora::date >= $${params.length}`); }
        if (hasta)  { params.push(hasta);  conds.push(`b.fecha_hora::date <= $${params.length}`); }
        const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
        const result = await pool.query(`
            SELECT b.id_bitacora, b.fecha_hora, b.accion, b.entidad, b.id_entidad, b.detalle,
                   CONCAT(e.nombre, ' ', e.apellido_paterno) AS usuario, r.nombre_rol
            FROM bitacora_auditoria b
            LEFT JOIN empleados e ON b.id_empleado = e.id_empleado
            LEFT JOIN roles r ON b.id_rol = r.id_rol
            ${where}
            ORDER BY b.fecha_hora DESC
            LIMIT 1000
        `, params);
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error al consultar bitácora' }); }
});

// ==========================================
// DASHBOARD — todos
// ==========================================
app.get('/api/dashboard', requireRol(...TODOS), async (req, res) => {
    try {
        const p = await pool.query('SELECT COUNT(*) as total, SUM(CASE WHEN stock_actual <= stock_minimo THEN 1 ELSE 0 END) as bajos FROM productos');
        const v = await pool.query('SELECT COUNT(*) as total_ventas, COALESCE(SUM(total), 0) as suma_ventas FROM ventas');
        res.json({
            productos: parseInt(p.rows[0].total) || 0,
            stock_bajo: parseInt(p.rows[0].bajos) || 0,
            ventas_totales: parseInt(v.rows[0].total_ventas) || 0,
            ingresos: parseFloat(v.rows[0].suma_ventas) || 0
        });
    } catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.get('/api/usuarios', requireRol(...SOLO_ADMIN), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id_empleado AS id_usuario, id_empleado, usuario,
                   CONCAT(nombre, ' ', apellido_paterno) AS nombre_empleado,
                   r.nombre_rol,
                   CASE WHEN estado = 'Activo' THEN 'activo' ELSE 'suspendido' END AS estado
            FROM empleados e LEFT JOIN roles r ON e.id_rol = r.id_rol
        `);
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.get('/api/perfil/:id', requireRol(...TODOS), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT e.id_empleado, e.usuario, e.nombre, e.apellido_paterno, e.apellido_materno,
                    e.correo_electronico, e.estado, r.nombre_rol
             FROM empleados e LEFT JOIN roles r ON e.id_rol = r.id_rol
             WHERE e.id_empleado = $1`,
            [req.params.id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'No encontrado' });
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: 'Error' }); }
});

// FIX RNF-03 CP-02: endpoint para validar si la sesión sigue activa (usado por el frontend con timeout)
app.get('/api/session-check', requireRol(...TODOS), (req, res) => {
    res.json({ valid: true });
});

app.use((req, res) => { res.sendFile(path.join(__dirname, 'public', 'Login.html')); });

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Valery's American Boutique operando en puerto ${PORT}`);
    console.log(`Acceso local:  http://localhost:${PORT}`);
    // Mostrar las IPs de red local para conectarse desde otros dispositivos
    try {
        const nets = require('os').networkInterfaces();
        for (const nombre of Object.keys(nets)) {
            for (const net of nets[nombre]) {
                if (net.family === 'IPv4' && !net.internal) {
                    console.log(`Acceso en red: http://${net.address}:${PORT}  (desde otros dispositivos de la misma red WiFi/LAN)`);
                }
            }
        }
    } catch (e) {}
});
