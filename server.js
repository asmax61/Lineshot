const express = require('express');
const { Pool } = require('pg');
const path = require('path');
const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false });
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/healthz', async (req,res) => {
  try { await pool.query('SELECT 1'); res.status(200).send('ok'); }
  catch(e) { res.status(503).send('database not ready'); }
});
app.get('/api/health', async (req,res) => {
  try { await pool.query('SELECT 1'); res.json({ok:true}); }
  catch(e) { res.status(503).json({ok:false,error:'Database not ready'}); }
});
app.post('/api/orders', async (req,res) => {
  const { name, phone, email, address, items, total, notes } = req.body || {};
  if (!name || !phone || !Array.isArray(items) || !items.length) return res.status(400).json({error:'Informations obligatoires manquantes.'});
  if (items.some(i => !['Bonnet noir','Bonnet gris','Bonnet blanc'].includes(i.name) || !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 10)) return res.status(400).json({error:'Commande invalide.'});
  const calculated = items.reduce((s,i)=>s+i.qty*30,0);
  if (Number(total) !== calculated) return res.status(400).json({error:'Total invalide.'});
  try {
    const q = await pool.query('INSERT INTO orders(name,phone,email,address,items,total,notes,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,created_at', [name,phone,email||'',address||'',JSON.stringify(items),calculated,notes||'','À confirmer']);
    res.status(201).json({ok:true,orderId:q.rows[0].id,createdAt:q.rows[0].created_at});
  } catch(e) { console.error(e); res.status(500).json({error:'Impossible d’enregistrer la commande.'}); }
});
app.post('/api/admin/login', (req,res) => {
  if (!ADMIN_PASSWORD || req.body?.password !== ADMIN_PASSWORD) return res.status(401).json({error:'Code incorrect.'});
  res.json({ok:true,token:ADMIN_PASSWORD});
});
function admin(req,res,next) {
  if (!ADMIN_PASSWORD || req.headers.authorization !== 'Bearer '+ADMIN_PASSWORD) return res.status(401).json({error:'Accès refusé.'});
  next();
}
app.get('/api/admin/orders',admin,async(req,res)=>{
  try { const q=await pool.query('SELECT id,name,phone,email,address,items,total,notes,status,created_at FROM orders ORDER BY created_at DESC'); res.json(q.rows); }
  catch(e){res.status(500).json({error:'Erreur de lecture.'});}
});
app.patch('/api/admin/orders/:id',admin,async(req,res)=>{
  const allowed=['À confirmer','Confirmée','En préparation','Expédiée','Terminée','Annulée'];
  if(!allowed.includes(req.body?.status)) return res.status(400).json({error:'Statut invalide.'});
  try { const q=await pool.query('UPDATE orders SET status=$1 WHERE id=$2 RETURNING id',[req.body.status,req.params.id]); if(!q.rowCount)return res.status(404).json({error:'Commande introuvable.'}); res.json({ok:true}); }
  catch(e){res.status(500).json({error:'Erreur de mise à jour.'});}
});
app.delete('/api/admin/orders/:id',admin,async(req,res)=>{
  try { const q=await pool.query('DELETE FROM orders WHERE id=$1 RETURNING id',[req.params.id]); if(!q.rowCount)return res.status(404).json({error:'Commande introuvable.'}); res.json({ok:true}); }
  catch(e){res.status(500).json({error:'Erreur de suppression.'});}
});
(async()=>{
  await pool.query(`CREATE TABLE IF NOT EXISTS orders(
    id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL,phone TEXT NOT NULL,email TEXT,address TEXT,
    items JSONB NOT NULL,total INTEGER NOT NULL,notes TEXT,status TEXT NOT NULL DEFAULT 'À confirmer',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const port=process.env.PORT||10000;
  app.listen(port,'0.0.0.0',()=>console.log('LINE$HOT running on '+port));
})().catch(e=>{console.error('Startup failed',e);process.exit(1);});
