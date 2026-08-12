import express from 'express';
import dotenv from 'dotenv';
dotenv.config();
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';

import { dbManager } from './server_db.js';

// Multer — in-memory storage for cheque image uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB max
});

const app = express();
app.use(express.json());

// API Routes
app.get('/api/db-status', (req, res) => {
  res.json({ isMongo: dbManager.isMongoActive() });
});

app.get('/api/cheques', async (req, res) => {
  try {
    const data = await dbManager.getCheques();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cheques', async (req, res) => {
  try {
    const newCheque = await dbManager.addCheque(req.body);
    res.status(201).json(newCheque);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Cheque image scan — uses Gemini Vision to extract cheque details
app.post('/api/cheques/scan', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const ai = new GoogleGenAI({ apiKey });
    const base64Image = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic';

    const prompt = `You are an expert at reading bank cheques. Examine this image carefully and extract details from EVERY cheque visible.

Return ONLY a valid JSON array (no markdown, no explanation). Each element must have exactly these fields:
- "chequeNumber": the leaf/serial number printed on the cheque (string)
- "amount": the numeric value of the cheque (number, no currency symbols or commas)
- "bank": the name of the issuing bank (string)
- "dueDate": the date written on the cheque in YYYY-MM-DD format (string)

If a field cannot be read clearly, use null for that field.
Example output: [{"chequeNumber":"001234","amount":50000,"bank":"Commercial Bank","dueDate":"2026-09-15"}]`;

    const result = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: base64Image } },
            { text: prompt },
          ],
        },
      ],
    }).catch(() => 
      // Fallback model if primary preview model changes
      ai.models.generateContent({
        model: 'gemini-flash-latest',
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: base64Image } },
              { text: prompt },
            ],
          },
        ],
      })
    );

    const rawText = result.text ?? '';
    // Strip markdown code fences if Gemini wraps the JSON
    const jsonText = rawText.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim();

    let cheques: any[];
    try {
      cheques = JSON.parse(jsonText);
      if (!Array.isArray(cheques)) cheques = [cheques];
    } catch {
      res.status(422).json({
        error: 'Could not parse cheque details from image. Please try a clearer photo.',
        raw: rawText,
      });
      return;
    }

    res.json({ cheques });
  } catch (err: any) {
    console.error('Cheque scan error:', err);
    res.status(500).json({ error: err.message ?? 'Scan failed' });
  }
});

app.put('/api/cheques/:id', async (req, res) => {
  try {
    const updated = await dbManager.updateCheque(req.params.id, req.body);
    if (updated) {
      res.json(updated);
    } else {
      res.status(404).json({ error: 'Cheque not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/cheques/:id', async (req, res) => {
  try {
    const success = await dbManager.deleteCheque(req.params.id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/credits', async (req, res) => {
  try {
    const data = await dbManager.getCreditInvoices();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/credits', async (req, res) => {
  try {
    const newInvoice = await dbManager.addCreditInvoice(req.body);
    res.status(201).json(newInvoice);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/credits/:id', async (req, res) => {
  try {
    const success = await dbManager.deleteCreditInvoice(req.params.id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/credits/:invoiceId/payments', async (req, res) => {
  try {
    const paymentData = {
      ...req.body,
      invoiceId: req.params.invoiceId,
      amount: Number(req.body.amount),
    };
    const newPayment = await dbManager.addCreditPayment(paymentData);
    res.status(201).json(newPayment);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/payments/:id', async (req, res) => {
  try {
    const success = await dbManager.deleteCreditPayment(req.params.id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/shops', async (req, res) => {
  try {
    const cheques = await dbManager.getCheques();
    const invoices = await dbManager.getCreditInvoices();
    const shops = new Set<string>();
    cheques.forEach(c => c.shop && shops.add(c.shop.trim()));
    invoices.forEach(i => i.shop && shops.add(i.shop.trim()));
    res.json(Array.from(shops).filter(Boolean).sort());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default app;
