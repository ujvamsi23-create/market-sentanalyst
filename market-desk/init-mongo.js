for (const [name,password] of [['identity',process.env.IDENTITY_PASS],['notebook',process.env.NOTEBOOK_PASS]]) {
  const database=db.getSiblingDB('desk_'+name);
  database.createUser({user:name,pwd:password,roles:[{role:'readWrite',db:'desk_'+name}]});
}
