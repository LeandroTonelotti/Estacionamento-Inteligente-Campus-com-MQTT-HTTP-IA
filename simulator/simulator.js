const mqtt = require('mqtt');
const { randomUUID } = require('crypto');

const mqttUrl = process.env.MQTT_URL || 'mqtt://localhost:1883';
const client = mqtt.connect(mqttUrl);

client.on('connect', () => {
  console.log('📡 Simulador conectado ao MQTT em', mqttUrl);
});

client.on('error', (err) => {
  console.error('Erro MQTT:', err.message);
});

const sectors = ['A', 'B', 'C'];
const spots = [];

// 1 segundo real = 1 minuto simulado
const SIMULATED_MINUTE = 1000;

sectors.forEach(sector => {
  for (let i = 1; i <= 30; i++) {
    const spotId = `${sector}-${String(i).padStart(2, '0')}`;

    spots.push({
      sectorId: sector,
      spotId,
      state: 'FREE'
    });
  }
});

function randomStayTime() {
  const minMinutes = 30;
  const maxMinutes = 360;

  const simulatedMinutes =
    Math.random() * (maxMinutes - minMinutes) + minMinutes;

  return simulatedMinutes * SIMULATED_MINUTE;
}

function publishEvent(spot) {
  const topic = `campus/parking/sectors/${spot.sectorId}/spots/${spot.spotId}/info`;

  const payload = {
    eventId: randomUUID(),
    ts: new Date().toISOString(),
    sectorId: spot.sectorId,
    spotId: spot.spotId,
    state: spot.state,
    source: 'sensor'
  };

  client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err) => {
    if (err) {
      console.error('Erro ao publicar evento MQTT:', err.message);
    }
  });

  console.log('📤', payload);
}

function simulateSpot(spot) {
  function changeState() {
    spot.state = spot.state === 'FREE' ? 'OCCUPIED' : 'FREE';

    publishEvent(spot);

    setTimeout(changeState, randomStayTime());
  }

  setTimeout(changeState, Math.random() * 2000);
}

console.log('🚀 Simulador iniciado');
console.log('⏱️ 1 segundo real = 1 minuto simulado');

spots.forEach(simulateSpot);