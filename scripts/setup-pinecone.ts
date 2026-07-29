// scripts/setup-pinecone.ts
// Run with: npx tsx scripts/setup-pinecone.ts
//
// Creates the Pinecone index for storing review findings.
// Only needs to run once per environment.

import { Pinecone } from "@pinecone-database/pinecone";

async function main() {
  const apiKey = process.env.PINECONE_API_KEY;
  if (!apiKey) {
    console.error("Set PINECONE_API_KEY in your environment");
    process.exit(1);
  }

  const indexName = process.env.PINECONE_INDEX || "codelens-reviews";
  const pc = new Pinecone({ apiKey });

  // Check if index already exists
  const existing = await pc.listIndexes();
  const exists = existing.indexes?.some((idx) => idx.name === indexName);

  if (exists) {
    console.log(`Index "${indexName}" already exists. Nothing to do.`);
    return;
  }

  console.log(`Creating index "${indexName}"...`);
  await pc.createIndex({
    name: indexName,
    dimension: 1024, // matches voyage-code-3 output dimension
    metric: "cosine",
    spec: {
      serverless: {
        cloud: "aws",
        region: "us-east-1",
      },
    },
  });

  console.log(`Index "${indexName}" created successfully.`);
  console.log("It may take a minute to become ready.");
}

main().catch((err) => {
  console.error("Setup failed:", err);
  process.exit(1);
});