'use strict';
const path = require('node:path');
const fs = require('node:fs');

async function openStore(name) {
  const root = process.env.DESK_PRIVATE;
  if (!root) throw Error('Private data directory is required');
  if (process.env.DESK_DB === 'mongo') {
    const { MongoClient } = require('mongodb');
    const port = Number(process.env.DESK_MONGO_PORT);
    const dbname = 'desk_' + name;
    const secret = encodeURIComponent(process.env.DESK_DB_PASSWORD);
    const client = new MongoClient('mongodb://' + name + ':' + secret + '@127.0.0.1:' + port + '/' + dbname, {serverSelectionTimeoutMS:15000});
    await client.connect();
    const collection = client.db(dbname).collection('records');
    return {
      get: async key => (await collection.findOne({_id:key}))?.value,
      put: (key,value) => collection.replaceOne({_id:key},{_id:key,value},{upsert:true}),
      remove: key => collection.deleteOne({_id:key}),
      prune: () => collection.deleteMany({expires:{$lt:Date.now()}}),
      expiring: (key,value,expires) => collection.replaceOne({_id:key},{_id:key,value,expires},{upsert:true}),
      close: () => client.close()
    };
  }
  if (process.env.DESK_DB !== 'sqlite') throw Error('Unknown database');
  const {DatabaseSync} = require('node:sqlite');
  const dir = path.join(root,'sqlite');fs.mkdirSync(dir,{recursive:true});
  const db = new DatabaseSync(path.join(dir,name+'.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER);');
  const select = db.prepare('SELECT value FROM records WHERE id=?');
  const write = db.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,expires=excluded.expires');
  return {
    get: key => {const row=select.get(key);return row?JSON.parse(row.value):undefined;},
    put: (key,value) => write.run(key,JSON.stringify(value),null),
    expiring: (key,value,expires) => write.run(key,JSON.stringify(value),expires),
    remove: key => db.prepare('DELETE FROM records WHERE id=?').run(key),
    prune: () => db.prepare('DELETE FROM records WHERE expires < ?').run(Date.now()),
    close: () => db.close()
  };
}
module.exports={openStore};
