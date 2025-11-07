const express = require('express');
const cors = require('cors');
const { MongoClient, ObjectId } = require('mongodb');
require('dotenv').config();

const app = express();

// MongoDB Connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = process.env.DB_NAME || 'whiteboard';

let db;
let pagesCol;
let metaCol;

const connectDB = async () => {
  try {
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    console.log('✅ Connected to MongoDB');

    db = client.db(DB_NAME);
    pagesCol = db.collection('pages');
    metaCol = db.collection('metadata');

    // Create indexes for better performance
    await pagesCol.createIndex({ id: 1 });
    await metaCol.createIndex({ key: 1 });

    // Initialize metadata if it doesn't exist
    const existingMeta = await metaCol.findOne({ key: 'metadata' });
    if (!existingMeta) {
      await metaCol.insertOne({
        key: 'metadata',
        lastModified: new Date().toISOString(),
        version: '1.0.0'
      });
    }

    // Create a default page if no pages exist
    const pageCount = await pagesCol.countDocuments();
    if (pageCount === 0) {
      await pagesCol.insertOne({
        id: `page_${Date.now()}`,
        name: 'Project 1',
        shapes: []
      });
    }

    return client;
  } catch (error) {
    console.error('❌ MongoDB connection failed:', error);
    throw error;
  }
};

// Middleware
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:3000',
    'https://whiteboard-k92o.vercel.app',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

// ==================== PAGES ENDPOINTS ====================

// GET all pages
app.get('/api/pages', async (req, res) => {
  try {
    const pages = await pagesCol.find().toArray();
    res.json({
      success: true,
      data: pages
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to read pages' });
  }
});

// POST create a new page
app.post('/api/pages', async (req, res) => {
  try {
    const { name } = req.body;
    const count = await pagesCol.countDocuments();
    const newPage = {
      id: `page_${Date.now()}`,
      name: name || `Project ${count + 1}`,
      shapes: []
    };

    const result = await pagesCol.insertOne(newPage);
    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.status(201).json({ success: true, data: newPage });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to create page' });
  }
});

// PUT update a page name
app.put('/api/pages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    const result = await pagesCol.findOneAndUpdate(
      { id },
      { $set: { name } },
      { returnDocument: 'after' }
    );

    if (!result.value) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.json({ success: true, data: result.value });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to update page' });
  }
});

// DELETE a page
app.delete('/api/pages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const total = await pagesCol.countDocuments();

    if (total <= 1) {
      return res.status(400).json({ success: false, error: 'Cannot delete the last page' });
    }

    const page = await pagesCol.findOne({ id });
    if (!page) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    await pagesCol.deleteOne({ id });
    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.json({ success: true, data: page });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to delete page' });
  }
});

// ==================== SHAPES ENDPOINTS ====================

// GET all shapes (optionally filter by pageId)
app.get('/api/shapes', async (req, res) => {
  try {
    const { pageId } = req.query;

    if (pageId) {
      const page = await pagesCol.findOne({ id: pageId });
      if (!page) {
        return res.status(404).json({ success: false, error: 'Page not found' });
      }
      return res.json({ success: true, data: page.shapes || [] });
    }

    const pages = await pagesCol.find().toArray();
    const allShapes = pages.flatMap(p => p.shapes || []);
    res.json({ success: true, data: allShapes });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to read shapes' });
  }
});

// POST add a new shape
app.post('/api/shapes', async (req, res) => {
  try {
    const shapeData = req.body;

    if (!shapeData.type || !shapeData.pageId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: type and pageId'
      });
    }

    const page = await pagesCol.findOne({ id: shapeData.pageId });
    if (!page) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    const newShape = {
      id: shapeData.id || `shape_${Date.now()}`,
      type: shapeData.type,
      x: shapeData.x || 0,
      y: shapeData.y || 0,
      width: shapeData.width,
      height: shapeData.height,
      rotation: shapeData.rotation || 0,
      color: shapeData.color || '#000000',
      fontSize: shapeData.fontSize,
      fontFamily: shapeData.fontFamily,
      content: shapeData.content,
      pageId: shapeData.pageId,
      points: shapeData.points,
      endX: shapeData.endX,
      endY: shapeData.endY,
      createdAt: new Date().toISOString()
    };

    await pagesCol.updateOne(
      { id: shapeData.pageId },
      { $push: { shapes: newShape } }
    );

    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.status(201).json({ success: true, data: newShape });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to create shape' });
  }
});

// PUT update a shape
app.put('/api/shapes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const page = await pagesCol.findOne({ 'shapes.id': id });
    if (!page) {
      return res.status(404).json({ success: false, error: 'Shape not found' });
    }

    const existing = page.shapes.find(s => s.id === id);
    const updatedShape = {
      ...existing,
      ...updateData,
      id,
      updatedAt: new Date().toISOString()
    };

    await pagesCol.updateOne(
      { 'shapes.id': id },
      { $set: { 'shapes.$': updatedShape } }
    );

    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.json({ success: true, data: updatedShape });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to update shape' });
  }
});

// DELETE a shape
app.delete('/api/shapes/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const page = await pagesCol.findOne({ 'shapes.id': id });
    if (!page) {
      return res.status(404).json({ success: false, error: 'Shape not found' });
    }

    const shape = page.shapes.find(s => s.id === id);

    await pagesCol.updateOne(
      { id: page.id },
      { $pull: { shapes: { id } } }
    );

    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.json({ success: true, data: shape });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to delete shape' });
  }
});

// ==================== BULK OPERATIONS ====================

// POST bulk add multiple shapes
app.post('/api/shapes/bulk', async (req, res) => {
  try {
    const { shapes, pageId } = req.body;

    if (!Array.isArray(shapes) || !pageId) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request: shapes must be an array and pageId is required'
      });
    }

    const page = await pagesCol.findOne({ id: pageId });
    if (!page) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    const newShapes = shapes.map(shapeData => ({
      id: shapeData.id || `shape_${Date.now()}_${Math.random()}`,
      type: shapeData.type,
      x: shapeData.x || 0,
      y: shapeData.y || 0,
      width: shapeData.width,
      height: shapeData.height,
      rotation: shapeData.rotation || 0,
      color: shapeData.color || '#000000',
      fontSize: shapeData.fontSize,
      fontFamily: shapeData.fontFamily,
      content: shapeData.content,
      pageId,
      points: shapeData.points,
      endX: shapeData.endX,
      endY: shapeData.endY,
      createdAt: new Date().toISOString()
    }));

    await pagesCol.updateOne(
      { id: pageId },
      { $push: { shapes: { $each: newShapes } } }
    );

    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.status(201).json({ success: true, data: newShapes });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to bulk create shapes' });
  }
});

// DELETE all shapes on a page
app.delete('/api/shapes/page/:pageId', async (req, res) => {
  try {
    const { pageId } = req.params;

    const page = await pagesCol.findOne({ id: pageId });
    if (!page) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    const deletedCount = (page.shapes || []).length;

    await pagesCol.updateOne(
      { id: pageId },
      { $set: { shapes: [] } }
    );

    await metaCol.updateOne(
      { key: 'metadata' },
      { $set: { lastModified: new Date().toISOString() } }
    );

    res.json({
      success: true,
      message: `Deleted ${deletedCount} shapes`,
      data: { deletedCount }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to clear page shapes' });
  }
});

// ==================== UTILITY ENDPOINTS ====================

// GET health check
app.get('/api/health', async (req, res) => {
  try {
    const pages = await pagesCol.find().toArray();
    const meta = await metaCol.findOne({ key: 'metadata' }) || {
      lastModified: new Date().toISOString(),
      version: '1.0.0'
    };

    res.json({
      success: true,
      message: 'Whiteboard API is running',
      timestamp: new Date().toISOString(),
      stats: {
        totalPages: pages.length,
        totalShapes: pages.reduce((s, p) => s + ((p.shapes || []).length), 0),
        lastModified: meta.lastModified,
        databaseVersion: meta.version
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Health check failed' });
  }
});

// POST reset all data
app.post('/api/reset', async (req, res) => {
  try {
    await pagesCol.deleteMany({});
    await pagesCol.insertOne({
      id: `page_${Date.now()}`,
      name: 'Project 1',
      shapes: []
    });

    await metaCol.updateOne(
      { key: 'metadata' },
      {
        $set: {
          lastModified: new Date().toISOString(),
          version: '1.0.0'
        }
      },
      { upsert: true }
    );

    res.json({ success: true, message: 'All data has been reset' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to reset data' });
  }
});

// GET database backup (download JSON)
app.get('/api/backup', async (req, res) => {
  try {
    const pages = await pagesCol.find().toArray();
    const meta = await metaCol.findOne({ key: 'metadata' }) || {
      lastModified: new Date().toISOString(),
      version: '1.0.0'
    };

    const backup = { pages, metadata: meta };
    const timestamp = new Date().toISOString().replace(/:/g, '-');

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="whiteboard-backup-${timestamp}.json"`);
    res.json(backup);
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to create backup' });
  }
});

// POST restore from backup
app.post('/api/restore', async (req, res) => {
  try {
    const backupData = req.body;

    if (!backupData.pages || !Array.isArray(backupData.pages)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid backup data structure'
      });
    }

    await pagesCol.deleteMany({});
    if (backupData.pages.length > 0) {
      await pagesCol.insertMany(backupData.pages);
    }

    if (backupData.metadata) {
      await metaCol.updateOne(
        { key: 'metadata' },
        { $set: backupData.metadata },
        { upsert: true }
      );
    }

    res.json({
      success: true,
      message: 'Data restored successfully',
      data: { pagesRestored: backupData.pages.length }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Failed to restore backup' });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Route not found'
  });
});

// Start server
const PORT = process.env.PORT || 3001;

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`🚀 Whiteboard API server running on port ${PORT}`);
      console.log(`📍 Health check: http://localhost:${PORT}/api/health`);
      console.log(`📦 Using MongoDB: ${MONGODB_URI}/${DB_NAME}`);
    });
  })
  .catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });

module.exports = app;
