const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const { pool, initDb } = require('./database');
require('./mqttClient');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

initDb();

// ===============================
// SWAGGER
// ===============================
const swaggerDoc = {
  openapi: "3.0.0",
  info: {
    title: "Parking API",
    version: "1.0.0",
    description: "Sistema de Monitoramento de Estacionamento"
  },
  servers: [{ url: "" }],
  paths: {
    "/api/v1/map": {
      get: {
        tags: ["Consulta"],
        summary: "Mapa atual",
        responses: {
          200: { description: "Retorna setores, vagas e estado atual" },
          500: { description: "Erro interno" }
        }
      }
    },

    "/api/v1/sectors": {
      get: {
        tags: ["Consulta"],
        summary: "Disponibilidade por setor",
        responses: {
          200: { description: "Retorna ocupadas, livres e taxa de ocupação" },
          500: { description: "Erro interno" }
        }
      }
    },

    "/api/v1/sectors/{sectorId}/spots": {
      get: {
        tags: ["Consulta"],
        summary: "Vagas de um setor",
        parameters: [
          {
            name: "sectorId",
            in: "path",
            required: true,
            schema: { type: "string", example: "A" }
          }
        ],
        responses: {
          200: { description: "Retorna vagas do setor" },
          500: { description: "Erro interno" }
        }
      }
    },

    "/api/v1/sectors/{sectorId}/free-spots": {
      get: {
        tags: ["Consulta"],
        summary: "Vagas livres por setor",
        parameters: [
          {
            name: "sectorId",
            in: "path",
            required: true,
            schema: { type: "string", example: "A" }
          },
          {
            name: "limit",
            in: "query",
            required: false,
            schema: { type: "integer", example: 10 }
          }
        ],
        responses: {
          200: { description: "Retorna vagas livres do setor" },
          500: { description: "Erro interno" }
        }
      }
    },
    
    "/api/v1/recommendation": {
      get: {
        tags: ["Operacional"],
        summary: "Sugestão de setor",
        parameters: [
          {
            name: "fromSector",
            in: "query",
            required: true,
            schema: { type: "string", example: "A" }
          }
        ],
        responses: {
          200: { description: "Recomendação gerada" },
          400: { description: "Parâmetro inválido" }
        }
      }
    },

    "/api/v1/occupied-spots": {
      get: {
        tags: ["Operacional"],
        summary: "Lista vagas ocupadas",
        responses: {
          200: { description: "Retorna vagas ocupadas" },
          500: { description: "Erro interno" }
        }
      },
      post: {
        tags: ["Operacional"],
        summary: "Ocupa uma vaga manualmente",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["spotId"],
                properties: {
                  spotId: { type: "string", example: "A-01" }
                }
              }
            }
          }
        },
        responses: {
          200: { description: "Vaga ocupada" },
          400: { description: "spotId não informado" },
          404: { description: "Vaga não encontrada" },
          500: { description: "Erro interno" }
        }
      }
    },

    "/api/v1/free-spots": {
      post: {
        tags: ["Operacional"],
        summary: "Desocupa/libera uma vaga manualmente",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["spotId"],
                properties: {
                  spotId: { type: "string", example: "A-01" }
                }
              }
            }
          }
        },
        responses: {
          200: { description: "Vaga liberada" },
          400: { description: "spotId não informado" },
          404: { description: "Vaga não encontrada" },
          500: { description: "Erro interno" }
        }
      }
    },

    "/api/v1/reports/turnover": {
      get: {
        tags: ["Relatórios"],
        summary: "Rotatividade",
        parameters: [
          {
            name: "sectorId",
            in: "query",
            required: true,
            schema: { type: "string", example: "A" }
          },
          {
            name: "from",
            in: "query",
            required: true,
            schema: { type: "string", example: "2026-05-01T00:00:00Z" }
          },
          {
            name: "to",
            in: "query",
            required: true,
            schema: { type: "string", example: "2026-05-03T23:59:59Z" }
          }
        ],
        responses: {
          200: { description: "Retorna rotatividade" },
          400: { description: "Parâmetros ausentes" },
          500: { description: "Erro interno" }
        }
      }
    },

    "/api/v1/incidents": {
      get: {
        tags: ["Relatórios"],
        summary: "Incidentes",
        parameters: [
          {
            name: "status",
            in: "query",
            required: false,
            schema: { type: "string", example: "open" }
          }
        ],
        responses: {
          200: { description: "Retorna incidentes" },
          500: { description: "Erro interno" }
        }
      }
    }
  }
};

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));

// ===============================
// ROTAS
// ===============================

app.get('/api/v1/map', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *
      FROM spots
      ORDER BY sectorId, spotId
    `);

    const map = { sectors: {} };

    result.rows.forEach(spot => {
      const sector = spot.sectorid;

      if (!map.sectors[sector]) {
        map.sectors[sector] = [];
      }

      map.sectors[sector].push({
        spotId: spot.spotid,
        sectorId: spot.sectorid,
        state: spot.currentstate,
        lastChangeTs: spot.lastchangets,
        lastEventId: spot.lasteventid
      });
    });

    res.json(map);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/sectors', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        sectorId,
        COUNT(*) FILTER (WHERE currentState = 'OCCUPIED') AS occupiedCount,
        COUNT(*) FILTER (WHERE currentState = 'FREE') AS freeCount,
        COUNT(*) AS total,
        MAX(lastChangeTs) AS lastChangeTs
      FROM spots
      GROUP BY sectorId
      ORDER BY sectorId
    `);

    const sectors = result.rows.map(row => {
      const occupiedCount = Number(row.occupiedcount);
      const freeCount = Number(row.freecount);
      const total = Number(row.total);

      return {
        sectorId: row.sectorid,
        occupiedCount,
        freeCount,
        total,
        occupancyRate: total === 0 ? 0 : Number(((occupiedCount / total) * 100).toFixed(2)),
        lastChangeTs: row.lastchangets
      };
    });

    res.json(sectors);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/sectors/:sectorId/spots', async (req, res) => {
  try {
    const sectorId = req.params.sectorId.toUpperCase();

    const result = await pool.query(`
      SELECT *
      FROM spots
      WHERE sectorId = $1
      ORDER BY spotId
    `, [sectorId]);

    res.json({
      sectorId,
      count: result.rows.length,
      spots: result.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/sectors/:sectorId/free-spots', async (req, res) => {
  try {
    const sectorId = req.params.sectorId.toUpperCase();
    const limit = Number(req.query.limit || 10);

    const result = await pool.query(`
      SELECT *
      FROM spots
      WHERE sectorId = $1
      AND currentState = 'FREE'
      ORDER BY spotId
      LIMIT $2
    `, [sectorId, limit]);

    res.json({
      sectorId,
      limit,
      count: result.rows.length,
      spots: result.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/recommendation', async (req, res) => {
  try {
    const { fromSector } = req.query;

    if (!fromSector) {
      return res.status(400).json({
        error: 'Informe fromSector. Ex: /recommendation?fromSector=A'
      });
    }

    const result = await pool.query(`
      SELECT
        sectorId,
        COUNT(*) FILTER (WHERE currentState = 'OCCUPIED') AS occupiedCount,
        COUNT(*) FILTER (WHERE currentState = 'FREE') AS freeCount,
        COUNT(*) AS total
      FROM spots
      GROUP BY sectorId
    `);

    const sectors = result.rows;

    const from = sectors.find(
      s => s.sectorid === fromSector.toUpperCase()
    );

    if (!from) {
      return res.status(404).json({
        error: 'Setor não encontrado'
      });
    }

    const occupied = Number(from.occupiedcount);
    const total = Number(from.total);

    const occupancyRate = total === 0 ? 0 : occupied / total;

    // 🔥 REGRA: só recomenda se >= 90%
    if (occupancyRate < 0.9) {
      return res.json({
        message: `Setor ${fromSector} ainda não está lotado`,
        occupancyRate: (occupancyRate * 100).toFixed(2) + "%"
      });
    }

    // pega melhor setor
    const best = sectors
      .filter(s => s.sectorid !== fromSector.toUpperCase())
      .sort((a, b) => Number(b.freecount) - Number(a.freecount))[0];

    if (!best) {
      return res.json({
        message: 'Sem recomendação disponível'
      });
    }

    const reason = `Setor ${fromSector} com ${(occupancyRate * 100).toFixed(0)}% de ocupação; setor ${best.sectorid} possui ${best.freecount} vagas livres`;

    // salva no banco
    await pool.query(`
      INSERT INTO recommendations_log (ts, fromSector, recommendedSector, reason)
      VALUES (NOW(), $1, $2, $3)
    `, [fromSector, best.sectorid, reason]);

    res.json({
      fromSector,
      recommendedSector: best.sectorid,
      reason,
      ts: new Date().toISOString()
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/occupied-spots', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *
      FROM spots
      WHERE currentState = 'OCCUPIED'
      ORDER BY sectorId, spotId
    `);

    res.json({
      count: result.rows.length,
      spots: result.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/reports/turnover', async (req, res) => {
  try {
    const { sectorId, from, to } = req.query;

    const result = await pool.query(`
      SELECT COUNT(*) AS turnover
      FROM parking_events
      WHERE sectorId = $1
      AND state = 'OCCUPIED'
      AND ts BETWEEN $2 AND $3
    `, [sectorId, from, to]);

    res.json({
      sectorId,
      turnover: Number(result.rows[0].turnover)
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/occupied-spots', async (req, res) => {
  try {
    const { spotId } = req.body;

    if (!spotId) {
      return res.status(400).json({
        error: 'Informe o spotId. Exemplo: { "spotId": "A-01" }'
      });
    }

    const normalizedSpotId = spotId.toUpperCase();
    const sectorId = normalizedSpotId.split('-')[0];

    // 🔥 BUSCA ESTADO ATUAL
    const current = await pool.query(
      'SELECT currentState FROM spots WHERE spotId = $1',
      [normalizedSpotId]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({
        error: 'Vaga não encontrada'
      });
    }

    // 🔥 VERIFICA SE JÁ ESTÁ OCUPADA
    if (current.rows[0].currentstate === 'OCCUPIED') {
      return res.status(400).json({
        error: 'Vaga já ocupada'
      });
    }

    // 🔥 ATUALIZA
    const update = await pool.query(`
      UPDATE spots
      SET currentState = 'OCCUPIED',
          lastChangeTs = NOW()
      WHERE spotId = $1
      RETURNING *
    `, [normalizedSpotId]);

    await pool.query(`
      INSERT INTO parking_events
      (eventId, ts, sectorId, spotId, state, source)
      VALUES (gen_random_uuid(), NOW(), $1, $2, 'OCCUPIED', 'api')
    `, [sectorId, normalizedSpotId]);

    res.json({
      message: `Vaga ${normalizedSpotId} ocupada`,
      spot: update.rows[0]
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/free-spots', async (req, res) => {
  try {
    const { spotId } = req.body;

    if (!spotId) {
      return res.status(400).json({
        error: 'Informe o spotId'
      });
    }

    const normalizedSpotId = spotId.toUpperCase();
    const sectorId = normalizedSpotId.split('-')[0];

    const current = await pool.query(
      'SELECT currentState FROM spots WHERE spotId = $1',
      [normalizedSpotId]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({
        error: 'Vaga não encontrada'
      });
    }

    if (current.rows[0].currentstate === 'FREE') {
      return res.status(400).json({
        error: 'Vaga já está livre'
      });
    }

    const update = await pool.query(`
      UPDATE spots
      SET currentState = 'FREE',
          lastChangeTs = NOW()
      WHERE spotId = $1
      RETURNING *
    `, [normalizedSpotId]);

    await pool.query(`
      INSERT INTO parking_events
      (eventId, ts, sectorId, spotId, state, source)
      VALUES (gen_random_uuid(), NOW(), $1, $2, 'FREE', 'api')
    `, [sectorId, normalizedSpotId]);

    res.json({
      message: `Vaga ${normalizedSpotId} liberada`,
      spot: update.rows[0]
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/reports/turnover', async (req, res) => {
  try {
    const sectorId = req.query.sectorId?.toUpperCase();
    const { from, to } = req.query;

    if (!sectorId || !from || !to) {
      return res.status(400).json({
        error: 'Informe sectorId, from e to'
      });
    }

    const result = await pool.query(`
      SELECT COUNT(*) AS turnover
      FROM parking_events
      WHERE sectorId = $1
      AND state = 'OCCUPIED'
      AND ts BETWEEN $2 AND $3
    `, [sectorId, from, to]);

    res.json({
      sectorId,
      from,
      to,
      turnover: Number(result.rows[0].turnover)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/incidents', async (req, res) => {
  try {
    const { status } = req.query;

    let result;

    if (status) {
      result = await pool.query(`
        SELECT *
        FROM incidents
        WHERE status = $1
        ORDER BY ts DESC
      `, [status]);
    } else {
      result = await pool.query(`
        SELECT *
        FROM incidents
        ORDER BY ts DESC
      `);
    }

    res.json({
      status: status || 'all',
      count: result.rows.length,
      incidents: result.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/', (req, res) => {
  res.redirect('/api-docs');
});

app.listen(PORT, () => {
  console.log(`🚀 http://localhost:${PORT}`);
  console.log(`📜 Swagger: http://localhost:${PORT}/api-docs`);
});