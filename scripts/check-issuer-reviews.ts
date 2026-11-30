import { issuerReviewStatus } from "../src/lib/asset-identity";

const reviews = issuerReviewStatus();
for (const { review, status } of reviews) {
  console.log(`${review.id} · ${status} · expires ${review.expiresAt}`);
}

const needsReview = reviews.filter(review => review.status !== "current");
if (needsReview.length) {
  const count = needsReview.length;
  console.warn(`${count} issuer ${count === 1 ? "review needs" : "reviews need"} fresh first-party evidence.`);
  process.exitCode = 1;
}
