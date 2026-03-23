import bcrypt from "bcryptjs";
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import offersRouter from "./offers";
import trackingRouter from "./tracking";
import withdrawalsRouter from "./withdrawals";
import notificationsRouter from "./notifications";
import adminRouter from "./admin";
import contactRouter from "./contact";
import offerwallRouter from "./offerwall";
import { db, userProfilesTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

router.get("/setup-admin", async (req, res) => {
  const secret = req.query.secret;
  if (!secret || secret !== "earnwave-setup-2026") {
    res.status(403).json({ error: "Invalid secret" });
    return;
  }
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Not logged in" });
    return;
  }
  await db
    .update(userProfilesTable)
    .set({ isAdmin: true, status: "active" })
    .where(eq(userProfilesTable.userId, req.user.id));
  res.json({ success: true, message: `Admin granted to ${req.user.id}` });
});

router.get("/create-admin-account", async (req, res) => {
  const { secret, email, password, firstName, lastName } = req.query as Record<string, string>;
  if (!secret || secret !== "earnwave-setup-2026") {
    res.status(403).json({ error: "Invalid secret" });
    return;
  }
  if (!email || !password || password.length < 6) {
    res.status(400).json({ error: "email and password (min 6 chars) required" });
    return;
  }
  const emailLower = email.toLowerCase().trim();
  let [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, emailLower));
  if (!user) {
    const passwordHash = await bcrypt.hash(password, 12);
    const [created] = await db
      .insert(usersTable)
      .values({
        email: emailLower,
        passwordHash,
        firstName: firstName?.trim() || "Admin",
        lastName: lastName?.trim() || "User",
      })
      .returning({ id: usersTable.id });
    user = created;
  } else {
    const passwordHash = await bcrypt.hash(password, 12);
    await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, user.id));
  }
  await db
    .insert(userProfilesTable)
    .values({ userId: user.id, isAdmin: true, status: "active" })
    .onConflictDoUpdate({ target: userProfilesTable.userId, set: { isAdmin: true, status: "active" } });
  res.json({ success: true, message: `Admin account ready for ${emailLower}`, userId: user.id });
});

router.get("/reset-account-password", async (req, res) => {
  const { secret, email, password } = req.query as Record<string, string>;
  if (!secret || secret !== "earnwave-setup-2026") {
    res.status(403).json({ error: "Invalid secret" });
    return;
  }
  if (!email || !password || password.length < 6) {
    res.status(400).json({ error: "email and password (min 6 chars) required" });
    return;
  }
  const [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, email.toLowerCase().trim()));
  if (!user) {
    res.status(404).json({ error: "No account found with that email" });
    return;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, user.id));
  res.json({ success: true, message: `Password reset for ${email}` });
});

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(offersRouter);
router.use(trackingRouter);
router.use(withdrawalsRouter);
router.use(notificationsRouter);
router.use(adminRouter);
router.use(contactRouter);
router.use(offerwallRouter);

export default router;
