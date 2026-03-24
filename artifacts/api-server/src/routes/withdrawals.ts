import { Router, type IRouter, type Request, type Response } from "express";
import { db, withdrawalsTable, userProfilesTable, notificationsTable } from "@workspace/db";
import { eq, count, desc, sql, and, gte } from "drizzle-orm";

const router: IRouter = Router();
const MIN_WITHDRAWAL = 5;
const DAILY_LIMIT = 500;

router.get("/withdrawals", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;

  const [items, [{ value: total }]] = await Promise.all([
    db.select().from(withdrawalsTable).where(eq(withdrawalsTable.userId, userId)).orderBy(desc(withdrawalsTable.createdAt)),
    db.select({ value: count() }).from(withdrawalsTable).where(eq(withdrawalsTable.userId, userId)),
  ]);

  res.json({ items: items.map(formatWithdrawal), total });
});

router.post("/withdrawals", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;
  const { amount, method, address } = req.body;

  if (!amount || !method || !address) {
    res.status(400).json({ error: "Amount, method, and address are required" });
    return;
  }

  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < MIN_WITHDRAWAL) {
    res.status(400).json({ error: `Minimum withdrawal amount is $${MIN_WITHDRAWAL}` });
    return;
  }

  // Daily withdrawal limit check
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayWithdrawals = await db
    .select({ total: sql<number>`COALESCE(SUM(CAST(${withdrawalsTable.amount} AS NUMERIC)), 0)` })
    .from(withdrawalsTable)
    .where(and(
      eq(withdrawalsTable.userId, userId),
      gte(withdrawalsTable.createdAt, startOfDay),
    ));
  const todayTotal = parseFloat(String(todayWithdrawals[0]?.total ?? 0));
  if (todayTotal + parsedAmount > DAILY_LIMIT) {
    const remaining = Math.max(0, DAILY_LIMIT - todayTotal).toFixed(2);
    res.status(429).json({ error: `Daily withdrawal limit of $${DAILY_LIMIT} reached. Remaining today: $${remaining}` });
    return;
  }

  const validMethods = ["paypal", "crypto_usdt_trc20", "crypto_usdt_bep20", "binance", "cwallet", "visa_gift_card"];
  if (!validMethods.includes(method)) {
    res.status(400).json({ error: "Invalid withdrawal method" });
    return;
  }

  let withdrawal: typeof withdrawalsTable.$inferSelect;
  try {
    withdrawal = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} - ${parsedAmount}`,
          totalWithdrawn: sql`${userProfilesTable.totalWithdrawn} + ${parsedAmount}`,
        })
        .where(
          sql`${userProfilesTable.userId} = ${userId} AND CAST(${userProfilesTable.balance} AS NUMERIC) >= ${parsedAmount}`
        )
        .returning();

      if (!updated) {
        throw new Error("INSUFFICIENT_BALANCE");
      }

      const [w] = await tx
        .insert(withdrawalsTable)
        .values({ userId, amount: String(parsedAmount), method, address, status: "pending" })
        .returning();

      return w!;
    });
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT_BALANCE") {
      res.status(400).json({ error: "Insufficient balance" });
    } else {
      res.status(500).json({ error: "Withdrawal failed" });
    }
    return;
  }

  await db.insert(notificationsTable).values({
    userId,
    title: "Withdrawal Request Submitted",
    message: `Your withdrawal of $${parsedAmount.toFixed(2)} via ${method.replace(/_/g, " ")} is pending approval.`,
    type: "info",
  });

  res.status(201).json(formatWithdrawal(withdrawal));
});

function formatWithdrawal(w: typeof withdrawalsTable.$inferSelect) {
  return {
    id: w.id,
    userId: w.userId,
    amount: parseFloat(String(w.amount)),
    method: w.method,
    address: w.address,
    status: w.status,
    adminNote: w.adminNote,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

export default router;
