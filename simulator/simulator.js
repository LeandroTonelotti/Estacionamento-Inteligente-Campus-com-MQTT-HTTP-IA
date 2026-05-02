const mqtt = require('mqtt');
const { randomUUID } = require('crypto');

const client = mqtt.connect('mqtt://localhost:1883');

client.on('connect', () => {
  console.log('📡 Simulador conectado ao MQTT');
});

const sectors = ['A', 'B', 'C'];
const spots = [];

const TIME_SCALE = 1000;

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
  return (Math.random() * (360 - 30) + 30) * TIME_SCALE;
}

function publishEvent(spot) {
  const topic = `campus/parking/sectors/${spot.sectorId}/spots/${spot.spotId}/events`;

  const payload = {
    eventId: randomUUID(),
    ts: new Date().toISOString(),
    sectorId: spot.sectorId,
    spotId: spot.spotId,
    state: spot.state,
    source: 'sensor'
  };

  client.publish(topic, JSON.stringify(payload));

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

spots.forEach(simulateSpot);