import { Router, type IRouter, type Request, type Response } from "express";
import { createHmac } from "crypto";
import { db, userProfilesTable, notificationsTable, conversionsTable, platformSettingsTable, offerwallNetworksTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function p(raw: Record<string, string>, key: string): string | undefined {
  return raw[key] || raw[key.toUpperCase()] || raw[key.toLowerCase()] || undefined;
}

router.get("/offerwall/status", (_req: Request, res: Response) => {
  res.json({
    flexwall: !!process.env.FLEXWALL_API_KEY,
    playtime: !!process.env.PLAYTIME_APP_ID,
    adtowall: !!(process.env.ADTOWALL_WALL_ID && process.env.ADTOWALL_API_KEY),
    zadfly: !!process.env.ZADFLY_API_KEY,
  });
});

router.get("/offerwall/zadfly-url", (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const apiKey = process.env.ZADFLY_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: "Zadfly not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://zadfly.com/offer/${apiKey}/${userId}`;
  res.json({ url });
});

router.get("/offerwall/adtowall-url", (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const wallId = process.env.ADTOWALL_WALL_ID;
  const apiKey = process.env.ADTOWALL_API_KEY;
  if (!wallId || !apiKey) {
    res.status(503).json({ error: "AdTowall not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://adtowall.com/${wallId}/${userId}`;
  res.json({ url });
});

router.get("/offerwall/playtime-url", (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = process.env.PLAYTIME_APP_ID;
  if (!appId) {
    res.status(503).json({ error: "Playtime Ads not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://web.playtimeads.com/index.php?app_id=${appId}&user_id=${userId}`;
  res.json({ url });
});

router.get("/offerwall/flexwall-url", (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const apiKey = process.env.FLEXWALL_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: "FlexWall not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://flexwall.net/iframe?app_id=${apiKey}&user_id=${userId}`;
  res.json({ url });
});

router.get("/postback/flexwall", async (req: Request, res: Response) => {
  const apiKey = process.env.FLEXWALL_API_KEY;

  const raw = req.query as Record<string, string>;
  const user_id = p(raw, "user_id");
  const payout = p(raw, "payout");
  const offer_name = p(raw, "offer_name");
  const TXID = p(raw, "TXID");
  const amount = p(raw, "amount");
  const user_ip = p(raw, "user_ip");

  if (!user_id || !TXID || !payout) {
    res.status(400).json({ success: false, message: "Missing required parameters" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["flexwall"] === "number" ? rates["flexwall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, `fw_${TXID}`));

      if (existing) {
        return { duplicate: true };
      }

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) {
        return { notFound: true };
      }

      await tx.insert(conversionsTable).values({
        clickId: `fw_${TXID}`,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "flexwall", offer_name, amount, user_ip, TXID },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a FlexWall offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }

    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    logger.info({ user_id, payoutAmount, TXID, offer_name }, "FlexWall conversion credited");
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, TXID }, "FlexWall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

router.get("/postback/playtime", async (req: Request, res: Response) => {
  const secretKey = process.env.PLAYTIME_SECRET_KEY;

  const raw = req.query as Record<string, string>;

  // Playtime prefixes "TEST_" to IDs during callback testing — strip it
  const user_id = (p(raw, "user_id") ?? "").replace(/^TEST_/i, "");
  const offer_id = (p(raw, "offer_id") ?? "").replace(/^TEST_/i, "");
  const payout = p(raw, "payout");
  const amount = p(raw, "amount");
  const signature = p(raw, "signature");
  const eventType = p(raw, "event");

  if (!user_id || !offer_id || (!payout && !amount)) {
    res.status(400).json({ success: false, message: "Missing required parameters" });
    return;
  }

  // Signature verification using HMAC-SHA1 (Playtime's algorithm)
  if (secretKey) {
    if (!signature) {
      logger.warn({ user_id, offer_id }, "Playtime postback missing signature — rejecting");
      res.status(403).json({ success: false, message: "Missing signature" });
      return;
    }
    const payloadA = `${user_id}${offer_id}${payout ?? amount}`;
    const payloadB = `${offer_id}${user_id}${payout ?? amount}`;
    const hashA = createHmac("sha1", secretKey).update(payloadA).digest("hex");
    const hashB = createHmac("sha1", secretKey).update(payloadB).digest("hex");
    if (signature !== hashA && signature !== hashB) {
      logger.warn({ user_id, offer_id, signature }, "Playtime postback signature invalid — rejecting");
      res.status(403).json({ success: false, message: "Invalid signature" });
      return;
    }
    logger.info({ user_id, offer_id }, "Playtime postback signature verified");
  }

  const rawPayout = parseFloat(payout ?? amount ?? "0");
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["playtime"] === "number" ? rates["playtime"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `pt_${user_id}_${offer_id}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) {
        return { duplicate: true };
      }

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) {
        return { notFound: true };
      }

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "playtime", offer_id, payout, amount, event: eventType },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from a Playtime offer`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }

    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    logger.info({ user_id, payoutAmount, offer_id, event: eventType }, "Playtime conversion credited");
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, offer_id }, "Playtime postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

router.get("/postback/adtowall", async (req: Request, res: Response) => {
  const raw = req.query as Record<string, string>;
  const user_id = p(raw, "sub3");
  const revenue = p(raw, "revenue");
  const payout_amount = p(raw, "payout_amount");
  const transaction_id = p(raw, "transaction_id");
  const conversion_id = p(raw, "conversion_id");
  const eventName = p(raw, "event");

  const resolvedPayout = revenue ?? payout_amount;

  if (!user_id || !transaction_id || !resolvedPayout) {
    res.status(400).json({ success: false, message: "Missing required parameters" });
    return;
  }

  const rawPayout = parseFloat(resolvedPayout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["adtowall"] === "number" ? rates["adtowall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `atw_${transaction_id}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "adtowall", transaction_id, conversion_id, event: eventName },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from an AdTowall offer`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    logger.info({ user_id, payoutAmount, transaction_id }, "AdTowall conversion credited");
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, transaction_id }, "AdTowall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

router.get("/postback/zadfly", async (req: Request, res: Response) => {
  const raw = req.query as Record<string, string>;
  const user_id = p(raw, "user_id");
  const payout = p(raw, "payout");
  const txid = p(raw, "TXID");
  const offer_name = p(raw, "offer_name");
  const offer_id = p(raw, "offer_id");
  const status = p(raw, "status");
  const user_ip = p(raw, "user_ip");
  const country = p(raw, "country");
  const device = p(raw, "device");

  if (!user_id || !txid || !payout) {
    res.status(400).json({ success: false, message: "Missing required parameters" });
    return;
  }

  // STATUS: "1" = credit, "2" = debit — only process credits
  if (status && status !== "1") {
    logger.info({ user_id, txid, status }, "Zadfly postback skipped — non-credit status");
    res.json({ success: true, message: "Ignored non-credit event" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["zadfly"] === "number" ? rates["zadfly"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `zf_${txid}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "zadfly", offer_name, offer_id, txid, user_ip, country, device },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a Zadfly offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    logger.info({ user_id, payoutAmount, txid, offer_name, country }, "Zadfly conversion credited");
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, txid }, "Zadfly postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

// ── Dynamic / custom networks ────────────────────────────────────────────────

router.get("/offerwall/networks", async (_req: Request, res: Response) => {
  const networks = await db
    .select({
      id: offerwallNetworksTable.id,
      key: offerwallNetworksTable.key,
      name: offerwallNetworksTable.name,
      logoData: offerwallNetworksTable.logoData,
      accentColor: offerwallNetworksTable.accentColor,
      isActive: offerwallNetworksTable.isActive,
    })
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.isActive, true))
    .orderBy(offerwallNetworksTable.sortOrder, offerwallNetworksTable.createdAt);
  res.json(networks);
});

router.get("/offerwall/custom/:key/url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const { key } = req.params;
  const [network] = await db
    .select()
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.key, key));

  if (!network || !network.isActive) {
    res.status(404).json({ error: "Network not found" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = network.iframeUrlTemplate
    .replace(/\{userId\}/gi, userId)
    .replace(/\{apiKey\}/gi, network.apiKey ?? "")
    .replace(/\{user_id\}/gi, userId);

  res.json({ url });
});

router.get("/postback/custom/:key", async (req: Request, res: Response) => {
  const { key } = req.params;
  const raw = req.query as Record<string, string>;

  const user_id = p(raw, "user_id");
  const payout = p(raw, "payout");
  const txid = p(raw, "txid") || p(raw, "TXID") || p(raw, "transaction_id");

  if (!user_id || !txid || !payout) {
    res.status(400).json({ success: false, message: "Missing required parameters: user_id, payout, txid" });
    return;
  }

  const [network] = await db
    .select()
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.key, key));

  if (!network) {
    res.status(404).json({ success: false, message: "Network not found" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates[key] === "number" ? rates[key] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `custom_${key}_${txid}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: key, txid, ...raw },
      }).onConflictDoNothing();

      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
        totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
      }).where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from a ${network.name} offer`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    logger.info({ user_id, payoutAmount, txid, key }, "Custom network conversion credited");
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, txid, key }, "Custom network postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

router.get("/postback/adtogame", async (req: Request, res: Response) => {
  const {
    user_id,
    payout_usd,
    transaction_id,
    offer_id: atgOfferId,
    offer_name,
    conversion_id,
    geo,
  } = req.query as Record<string, string>;

  if (!user_id || !transaction_id || !payout_usd) {
    res.status(400).json({ success: false, message: "Missing required parameters" });
    return;
  }

  const rawPayout = parseFloat(payout_usd);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["adtogame"] === "number" ? rates["adtogame"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `atg_${transaction_id}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) {
        return { duplicate: true };
      }

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) {
        return { notFound: true };
      }

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "adtogame", offer_name, offer_id: atgOfferId, transaction_id, conversion_id, geo },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "an AdTogame offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }

    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    logger.info({ user_id, payoutAmount, transaction_id, offer_name, geo }, "AdTogame conversion credited");
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, transaction_id }, "AdTogame postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

export default router;
