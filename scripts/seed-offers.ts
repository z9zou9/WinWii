import { db, offersTable } from "@workspace/db";

const offers = [
  {
    title: "Download Coin Master & Reach Level 20",
    description: "Download Coin Master for free and reach village level 20 to earn your reward. Spin the wheel, build your village, and attack friends!",
    category: "games",
    payout: "4.50",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Coin+Master",
    offerUrl: "https://example.com/offer/coin-master",
    difficulty: "easy",
    estimatedTime: "2-3 hours",
    isActive: true,
  },
  {
    title: "Complete SurveyJunkie Registration",
    description: "Sign up for SurveyJunkie and complete your profile to start earning. Verify your email and complete the welcome survey.",
    category: "surveys",
    payout: "1.25",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Survey+Junkie",
    offerUrl: "https://example.com/offer/surveyjunkie",
    difficulty: "easy",
    estimatedTime: "10 minutes",
    isActive: true,
  },
  {
    title: "RAID: Shadow Legends - Reach Stage 20",
    description: "Download RAID: Shadow Legends and reach campaign stage 20 in chapter 1. Build your team of champions and dominate!",
    category: "games",
    payout: "8.00",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=RAID+Legends",
    offerUrl: "https://example.com/offer/raid-shadow",
    difficulty: "medium",
    estimatedTime: "3-5 hours",
    isActive: true,
  },
  {
    title: "Sign Up for Robinhood & Fund Account",
    description: "Create a Robinhood account, complete identity verification, and fund your account with at least $1 to get your free stock reward.",
    category: "finance",
    payout: "15.00",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Robinhood",
    offerUrl: "https://example.com/offer/robinhood",
    difficulty: "medium",
    estimatedTime: "15 minutes",
    isActive: true,
  },
  {
    title: "Hulu Free Trial Sign Up",
    description: "Start your free Hulu trial. No credit card required for the ad-supported plan. Just sign up and start streaming!",
    category: "apps",
    payout: "2.00",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Hulu",
    offerUrl: "https://example.com/offer/hulu",
    difficulty: "easy",
    estimatedTime: "5 minutes",
    isActive: true,
  },
  {
    title: "Amazon Shopping Survey",
    description: "Complete this 15-minute survey about your Amazon shopping habits and preferences. Must be a US resident to qualify.",
    category: "surveys",
    payout: "3.00",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Amazon+Survey",
    offerUrl: "https://example.com/offer/amazon-survey",
    difficulty: "easy",
    estimatedTime: "15 minutes",
    isActive: true,
  },
  {
    title: "Clash of Clans - Town Hall Level 8",
    description: "Download Clash of Clans and upgrade your Town Hall to level 8. Build your base, train your army and clash!",
    category: "games",
    payout: "12.00",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Clash+of+Clans",
    offerUrl: "https://example.com/offer/clash-of-clans",
    difficulty: "hard",
    estimatedTime: "10-15 hours",
    isActive: true,
  },
  {
    title: "Download & Play Subway Surfers",
    description: "Download Subway Surfers and run 1,000 meters in a single run to complete this offer. A classic mobile game!",
    category: "games",
    payout: "0.75",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Subway+Surfers",
    offerUrl: "https://example.com/offer/subway-surfers",
    difficulty: "easy",
    estimatedTime: "5 minutes",
    isActive: true,
  },
  {
    title: "Netflix Premium Trial",
    description: "Start your Netflix Premium trial today and enjoy unlimited streaming in 4K Ultra HD on all your devices.",
    category: "apps",
    payout: "5.50",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Netflix",
    offerUrl: "https://example.com/offer/netflix",
    difficulty: "easy",
    estimatedTime: "5 minutes",
    isActive: true,
  },
  {
    title: "Healthcare Survey - Earn Big!",
    description: "Share your healthcare experience in this comprehensive 20-minute survey. Must be 18+ and a US resident.",
    category: "surveys",
    payout: "6.00",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Health+Survey",
    offerUrl: "https://example.com/offer/health-survey",
    difficulty: "medium",
    estimatedTime: "20 minutes",
    isActive: true,
  },
  {
    title: "Shopify Store Setup",
    description: "Create a free Shopify store and complete your store setup including adding a product. Earn while learning e-commerce!",
    category: "apps",
    payout: "7.50",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Shopify",
    offerUrl: "https://example.com/offer/shopify",
    difficulty: "medium",
    estimatedTime: "30 minutes",
    isActive: true,
  },
  {
    title: "Evony: The King's Return - Level 15",
    description: "Download Evony and build your city to level 15. An epic strategy game with millions of players worldwide.",
    category: "games",
    payout: "9.50",
    imageUrl: "https://placehold.co/400x300/1e293b/10b981?text=Evony",
    offerUrl: "https://example.com/offer/evony",
    difficulty: "hard",
    estimatedTime: "8-12 hours",
    isActive: true,
  },
];

async function seed() {
  console.log("Seeding offers...");
  
  const result = await db
    .insert(offersTable)
    .values(offers)
    .onConflictDoNothing()
    .returning({ id: offersTable.id });

  console.log(`Inserted ${result.length} offers successfully!`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
