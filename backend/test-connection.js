const mongoose = require("mongoose");
require("dotenv").config();

async function findReplicaSet() {
  const hosts = [
    "ac-dplnrwk-shard-00-01.fq061p5.mongodb.net:27017",
    "ac-dplnrwk-shard-00-02.fq061p5.mongodb.net:27017",
  ];

  for (const host of hosts) {
    console.log(`\nTesting direct connection to ${host}...`);
    const uri = `mongodb://neetu_user:Neetu12345@${host}/committeehub?ssl=true&authSource=admin&directConnection=true`;

    try {
      const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 6000 });
      console.log(`>>> CONNECTED TO: ${host}!`);
      
      const adminDb = conn.connection.db.admin();
      const hello = await adminDb.command({ hello: 1 });
      console.log("\n=======================================================");
      console.log("EXACT CLUSTER TOPOLOGY DISCOVERED FROM ATLAS:");
      console.log("Replica Set Name:", hello.setName);
      console.log("Primary Host:    ", hello.primary);
      console.log("All Hosts:       ", hello.hosts);
      console.log("=======================================================\n");

      const workingDirectURI = `mongodb://neetu_user:Neetu12345@${hello.hosts.join(",")}/committeehub?ssl=true&replicaSet=${hello.setName}&authSource=admin&retryWrites=true&w=majority`;
      console.log("PERFECT WORKING URI:\n" + workingDirectURI);

      const fs = require("fs");
      const path = require("path");
      const envPath = path.join(__dirname, ".env");
      let envContent = fs.readFileSync(envPath, "utf8");
      envContent = envContent.replace(/MONGO_URI=.*/, `MONGO_URI=${workingDirectURI}`);
      fs.writeFileSync(envPath, envContent, "utf8");
      console.log("\n[SUCCESS] Automatically updated backend/.env with the exact working URI!");

      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.log(`Failed on ${host}: ${err.message}`);
    }
  }

  process.exit(1);
}

findReplicaSet();
