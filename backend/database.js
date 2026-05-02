const { Pool } = require('pg');

const pool = new Pool({
  host: 'localhost', // 👈 MUDA ISSO
  port: 5432,
  user: 'postgres',
  password: 'postgres',
  database: 'sensores'
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS spots (
      spotId TEXT PRIMARY KEY,
      sectorId TEXT,
      currentState TEXT,
      lastChangeTs TIMESTAMP,
      lastEventId TEXT
    );

    CREATE TABLE IF NOT EXISTS spot_events (
      eventId TEXT PRIMARY KEY,
      ts TIMESTAMP,
      sectorId TEXT,
      spotId TEXT,
      state TEXT,
      rawPayloadJson JSONB
    );

    CREATE TABLE IF NOT EXISTS recommendations_log (
      id SERIAL PRIMARY KEY,
      ts TIMESTAMP,
      fromSector TEXT,
      recommendedSector TEXT,
      reason TEXT
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id SERIAL PRIMARY KEY,
      ts TIMESTAMP,
      type TEXT,
      sectorId TEXT,
      spotId TEXT,
      status TEXT
    );
  `);

  console.log('✅ Banco inicializado');
}

module.exports = { pool, initDb };