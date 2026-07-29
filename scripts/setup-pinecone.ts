// Creates the Pinecone index used to store review findings.
// Run once per environment: npx tsx scripts/setup-pinecone.ts

import { Pinecone } from "@pinecone-database/pinecone";

const EMBEDDING_DIMENSIONS = 1024; // matches voyage-code-3

async function main() {
  const apiKey = process.env.PINECONE_API_KEY;
  if (!apiKey) {
    console.error("Set PINECONE_API_KEY in your environment");
    process.exit(1);
  }

  const indexName = process.env.PINECONE_INDEX || "codelens-reviews";
  const pc = new Pinecone({ apiKey });

  const { indexes } = await pc.listIndexes();
  if (indexes?.some((index) => index.name === indexName)) {
    console.log(`Index "${indexName}" already exists. Nothing to do.`);
    return;
  }

  console.log(`Creating index "${indexName}"...`);
  await pc.createIndex({
    name: indexName,
    dimension: EMBEDDING_DIMENSIONS,
    metric: "cosine",
    spec: {
      serverless: {
        cloud: "aws",
        region: "us-east-1",
      },
    },
  });

  console.log(`Index "${indexName}" created. It may take a minute to become ready.`);
}

main().catch((err) => {
  console.error("Setup failed:", err);
  process.exit(1);
});
