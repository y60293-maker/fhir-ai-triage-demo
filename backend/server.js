import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import triageRouter from './routes/triage.js';
import cdsHooksRouter from './routes/cds-hooks.js';
import smartRouter from './routes/smart.js';
import patientsRouter from './routes/patients.js';


const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Healthcare AI Triage Backend Running' });
});

app.use('/api/triage', triageRouter);
app.use('/', cdsHooksRouter);
app.use('/api/smart', smartRouter);
app.use('/api/patients', patientsRouter);

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});