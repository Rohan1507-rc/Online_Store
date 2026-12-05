import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, applyDueScheduledPrices } from './db.js';
import { seedIfEmpty, syncAssetImages, ensureDefaultRiderLinked } from './seed.js';
import { startHourlyInventoryScheduler } from './inventoryAi.js';
import { attachUser } from './auth.js';
import authRoutes from './routes/authRoutes.js';
import catalogRoutes from './routes/catalogRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import pricingRoutes from './routes/pricingRoutes.js';
import supportRoutes from './routes/supportRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import hrRoutes from './routes/hrRoutes.js';

export function createApp() {
  const db = getDb();
  seedIfEmpty();
  syncAssetImages();
  ensureDefaultRiderLinked();
  applyDueScheduledPrices(db);
  startHourlyInventoryScheduler();

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/assets', express.static(path.resolve(process.cwd(), 'public/assets')));
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  app.use(attachUser);

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'Sudhir Super Shop API', time: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api', cartRoutes);
  app.use('/api', orderRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/pricing', pricingRoutes);
  app.use('/api', supportRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/hr', hrRoutes);

  // Error handler
  app.use((err, req, res, next) => {
    if (err) {
      return res.status(err.status || 400).json({ error: err.message || 'Request failed.' });
    }
    return next();
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found.' });
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const PORT = Number(process.env.PORT || 3000);
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Sudhir Super Shop server running at http://localhost:${PORT}`);
  });
}
