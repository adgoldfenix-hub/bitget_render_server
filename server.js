require("dotenv").config();
const express = require("express");
const bodyParser = require("body-parser");
const axios = require("axios");
const crypto = require("crypto");

const app = express();
app.use(bodyParser.json());

// === Clés API Bitget ===
const API_KEY = process.env.BITGET_API_KEY;
const API_SECRET = process.env.BITGET_API_SECRET;
const PASSPHRASE = process.env.BITGET_PASSPHRASE;

// === URL BASE ===
const BASE_URL = "https://api.bitget.com";

// === Signature V2 Bitget (base64) ===
function getSignature(timestamp, method, endpoint, body = "") {
  const preHash = timestamp + method.toUpperCase() + endpoint + body;
  return crypto.createHmac("sha256", API_SECRET).update(preHash).digest("base64");
}

// === Place Order V2 Futures ===
async function placeFuturesOrder(symbol, side, tradeSide, orderType, size, price = null) {
  const endpoint = "/api/v2/mix/order/place-order";
  const timestamp = Date.now().toString();

  const bodyObj = {
    symbol: symbol,
    productType: "USDT-FUTURES",
    marginMode: "isolated",
    marginCoin: "USDT",
    side: side,
    tradeSide: tradeSide,
    orderType: orderType,
    size: size.toString(),
  };

  if (orderType === "limit") {
    bodyObj.price = price.toString();
    bodyObj.force = "gtc";
  }

  const body = JSON.stringify(bodyObj);
  const signature = getSignature(timestamp, "POST", endpoint, body);

  const headers = {
    "ACCESS-KEY": API_KEY,
    "ACCESS-SIGN": signature,
    "ACCESS-TIMESTAMP": timestamp,
    "ACCESS-PASSPHRASE": PASSPHRASE,
    "Content-Type": "application/json",
    "locale": "en-US"
  };

  try {
    const res = await axios.post(`${BASE_URL}${endpoint}`, bodyObj, { headers });
    console.log("✅ Ordre passé :", res.data);
    return res.data;
  } catch (err) {
    console.error("❌ Erreur :", err.response ? err.response.data : err.message);
    throw err;
  }
}

// === Webhook TradingView ===
app.post("/webhook", async (req, res) => {
  console.log("🚀 Signal reçu :", req.body);

  // Protection contre payload vide ou undefined
  if (!req.body || Object.keys(req.body).length === 0) {
    console.log("⚠️ Payload vide reçu");
    return res.status(400).json({ status: "error", message: "Payload vide ou invalide" });
  }

  const data = req.body;
  const action = data.action;
  const symbol = data.symbol || "BTCUSDT";  // fallback
  const orderType = data.orderType || "market";
  const size = parseFloat(data.qty) || 0.001;  // fallback petite qty
  const price = data.price ? parseFloat(data.price) : null;

  if (!action || !["buy", "sell"].includes(action)) {
    return res.status(400).json({ status: "error", message: "Action buy ou sell requise" });
  }

  if (size <= 0) {
    return res.status(400).json({ status: "error", message: "Qty invalide" });
  }

  const side = action === "buy" ? "buy" : "sell";
  const tradeSide = "open";  // "open" pour ouvrir, tu peux ajouter "close" pour fermer

  try {
    const result = await placeFuturesOrder(symbol, side, tradeSide, orderType, size, price);
    res.json({ status: "success", result });
  } catch (e) {
    res.status(500).json({ status: "error", message: e.message || "Erreur inconnue" });
  }
});

// === Health check pour UptimeRobot ===
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", message: "Server alive" });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Serveur Bitget Futures prêt sur port ${PORT}`);
  console.log(`Health check : /health`);
});