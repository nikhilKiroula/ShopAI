import "dotenv/config";
import app from "./app.js";
import connectDB from "./config/db.js";
import { cancelExpiredUnpaidOrders } from "./utils/orderService.js";
import { backfillFinalPrices } from "./utils/pricing.js";

const PORT = process.env.PORT || 5000;

// How often unpaid ONLINE orders are checked and cancelled (stock is released)
const EXPIRY_CHECK_INTERVAL_MS = 5 * 60 * 1000;

const startExpiryJob = () => {
  const run = async () => {
    try {
      const cancelled = await cancelExpiredUnpaidOrders();

      if (cancelled > 0) {
        console.log(`Cancelled ${cancelled} unpaid online order(s)`);
      }
    } catch (error) {
      console.error("Unpaid order cleanup failed:", error.message);
    }
  };

  run();
  setInterval(run, EXPIRY_CHECK_INTERVAL_MS).unref();
};

connectDB()
  .then(async () => {
    // Fill in finalPrice for products created before discounts existed
    try {
      const updated = await backfillFinalPrices();

      if (updated > 0) {
        console.log(`Backfilled final price for ${updated} product(s)`);
      }
    } catch (error) {
      console.error("Final price backfill failed:", error.message);
    }

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });

    startExpiryJob();
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  });
