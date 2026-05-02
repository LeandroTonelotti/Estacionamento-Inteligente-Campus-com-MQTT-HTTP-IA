const mqtt = require('mqtt');
const { pool } = require('./database');

const client = mqtt.connect('mqtt://mosquitto:1883');

client.on('connect', () => {
  console.log('📡 MQTT conectado');

  client.subscribe('campus/parking/sectors/+/spots/+/events');
});

client.on('message', async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());

    await pool.query(`
      INSERT INTO spot_events (eventId, ts, sectorId, spotId, state, rawPayloadJson)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (eventId) DO NOTHING
    `, [
      data.eventId,
      data.ts,
      data.sectorId,
      data.spotId,
      data.state,
      data
    ]);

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

  } catch (err) {
    console.error('Erro MQTT:', err.message);
  }
});