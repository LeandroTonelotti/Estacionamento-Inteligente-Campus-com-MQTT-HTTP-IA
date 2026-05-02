const db = require("./database");

const sectors = ["A", "B", "C"];

function initSpots() {
  sectors.forEach((sector) => {
    for (let i = 1; i <= 30; i++) {
      const spotId = `${sector}-${String(i).padStart(2, "0")}`;

      db.run(
        `INSERT OR IGNORE INTO spots (spotId, sectorId, currentState, lastChangeTs)
         VALUES (?, ?, 'FREE', datetime('now'))`,
        [spotId, sector]
      );
    }
  });

  console.log("🚗 Vagas inicializadas");
}

module.exports = initSpots;