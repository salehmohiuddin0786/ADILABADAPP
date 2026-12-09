const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'adilabad_app',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  dateStrings: true
});

async function query(sql, params) {
  const [results] = await pool.execute(sql, params);
  return results;
}

async function ensureSchemaMigrations() {
  try {
    // 1. Ensure users.address and users.bio columns exist
    const cols = await query('DESCRIBE users');
    const colNames = cols.map((c) => c.Field);
    if (!colNames.includes('address')) {
      await query('ALTER TABLE users ADD COLUMN address VARCHAR(255) NULL AFTER phone');
      console.log('[DB Migration] Added users.address column');
    }
    if (!colNames.includes('bio')) {
      await query('ALTER TABLE users ADD COLUMN bio TEXT NULL AFTER address');
      console.log('[DB Migration] Added users.bio column');
    }

    // 2. Ensure revoked_tokens table exists
    await query(`
      CREATE TABLE IF NOT EXISTS revoked_tokens (
        id INT AUTO_INCREMENT PRIMARY KEY,
        token VARCHAR(500) NOT NULL UNIQUE,
        user_id INT,
        expires_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX (token),
        INDEX (expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 3. Ensure business_imports table exists
    await query(`
      CREATE TABLE IF NOT EXISTS business_imports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        file_name VARCHAR(255) NOT NULL,
        uploaded_by INT NULL,
        uploader_name VARCHAR(150) NULL,
        total_records INT DEFAULT 0,
        successful_records INT DEFAULT 0,
        updated_records INT DEFAULT 0,
        skipped_records INT DEFAULT 0,
        failed_records INT DEFAULT 0,
        status VARCHAR(50) DEFAULT 'completed',
        duplicate_strategy VARCHAR(50) DEFAULT 'skip',
        failed_data LONGTEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 4. Ensure staff role exists
    await query("INSERT IGNORE INTO roles (id, name, description) VALUES (4, 'staff', 'Staff Operations with moderation and customer task permissions')");
  } catch (err) {
    console.error('[DB Migration] Startup schema check error:', err.message);
  }
}

module.exports = {
  pool,
  query,
  ensureSchemaMigrations
};
