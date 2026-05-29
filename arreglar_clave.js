// arreglar_clave.js — Reencripta la contraseña de TODOS los empleados a "boutique123"
// Uso: node arreglar_clave.js
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({
    user: 'postgres',
    host: 'localhost',
    database: 'tienda_de_ropa',
    password: '12345',
    port: 5432,
});

async function fixPasswords() {
    const clave = 'boutique123';
    const hash = await bcrypt.hash(clave, 10);
    await pool.query('UPDATE empleados SET intentos_fallidos = 0, bloqueado_hasta = NULL, clave_hash = $1', [hash]);
    const res = await pool.query('SELECT usuario FROM empleados ORDER BY id_empleado');
    console.log(`\n✅ Contraseña actualizada a "${clave}" para ${res.rows.length} empleados:`);
    res.rows.forEach(r => console.log(`   → ${r.usuario}`));
    console.log('\nHash generado:', hash);
    await pool.end();
}

fixPasswords().catch(e => { console.error('Error:', e.message); process.exit(1); });
