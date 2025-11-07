// Simple MongoDB connectivity test
require('dotenv').config();
const { MongoClient } = require('mongodb');

const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const dbName = process.env.DB_NAME || 'whiteboard';

(async function(){
  const client = new MongoClient(uri);
  try{
    console.log('Connecting to', uri);
    await client.connect();
    console.log('Connected to MongoDB');
    const db = client.db(dbName);
    const pagesCol = db.collection('pages');
    const count = await pagesCol.countDocuments();
    console.log(`pages collection count: ${count}`);
    const one = await pagesCol.findOne() || null;
    console.log('one document sample:', one);
    process.exit(0);
  }catch(err){
    console.error('Connection error:', err && err.message ? err.message : err);
    process.exit(2);
  }finally{
    try{ await client.close(); }catch(e){}
  }
})();
