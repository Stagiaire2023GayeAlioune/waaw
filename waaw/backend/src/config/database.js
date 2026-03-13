const mssql = require('mssql');
require('dotenv').config({ quiet: true });


const isNamedInstance = process.env.DB_HOST && process.env.DB_HOST.includes('\\');
const config = {
    server: process.env.DB_HOST,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
        encrypt: process.env.DB_ENCRYPT !== 'false', // true par défaut (SSMS Chiffrer Obligatoire). Mettre DB_ENCRYPT=false en .env si erreur de connexion en prod.
        trustServerCertificate: true,
        enableArithAbort: true
    },
    pool: {
        max: 10,
        min: 0,
        idleTimeoutMillis: 30000
    }
};
if (!isNamedInstance && process.env.DB_PORT) {
    config.port = parseInt(process.env.DB_PORT, 10) || 1433;
}

let pool = null;

async function getPool() {
    if (!pool) {
        try {
            pool = await mssql.connect(config);
            console.log('Database connection established');
        } catch (err) {
            console.error('Database connection error:', err);
            throw err;
        }
    }
    return pool;
}

async function query(sql, params = {}) {
    const pool = await getPool();
    const request = pool.request();
    
    Object.keys(params).forEach(key => {
        request.input(key, params[key]);
    });
    
    return await request.query(sql);
}

async function closePool() {
    if (pool) {
        await pool.close();
        pool = null;
        console.log('Database connection closed');
    }
}

module.exports = { getPool, query, closePool, mssql };

