const express = require('express');
const cors = require('cors');
const { pool, initDb } = require('./database');
require('./mqttClient');

const swaggerUi = require('swagger-ui-express');

const app = express();
app.use(cors());
app.use(express.json());

initDb();

const PORT = 3000;

app.get('/api/v1/map', async (req, res) => {
  const result = await pool.query('SELECT * FROM spots ORDER BY spotId');
  res.json(result.rows);
});

app.get('/api/v1/sectors', async (req, res) => {
  const result = await pool.query(`
    SELECT sectorId,
    COUNT(*) FILTER (WHERE currentState = 'OCCUPIED') as occupied,
    COUNT(*) FILTER (WHERE currentState = 'FREE') as free
    FROM spots
    GROUP BY sectorId
  `);

  res.json(result.rows);
});

app.get('/api/v1/sectors/:sectorId/spots', async (req, res) => {
  const { sectorId } = req.params;

  const result = await pool.query(
    'SELECT * FROM spots WHERE sectorId = $1 ORDER BY spotId',
    [sectorId]
  );

  res.json(result.rows);
});

app.get('/api/v1/sectors/:sectorId/free-spots', async (req, res) => {
  const { sectorId } = req.params;

  const result = await pool.query(
    "SELECT * FROM spots WHERE sectorId = $1 AND currentState = 'FREE' LIMIT 10",
    [sectorId]
  );

  res.json(result.rows);
});


// 🔥 RECOMENDAÇÃO (CORRIGIDO)
app.get('/api/v1/recommendation', async (req, res) => {
  const { fromSector } = req.query;

  const sectors = await pool.query(`
    SELECT sectorId,
    COUNT(*) FILTER (WHERE currentState = 'OCCUPIED') as occupied,
    COUNT(*) FILTER (WHERE currentState = 'FREE') as free
    FROM spots
    GROUP BY sectorId
  `);

  const current = sectors.rows.find(s => s.sectorid === fromSector);

  if (!current) return res.json({ message: 'Setor inválido' });

  const total = Number(current.occupied) + Number(current.free);
  const rate = total === 0 ? 0 : current.occupied / total;

  if (rate < 0.9) {
    return res.json({ message: 'Setor não está lotado' });
  }

  const best = sectors.rows
    .filter(s => s.sectorid !== fromSector)
    .sort((a, b) => b.free - a.free)[0];

  const recommendation = {
    fromSector,
    recommendedSector: best.sectorid,
    reason: `Setor ${fromSector} cheio, vá para ${best.sectorid}`,
    ts: new Date()
  };

  await pool.query(`
    INSERT INTO recommendations_log (ts, fromSector, recommendedSector, reason)
    VALUES ($1, $2, $3, $4)
  `, [recommendation.ts, fromSector, best.sectorid, recommendation.reason]);

  res.json(recommendation);
});


// 🔥 INCIDENTES (AGORA FUNCIONA)
app.get('/api/v1/incidents', async (req, res) => {
  const result = await pool.query('SELECT * FROM incidents ORDER BY ts DESC');
  res.json(result.rows);
});


// 📘 SWAGGER SIMPLES
const swaggerDoc = {
  openapi: "3.0.0",
  info: {
    title: "Parking API",
    version: "1.0.0"
  }
};

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));

app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
});