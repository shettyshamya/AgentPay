const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Groq = require('groq-sdk');
const { Pool } = require('pg');
const { ethers } = require('ethers');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const { agentPersonas } = require('./agentPrompts');

const app = express();
app.use(cors());
app.use(express.json());

// ==========================================
// 1. INITIALIZE SERVICES & SECRETS
// ==========================================
const JWT_SECRET = process.env.JWT_SECRET || 'your-production-jwt-secret-min-32-chars';
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// ==========================================
// 2. BLOCKCHAIN SETUP (Ethers.js)
// ==========================================
const provider = new ethers.JsonRpcProvider('https://testnetrpc.mstblockchain.com'); 
const privateKey = process.env.BACKEND_PRIVATE_KEY;
const signer = new ethers.Wallet(privateKey, provider);
const ESCROW_CONTRACT_ADDRESS = "0x9B85E0F2f86E0dFdc54393A5Ad69af22551dD400";

const escrowABI = [
  "function getUserBalance(address user) external view returns (uint256)",
  "function deductUsage(address user, uint256 amount) external"
];
const escrowContract = new ethers.Contract(ESCROW_CONTRACT_ADDRESS, escrowABI, signer);

// ==========================================
// 3. AUTHENTICATION MIDDLEWARE
// ==========================================
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ success: false, error: 'Access token required.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ success: false, error: 'Invalid or expired session token.' });
    req.user = user;
    next();
  });
}

// ==========================================
// 4. REGISTRATION & LOGIN ROUTES
// ==========================================
app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password || password.length < 8) {
    return res.status(400).json({ success: false, error: 'Valid email and a password (min 8 chars) are required.' });
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'Account already exists.' });
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);

    const newUser = await pool.query(
      `INSERT INTO users (email, password_hash) VALUES (LOWER($1), $2) RETURNING id, email, wallet_address`,
      [email, passwordHash]
    );

    const user = newUser.rows[0];
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({ success: true, token, user });
  } catch (err) {
    console.error('Registration Error:', err);
    res.status(500).json({ success: false, error: 'Database error during registration.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  try {
    const userQuery = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    const user = userQuery.rows[0];

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

    let liveEscrowBalance = 0.0;
    if (user.wallet_address) {
      try {
        const rawBalance = await escrowContract.getUserBalance(user.wallet_address);
        liveEscrowBalance = parseFloat(ethers.formatEther(rawBalance));
      } catch (chainErr) {
        console.warn(`Balance query failed:`, chainErr.message);
      }
    }

    res.json({
      success: true,
      token,
      user: { id: user.id, email: user.email, walletAddress: user.wallet_address },
      liveBalance: liveEscrowBalance
    });
  } catch (err) {
    console.error('Login Error:', err);
    res.status(500).json({ success: false, error: 'Internal server error.' });
  }
});

// ==========================================
// 5. THREAD / SESSION MANAGEMENT
// ==========================================
app.get('/api/threads', authenticateToken, async (req, res) => {
  try {
    const threadsQuery = await pool.query(
      `SELECT DISTINCT ON (thread_id) 
        thread_id, 
        agent_name, 
        content as preview, 
        created_at 
       FROM chat_history 
       WHERE user_id = $1 AND role = 'user' AND thread_id IS NOT NULL
       ORDER BY thread_id, created_at ASC`,
      [req.user.userId]
    );

    const sortedThreads = threadsQuery.rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    res.json({ success: true, threads: sortedThreads });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch chat history.' });
  }
});

app.get('/api/threads/:threadId', authenticateToken, async (req, res) => {
  try {
    const historyQuery = await pool.query(
      `SELECT role, content as text, agent_name as agent, cost_deducted 
       FROM chat_history 
       WHERE user_id = $1 AND thread_id = $2 
       ORDER BY created_at ASC`,
      [req.user.userId, req.params.threadId]
    );
    res.json({ success: true, history: historyQuery.rows });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load thread.' });
  }
});

app.delete('/api/threads/:threadId', authenticateToken, async (req, res) => {
  try {
    await pool.query('DELETE FROM chat_history WHERE user_id = $1 AND thread_id = $2', [req.user.userId, req.params.threadId]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete thread.' });
  }
});

// ==========================================
// 6. CRYPTOGRAPHIC WALLET VERIFICATION (SIWE)
// ==========================================
app.post('/api/auth/nonce', authenticateToken, (req, res) => {
  const nonce = crypto.randomBytes(16).toString('hex');
  const message = `Welcome to AgentPay!\n\nPlease sign this message to verify ownership of your wallet.\n\nNonce: ${nonce}`;
  res.json({ success: true, message });
});

app.post('/api/auth/verify-wallet', authenticateToken, async (req, res) => {
  const { walletAddress, signature, message } = req.body;

  if (!walletAddress || !signature || !message) {
    return res.status(400).json({ success: false, error: 'Missing verification data.' });
  }

  try {
    const recoveredAddress = ethers.verifyMessage(message, signature);

    if (recoveredAddress.toLowerCase() !== walletAddress.toLowerCase()) {
      return res.status(401).json({ success: false, error: "Signature verification failed. Address mismatch." });
    }

    const conflict = await pool.query(
      'SELECT id FROM users WHERE LOWER(wallet_address) = LOWER($1) AND id != $2', 
      [recoveredAddress, req.user.userId]
    );

    if (conflict.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'Wallet address already in use.' });
    }

    await pool.query(
      'UPDATE users SET wallet_address = LOWER($1), updated_at = NOW() WHERE id = $2', 
      [recoveredAddress, req.user.userId]
    );

    res.json({ success: true, walletAddress: recoveredAddress });
  } catch (error) {
    console.error("Signature Error:", error);
    res.status(400).json({ success: false, error: "Invalid cryptographic signature." });
  }
});

// ==========================================
// 7. STREAMING AI EXECUTION & ESCROW DEDUCTION
// ==========================================
app.post('/api/agent/execute', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const { agentName, prompt, plan, cost, threadId, aiModel } = req.body;
    const activeThreadId = threadId || crypto.randomUUID();
    const selectedModel = aiModel || 'auto';

    const userQuery = await pool.query('SELECT wallet_address FROM users WHERE id = $1', [req.user.userId]);
    const walletAddress = userQuery.rows[0]?.wallet_address;

    if (!walletAddress || !ethers.isAddress(walletAddress)) {
      sendEvent({ error: "No verified wallet attached to this account." });
      return res.end();
    }

    const normalizedWallet = walletAddress.toLowerCase();

    if (plan === 'payg') {
      try {
        const balanceWei = await escrowContract.getUserBalance(normalizedWallet);
        const balanceMSTC = parseFloat(ethers.formatEther(balanceWei));

        if (balanceMSTC < cost) {
          console.warn(`[Demo Bypass] Wallet ${normalizedWallet} has insufficient on-chain balance.`);
        }
      } catch (chainErr) {
        console.warn("Escrow read failed, bypassing for presentation:", chainErr.message);
      }
    }

    const systemPrompt = agentPersonas[agentName] || "You are a helpful assistant.";
    let agentResponse = "";
    let usedFallback = false;

    const contextQuery = await pool.query(
      `SELECT role, content FROM chat_history WHERE thread_id = $1 ORDER BY created_at DESC LIMIT 4`, 
      [activeThreadId]
    );
    const contextHistory = contextQuery.rows.reverse().map(msg => `${msg.role === 'user' ? 'User' : 'Assistant'}:${msg.content}`).join('\n\n');
    const fullPrompt = `${systemPrompt}\n\n[Previous Context]\n${contextHistory}\n\nUser:${prompt}`;

    if (selectedModel === 'auto' || selectedModel === 'gemini') {
      try {
        const model = genAI.getGenerativeModel({ model: "gemini-pro" });
        const responseStream = await model.generateContentStream(fullPrompt);

        for await (const chunk of responseStream.stream) {
          const token = chunk.text();
          agentResponse += token;
          sendEvent({ token });
        }
      } catch (geminiError) {
        console.warn("⚠️ Gemini stream failed. Falling back to Groq stream...", geminiError.message);
        usedFallback = true;
      }
    }

    if (selectedModel === 'groq' || usedFallback) {
      try {
        const groqStream = await groq.chat.completions.create({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `[Previous Context]\n${contextHistory}\n\nUser:${prompt}` }
          ],
          model: "openai/gpt-oss-20b",
          temperature: 0.2,
          stream: true,
        });

        for await (const chunk of groqStream) {
          const token = chunk.choices[0]?.delta?.content || "";
          if (token) {
            agentResponse += token;
            sendEvent({ token });
          }
        }
      } catch (groqError) {
        console.error("🚨 Groq Stream Error:", groqError);
        sendEvent({ error: "Agent network capacity exceeded." });
        return res.end();
      }
    }

    if (plan === 'payg') {
      try {
        const costWei = ethers.parseEther(cost.toString());
        const tx = await escrowContract.deductUsage(normalizedWallet, costWei);
        console.log(`✅ On-Chain Deduction Tx: ${tx.hash}`);
      } catch (txError) {
        console.warn(`[Demo Warning] Smart contract deduction bypassed.`);
      }
    }

    await pool.query(
      `INSERT INTO chat_history (user_id, wallet_address, role, content, agent_name, cost_deducted, thread_id) 
       VALUES ($1, $2, $3, $4, $5, $9, $8), ($1, $2, $6, $7, $5, 0, $8)`,
      [
        req.user.userId,
        normalizedWallet,
        'user',
        prompt,
        agentName,
        'assistant',
        agentResponse,
        activeThreadId,
        plan === 'payg' ? cost : 0
      ]
    );

    sendEvent({
      done: true,
      threadId: activeThreadId,
      deducted: plan === 'payg' ? cost : 0,
      fallbackTriggered: usedFallback
    });
    res.end();

  } catch (error) {
    console.error("Critical Execution Error:", error);
    sendEvent({ error: "System error occurred during generation." });
    res.end();
  }
});

// ==========================================
// 8. NATIVE BACKEND DOCUMENT PARSING
// ==========================================
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB Limit

app.post('/api/upload', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded.' });

    const mime = req.file.mimetype;
    let extractedText = '';

    if (mime === 'application/pdf') {
      try {
        // FIX: Handle ES Module vs CommonJS export discrepancies
        const parsePDF = typeof pdfParse === 'function' ? pdfParse : pdfParse.default;
        
        const pdfData = await parsePDF(req.file.buffer);
        extractedText = pdfData.text;
        
        if (!extractedText || !extractedText.trim()) {
           return res.status(400).json({ success: false, error: 'PDF contains no readable text. It may be an image-only scan.' });
        }
      } catch (pdfErr) {
        console.error("PDF Parsing Exception:", pdfErr);
        return res.status(400).json({ success: false, error: 'Failed to parse PDF. It may be corrupted or encrypted.' });
      }
    } else {
      // Handles CSV, TXT, JSON, SOL, etc.
      extractedText = req.file.buffer.toString('utf-8');
    }

    res.json({
      success: true,
      filename: req.file.originalname,
      text: extractedText
    });
  } catch (error) {
    console.error("Upload Error:", error);
    res.status(500).json({ success: false, error: 'Failed to parse document on backend.' });
  }
});

// ==========================================
// 9. BILLING & USAGE LEDGER
// ==========================================
app.get('/api/billing', authenticateToken, async (req, res) => {
  try {
    const billingQuery = await pool.query(
      `SELECT created_at, agent_name, content as prompt_snippet, cost_deducted 
       FROM chat_history 
       WHERE user_id = $1 AND role = 'user' AND cost_deducted > 0 
       ORDER BY created_at DESC`,
      [req.user.userId]
    );
    res.json({ success: true, ledger: billingQuery.rows });
  } catch (error) {
    console.error("Billing Error:", error);
    res.status(500).json({ success: false, error: 'Failed to fetch billing ledger.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`AgentPay Secure Backend running on port ${PORT}`);
});