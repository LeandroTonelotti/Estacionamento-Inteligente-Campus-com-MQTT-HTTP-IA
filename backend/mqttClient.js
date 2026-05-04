const mqtt = require('mqtt');
const { pool } = require('./database');

const mqttUrl = process.env.MQTT_URL || 'mqtt://localhost:1883';
const client = mqtt.connect(mqttUrl);

client.on('connect', () => {
  console.log('📡 MQTT conectado em', mqttUrl);

  client.subscribe('campus/parking/sectors/+/spots/+/info', { qos: 1 }, (err) => {
    if (err) {
      console.error('Erro na subscription MQTT:', err.message);
    }
  });
});

client.on('message', async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());

    // =========================
    // 1. EVENTO DUPLICADO
    // =========================
    const existing = await pool.query(
      'SELECT eventId FROM spot_events WHERE eventId = $1',
      [data.eventId]
    );

    if (existing.rows.length > 0) {
      await pool.query(`
        INSERT INTO incidents (ts, type, sectorId, spotId, status)
        VALUES (NOW(), 'DUPLICATE_EVENT', $1, $2, 'open')
      `, [data.sectorId, data.spotId]);

      console.log('⚠️ Incidente: evento duplicado');
      return;
    }

    // =========================
    // 2. SALVA EVENTO
    // =========================
    await pool.query(`
      INSERT INTO spot_events (eventId, ts, sectorId, spotId, state, rawPayloadJson)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [
      data.eventId,
      data.ts,
      data.sectorId,
      data.spotId,
      data.state,
      data
    ]);

    // =========================
    // 3. ATUALIZA SPOT
    // =========================
    await pool.query(`
      INSERT INTO spots (spotId, sectorId, currentState, lastChangeTs, lastEventId)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (spotId)
      DO UPDATE SET
        currentState = EXCLUDED.currentState,
        lastChangeTs = EXCLUDED.lastChangeTs,
        lastEventId = EXCLUDED.lastEventId
    `, [
      data.spotId,
      data.sectorId,
      data.state,
      data.ts,
      data.eventId
    ]);

    // =========================
    // 4. OCUPAÇÃO >= 90%
    // =========================
    const occ = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE currentState = 'OCCUPIED') AS occupied,
        COUNT(*) AS total
      FROM spots
      WHERE sectorId = $1
    `, [data.sectorId]);

    const occupied = Number(occ.rows[0].occupied);
    const total = Number(occ.rows[0].total);

    const rate = total === 0 ? 0 : occupied / total;

    if (rate >= 0.9) {
      await pool.query(`
        INSERT INTO incidents (ts, type, sectorId, spotId, status)
        VALUES (NOW(), 'HIGH_OCCUPANCY', $1, NULL, 'open')
      `, [data.sectorId]);

      console.log(`🚨 Incidente: setor ${data.sectorId} com ${Math.round(rate * 100)}%`);
    }

    // =========================
    // 5. VAGA OCUPADA > 6h
    // =========================
    const longStay = await pool.query(`
      SELECT spotId, lastChangeTs
      FROM spots
      WHERE currentState = 'OCCUPIED'
      AND NOW() - lastChangeTs > INTERVAL '6 hours'
    `);

    for (const spot of longStay.rows) {
      await pool.query(`
        INSERT INTO incidents (ts, type, sectorId, spotId, status)
        VALUES (NOW(), 'LONG_STAY', $1, $2, 'open')
      `, [
        spot.spotid.split('-')[0],
        spot.spotid
      ]);
    }

  } catch (err) {
    console.error('Erro MQTT:', err.message);
  }
});